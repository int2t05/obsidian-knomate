# 本地笔记检索流程

## Mermaid 图

```mermaid
flowchart TD
    subgraph Build["索引构建"]
        VaultFiles["Obsidian Vault<br/>Markdown 文件"] --> Parser["MarkdownParser<br/>parseMarkdownNote"]
        Parser -->|chunks| KIdxBuild["KeywordIndex<br/>addChunk"]
        Parser -->|chunks| VIdxBuild["VectorIndex<br/>addChunk"]
        KIdxBuild -->|tokenize + expandToken| InvertedIdx["倒排索引<br/>Map&lt;token, Set&lt;chunkId&gt;&gt;"]
        VIdxBuild -->|EmbeddingProvider.embedTexts| VectorEntries["向量条目<br/>Array&lt;chunk+vector&gt;"]
        InvertedIdx --> Store["IndexStore<br/>write 持久化"]
        VectorEntries --> Store
    end

    subgraph Search["检索查询"]
        Query["用户查询 query"] --> Combined["searchCombinedIndex<br/>并行检索+合并去重"]
        Combined -->|keywordSearch| KIdxSearch["KeywordIndex.search<br/>TF 计分 + 倒排匹配"]
        Combined -->|vectorSearch| VIdxSearch["VectorIndex.search<br/>cosineSimilarity + topK"]
        KIdxSearch -->|KeywordSearchResult[]| Merge["upsertResult<br/>以 path#heading 合并"]
        VIdxSearch -->|VectorSearchResult[]| Merge
        Merge -->|sort + slice| Results["CombinedSearchResult[]<br/>去重合并后 topK 条"]
    end

    Results --> Caller["PluginToolExecutor<br/>tool_result 返回"]
```

## 图说明

该图分为上下两个独立子图，分别描述索引构建和检索查询两个独立流程。两者通过文件系统/内存数据结构解耦：Build 的结果是 Search 的输入基础。

### 上半部分：索引构建（Build）
流程从 **Obsidian Vault 中的 Markdown 文件** 开始：
- 每个 `.md` 文件的内容送入 `MarkdownParser.parseMarkdownNote()` 解析器，产出结构化 **chunks**（按标题切分的文档片段数组）
- chunks 同时流入两条并行管道：
  - **左管道**：`KeywordIndex.addChunk()` → `tokenize()` 分词归一化 → `expandToken()` 中文二元组分词 → 构建 `倒排索引`（`Map<token, Set<chunkId>>`）
  - **右管道**：`VectorIndex.addChunk()` → `EmbeddingProvider.embedTexts()` 生成向量 → 构建 `向量条目`（`Array<chunk + vector>`）
- 两路索引数据最终汇入 **IndexStore** 通过 `write()` 持久化到插件 data 目录

### 下半部分：检索查询（Search）
流程从 **用户查询 query** 开始：
- 查询字符串进入 `searchCombinedIndex` 编排器，**并行**发起两路检索：
  - **左路（关键词）**：`KeywordIndex.search()` — 将 query 分词后在倒排索引中查找，按 TF（词频）计分，产出 `KeywordSearchResult[]`
  - **右路（向量）**：`VectorIndex.search()` — 将 query 通过 EmbeddingProvider 向量化后，对所有已存向量计算 `cosineSimilarity`（余弦相似度），产出 `VectorSearchResult[]`
- 两路结果汇入 **upsertResult** 合并节点：
  - 以 `path#heading` 作为唯一键进行去重
  - 若同一位置两路都命中：**分数相加**，`sourceType` 标记为 `"keyword+vector"`
  - 若单路命中：保持该路原始分数和 `sourceType`
- 合并后按 `score` 降序排序并截取 `topK` 条，产出最终的 `CombinedSearchResult[]`
- 结果通过 `PluginToolExecutor` 包装为 `tool_result` 返回给后端

### 两子图的关系
Build 子图产出的 `InvertedIdx`（倒排索引）和 `VectorEntries`（向量条目）是 Search 子图中 `KIdxSearch` 和 `VIdxSearch` 执行检索的数据基础。实际运行时，Build 在插件启动或手动触发重建时执行一次，Search 在每次收到 `search_notes` 工具调用时执行。

## 数据流描述

### 流程A：索引构建

**输入：** Obsidian Vault 中的 Markdown 文件路径和原始内容

#### 解析层

1. 经由 `parseMarkdownNote(path, content)` 开始解析，内部四个子步骤：
   - `splitFrontmatter(content)` — 检测 `---` 分隔符，分离 YAML frontmatter 和正文，产出 `{body, frontmatter}`
   - `parseSimpleFrontmatter(raw)` — 逐行解析 YAML：
     - `title:` 行提取 title 字符串（去引号）
     - `tags:` 行提取行内标签数组和 `-` 前缀列表项
   - `collectHeadings(lines)` — 正则 `^(#{1,6})\s+(.+)$` 匹配所有标题，记录 level、text、line
   - `createHeadingChunks(path, title, tags, lines, headings)` — 按标题切分文档片段：
     - 无标题时：单 chunk `{chunkId:"{path}#body", content: 全文}`
     - 有标题时：每个标题生成 `{chunkId:"{path}#{line}", heading, content: 该标题下文本}`
