# 索引构建与增量更新流程

## Mermaid 图

```mermaid
flowchart TD
    subgraph FullBuild["全量构建"]
        Trigger["KnoMate: Rebuild Index<br/>或首次启用"] --> GetFiles["app.vault.getMarkdownFiles()"]
        GetFiles --> Loop["遍历每个 .md 文件"]

        Loop --> Read["vault.cachedRead / vault.read"]
        Read --> Parse["MarkdownParser<br/>parseMarkdownNote"]

        subgraph ParseDetail["解析细节"]
            Parse --> SF["splitFrontmatter<br/>分离 YAML 头 + 正文"]
            SF --> PSF["parseSimpleFrontmatter<br/>提取 title, tags"]
            PSF --> CH["collectHeadings<br/>正则提取标题层级"]
            CH --> CHC["createHeadingChunks<br/>按标题切分文档片段"]
        end

        CHC --> KIdxAdd["KeywordIndex.addChunk<br/>tokenize → expandToken → inverted.set"]
        CHC --> VIdxAdd["VectorIndex.addChunk<br/>EmbeddingProvider.embedTexts → entries.push"]

        KIdxAdd --> Persist["IndexStore.write<br/>files + chunks + keyword + vector 快照"]
        VIdxAdd --> Persist
    end

    subgraph Incremental["Vault 事件增量更新"]
        VaultOn["Vault Event Hooks"] --> Create["create → addChunk"]
        VaultOn --> Modify["modify → 删旧 + 重建"]
        VaultOn --> Delete["delete → 按路径清理"]
        VaultOn --> Rename["rename → 清旧 + 重建新路径"]
        
        Create --> PersistInc["IndexStore.write(增量快照)"]
        Modify --> PersistInc
        Delete --> PersistInc
        Rename --> PersistInc
    end

    subgraph Embedding["EmbeddingProvider 策略"]
        EPInterface["EmbeddingProvider 接口"]
        EPInterface --> Hash["HashEmbeddingProvider<br/>确定性哈希 → 64维<br/>测试用"]
        EPInterface --> Ollama["OllamaEmbeddingProvider<br/>POST /api/embed<br/>本地模型"]
    end
```

## 图说明

该图分为三个独立子图，分别描述索引构建的三种场景：全量构建、Vault 事件增量更新、EmbeddingProvider 实现策略。

### 全量构建区（顶部）
展示 "KnoMate: Rebuild Index" 命令或首次启用时的**一次性全量扫描**流程：
- 入口 **Trigger**：用户命令或插件首次加载触发
- `app.vault.getMarkdownFiles()` 获取 Vault 中所有 `.md` 文件列表
- **循环遍历**每个文件：`vault.cachedRead()`（优先）或 `vault.read()` 读取内容 → 进入 **MarkdownParser** 进行解析

#### 解析细节嵌套子图（ParseDetail）
这是一个嵌套 subgraph，展开 `parseMarkdownNote` 的内部四阶段流水线：
1. **splitFrontmatter** — 检测 `---` 分隔符，将文件内容切分为 YAML 头 + 正文
2. **parseSimpleFrontmatter** — 逐行解析 YAML，提取 `title` 字段和 `tags` 数组
3. **collectHeadings** — 正则 `^(#{1,6})\s+(.+)$` 匹配所有 Markdown 标题，记录 level（# 级数）、text（标题文本）、line（行号）
4. **createHeadingChunks** — 按标题边界切分文档为独立片段（chunk），每个 chunk 含 chunkId、path、heading、tags、content

#### 双路索引构建
chunks 产出后，**同时**流入两条并行管道：
- **左路（关键词）**：`KeywordIndex.addChunk()` → `tokenize()` 分词（CamelCase 分割 + 中文二元组 + 停用词过滤）→ `expandToken()` 扩展 → `inverted.set(token, chunkIds)` 构建倒排索引
- **右路（向量）**：`VectorIndex.addChunk()` → `EmbeddingProvider.embedTexts()` 生成向量 → `entries.push({chunk, vector})` 构建向量条目

两路结果最终汇入 **IndexStore.write** 节点，持久化为四个文件：`files.json`、`chunks.json`、`keyword-index.json`、`vector-index.json`，存储于 `.obsidian/plugins/knomate/data/index/`