2. 产出 `ParsedMarkdownNote {path, title, tags, headings, chunks}`

#### 关键词索引层

3. 对每个 `MarkdownChunk` 调用 `KeywordIndex.addChunk(chunk)`：
   - 调用 `tokenize([path, title, heading, content, ...tags].join(" "))` 执行归一化分词流水线：
     - `/([a-z])([A-Z])/g` CamelCase 分割
     - `/[_-]/g` 替换为空格
     - `.toLowerCase()` 统一小写
     - `/[\p{L}\p{N}]+/gu` 提取字母和数字
     - `expandToken()` 对含中文 token 生成二元组 bigram
     - `isUsefulToken()` 过滤长度 ≤1 和纯数字 token
   - 对每个有效 token 执行 `inverted.set(token, chunkIds)` 更新倒排索引
4. 产出内存中的倒排索引 `Map<token, Set<chunkId>>`

#### 向量索引层

5. 构造 `VectorChunk {chunkId, path, title, content}`，调用 `VectorIndex.addChunk(chunk)`：
   - 调用 `EmbeddingProvider.embedTexts([title + " " + content])` 生成向量
   - `entries.push({...chunk, vector})` 存入内存数组
6. 产出内存中的向量条目 `Array<VectorChunk & {vector: number[]}>`

#### 持久化层

7. 经由 `IndexStore.write({files, chunks, keywordIndex, vectorIndex})` 持久化
8. 存储位置：`.obsidian/plugins/knomate/data/index/`

**输出：** 完整的倒排索引和向量条目持久化集合

---

### 流程B：检索查询

**输入：** 用户查询字符串 `query` 和期望召回数 `topK`（默认 8）

#### 接入层

1. 经由 `PluginToolExecutor.execute(call)` 收到后端 `tool_call`，匹配 `call.tool === "search_notes"`
2. 提取 `query`（必填）和 `topK`（可选，1-20），调用 `adapter.searchNotes(query, topK)`

#### 检索编排层

3. 经由 `searchCombinedIndex({query, topK, keywordSearch, vectorSearch})` 并行执行两路检索：

**并行路径 A — 关键词检索：**
4. 调用 `keywordSearch(query, topK)` → `KeywordIndex.search(query, topK)`：
   - `tokenize(query)` 将查询分词（走同一套分词流水线）
   - 遍历每个 token 在倒排索引中查找：`inverted.get(token)` → 命中 chunkId 集合
   - TF 计分：每个命中 chunkId 执行 `scores.set(id, (scores.get(id) ?? 0) + 1)`
   - `Array.from(scores).sort((a,b) => b[1]-a[1]).slice(0, topK)` 排序截断
   - 映射为 `KeywordSearchResult[]`（含 path、title、heading、snippet(前160字符)、score）

**并行路径 B — 向量检索：**
5. 调用 `vectorSearch(query, topK)` → `VectorIndex.search(query, topK)`：
   - `EmbeddingProvider.embedTexts([query])` 获取查询向量，失败返回 `[]`
   - `entries.map(entry => ({...entry, score: cosineSimilarity(queryVector, entry.vector)}))` 计算点积
   - `.sort((a,b) => b.score - a.score).slice(0, topK)` 排序截断
   - 返回 `VectorSearchResult[]`（含 path、title、content、score）

#### 合并去重层

6. 两路结果汇聚后，以 `Map<"path#heading", CombinedSearchResult>` 去重：
   - `toCombinedResult(result, "keyword"|"vector")` 统一字段格式
   - `upsertResult(byLocation, next)` 按 `path#heading` 键合并：
     - 同位置两路命中 → score 相加，sourceType 标记为 `"keyword+vector"`
     - 单路命中 → 保持该路 score 和 sourceType
7. `Array.from(byLocation.values()).sort((a,b) => b.score - a.score).slice(0, topK)` 最终排序
8. 产出 `CombinedSearchResult[]`

**输出：** 去重合并后的 topK 条检索结果，每条包含 path、title、heading(可选)、snippet、score、sourceType

### 关键分支

| 场景 | 处理函数 | 结果 |
|---|---|---|
| 查询分词无匹配 | `inverted.get(token)` → undefined | 该 token 不贡献分数 |
| 查询向量生成失败 | `VectorIndex.search()` 内 `embedTexts` 返回空 | 返回 `[]` |
| 两路命中同一 chunk | `upsertResult()` | 分数相加，标记 `keyword+vector` |
| 中文查询 | `expandToken()` | 额外生成二元组 token |
| 停用词/短词/纯数字 | `isUsefulToken()` | 过滤不参与匹配 |