### Vault 事件增量更新区（中部）
展示索引建成后通过**监听 Obsidian Vault 文件事件**维持同步的四种场景：
- **Vault Event Hooks** 节点代表 `vault.on()` 注册的四个事件监听器
- **create** → `addChunk`：新文件直接调用双路索引的 addChunk 方法
- **modify** → `删旧 + 重建`：先清理旧 chunk（关键词索引逐 token 移除引用 + 向量索引 filter 过滤），再重新解析和 addChunk
- **delete** → `按路径清理`：仅清理，不重建
- **rename** → `清旧 + 重建新路径`：按 oldPath 清理 + 按新路径重建
- 四种事件的结果都经过 `IndexStore.write(增量快照)` 持久化

### EmbeddingProvider 策略区（底部）
展示向量化策略的**接口-实现分离**设计：
- **EmbeddingProvider 接口** 是抽象层，定义 `name`、`dimensions`、`embedTexts(texts: string[]): Promise<number[][]>` 三个契约
- **HashEmbeddingProvider**（测试用）：将文本哈希值转换为确定性数值序列（64 维），无外部依赖，保证相同输入永远得到相同向量
- **OllamaEmbeddingProvider**（生产用）：`POST {baseUrl}/api/embed` 调用本地 Ollama 模型，维度由模型决定

### 三个子图的关系
- **FullBuild** 和 **Incremental** 是时间维度的先后关系：首次启动执行 FullBuild → 之后通过 Incremental 维持同步
- **Embedding** 是全量构建和增量更新共同依赖的基础能力，被 VectorIndex.addChunk 和 VectorIndex.search 调用

## 数据流描述

### 流程A：首次全量索引构建

**输入：** 用户执行 "KnoMate: Rebuild Index" 命令 或 插件首次启用

#### 接入层

1. 经由 `KnoMatePlugin` 命令处理器接收 `rebuildIndex` 回调
2. 发布任务状态 `task_status: "indexing"` → 插件 UI 显示索引进度

#### 数据层 — 文件扫描

3. 经由 Obsidian `app.vault.getMarkdownFiles()` 获取 Vault 中所有 `.md` 文件列表，产出 `TFile[]`
4. 经由 `IndexStore.read()` 尝试加载已有索引快照（作为增量恢复基准，若不存在则全量重建）

#### 解析层

5. 对每个 Markdown 文件，调用 `vault.cachedRead(file)`（优先）或 `vault.read(file)` 读取内容字符串
6. 经由 `parseMarkdownNote(file.path, content)` 解析，内部四阶段流水线：

**阶段 1：`splitFrontmatter(content)`** — 检测 `---` 起始标记，查找闭合的 `\n---`，切分出 frontmatter 原始文本和正文

**阶段 2：`parseSimpleFrontmatter(raw)`** — 逐行解析 YAML frontmatter：
- `title:` 行脱引号提取 title
- `tags:` 行内联数组 `[tag1, tag2]` 或 `- tag` 列表项提取 tags
- 产出 `{title?, tags[]}`

**阶段 3：`collectHeadings(lines)`** — 正则 `^(#{1,6})\s+(.+)$` 匹配全文标题：
- 记录 level（# 个数）、text（标题文本）、line（行号）
- 产出 `ParsedHeading[]`

**阶段 4：`createHeadingChunks(path, title, tags, lines, headings)`** — 按标题切分：
- 若 headings 为空：单 chunk `{chunkId:"{path}#body", heading: title, content: 全文}`
- 若有标题：遍历 headings，每个标题行到下一个标题行之间为一个 chunk
  - `chunkId = "{path}#{heading.line}"`
  - `heading = heading.text`
  - `content = lines.slice(start, end).join("\n")`

7. 产出 `ParsedMarkdownNote {path, title, tags, headings, chunks}`

#### 索引层 — 关键词索引

8. 对每个 `MarkdownChunk` 调用 `KeywordIndex.addChunk(chunk)`：
   - `chunks.set(chunk.chunkId, chunk)` 存入源数据 Map
   - `tokenize([path, title, heading, content, ...tags].join(" "))` 执行全部分词归一化：
     - `/([a-z])([A-Z])/g` 分割 CamelCase
     - `/[_-]/g` 替换为空格，`.toLowerCase()` 统一小写
     - `/[\p{L}\p{N}]+/gu` 提取 Unicode 字母数字
     - `expandToken()` — 含 `\p{Script=Han}` 字符的 token 额外生成二元 bigram
     - `isUsefulToken()` — 过滤 length≤1 和纯数字 token
   - 每个 token 执行 `inverted.set(token, chunkIds)` 更新倒排
9. 产出：`Map<token, Set<chunkId>>` 倒排索引 + `Map<chunkId, MarkdownChunk>` 源数据

#### 索引层 — 向量索引

10. 对每个 chunk 构造 `VectorChunk {chunkId, path, title, content}`，调用 `VectorIndex.addChunk(chunk)`：
    - `EmbeddingProvider.embedTexts([title + " " + content])` 生成向量
    - `entries.push({...chunk, vector})` 存入数组
11. 产出：`Array<VectorChunk & {vector: number[]}>`

#### 持久化层

12. 所有文件处理完毕后，经由 `IndexStore.write({files, chunks, keywordIndex, vectorIndex})` 持久化
13. 存储路径：`.obsidian/plugins/knomate/data/index/` 下：
    - `files.json` — 文件元数据列表
    - `chunks.json` — 片段元数据
    - `keyword-index.json` — 倒排索引序列化
    - `vector-index.json` 或 `.bin` — 向量序列化
14. 发布 `task_status: "idle"`，UI 恢复

**输出：** 持久化的完整索引快照

---

### 流程B：Vault 事件增量更新

**输入：** Obsidian Vault 文件变更事件

#### 文件创建 (`vault.on("create")`)

1. 接收新文件的 `TFile`
2. `vault.cachedRead(file)` 读取内容
3. `parseMarkdownNote(file.path, content)` 解析
4. 每个 chunk：`KeywordIndex.addChunk(chunk)` + `VectorIndex.addChunk(chunk)`
5. `IndexStore.write(updatedSnapshot)` 追加持久化

#### 文件修改 (`vault.on("modify")`)

1. 接收变更文件的 `TFile`
2. 清理旧索引数据：
   - 关键词索引：反查倒排表，逐 token 移除该文件所有旧 chunkId 引用
   - 向量索引：`entries.filter(entry => entry.path !== file.path)` 移除旧条目
3. `vault.cachedRead(file)` 读取新内容
4. `parseMarkdownNote(file.path, newContent)` 重新解析
5. 每个新 chunk：重新 `addChunk` 到两个索引
6. `IndexStore.write(updatedSnapshot)` 覆盖持久化

#### 文件删除 (`vault.on("delete")`)

1. 接收被删除文件的 `TFile`
2. 清理操作（同 modify 的清理步骤）
3. 不重新构建（文件已不存在）
4. `IndexStore.write(updatedSnapshot)` 持久化

#### 文件重命名 (`vault.on("rename")`)

1. 接收 `(file, oldPath)`
2. 按 `oldPath` 清理旧索引条目（同 delete 清理逻辑）
3. 按 `file.path` 新路径：`parseMarkdownNote + addChunk` 重建索引
4. `IndexStore.write(updatedSnapshot)` 持久化

**输出：** 索引状态与 Vault 文件状态保持同步

---

### 流程C：EmbeddingProvider 策略

| Provider | 创建方式 | 核心逻辑 | 维度 | 用途 |
|---|---|---|---|---|
| HashEmbeddingProvider | `createHashEmbeddingProvider()` | 将文本 hash 转为确定性数值序列，截取 N 维 | 64 | 测试/骨架验证，无外部依赖 |
| OllamaEmbeddingProvider | `createOllamaEmbeddingProvider({baseUrl, model})` | `POST {baseUrl}/api/embed`，body 含 model 和 input 数组 | 模型维度 | 生产环境本地 embedding |

**输出：** `number[][]` — 每条输入文本对应的向量数组

### 辅助命令

| 命令 | 处理函数 | 说明 |
|---|---|---|
| `KnoMate: Rebuild Index` | `rebuildIndex()` | 清空重建全量索引 |
| `KnoMate: Pause Indexing` | 暂停 Vault 事件监听 | 暂停增量更新 |
| `KnoMate: Show Index Status` | `showIndexStatus()` | 展示已索引文件数、chunk 总数、最后更新时间 |
