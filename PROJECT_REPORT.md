# KnoMate 项目报告

## 1. 项目概述

KnoMate 是 Obsidian 桌面端本地优先个人知识库 Agent 插件。用户通过在侧边栏中与 Agent 对话，即可检索本地笔记、补全知识、整理资料或生成研究摘要。写回 Vault 的每一步操作都需要用户亲自确认——系统只提出建议，不做自动修改。

Obsidian 用户通常积累了成百上千篇 Markdown 笔记，跨越多个主题和项目。随着笔记规模增长，单靠手工搜索和 `[[wiki-link]]` 浏览已经不够高效。KnoMate 正是为这类场景设计的：它将 LLM 的推理能力与本地检索结合起来，让用户可以对着自己的知识库提问——"我上个月关于认知偏差的笔记里提到了哪些实验？""帮我整理柏拉图洞穴比喻的三个现代解读视角"——Agent 会自动搜索相关笔记，整合信息后给出带来源引用的回答。

与通用 AI 聊天工具的本质区别在于，KnoMate 的检索范围限定在用户的 Obsidian Vault 内。它不是把笔记发给云端让第三方模型处理，而是全部在本地完成——索引建立在本机内存中，关键词检索不需要模型参与，向量检索由用户选择的本地或云端 Embedding 服务完成。整个系统运行在用户自己的机器上，Vault 全量内容不会一次性发送给任何外部服务。

```mermaid
mindmap
  root((KnoMate))
    设计原则
      本地优先 — 全部计算在本地完成
      安全写入 — 每次写回需用户确认
      协议驱动 — 插件与后端通过 WebSocket 通信
      双索引 — 关键词 + 语义并行检索
    技术栈
      TypeScript 全栈
      Node.js 后端运行时
      Obsidian Plugin API
      WebSocket 通信
      Ollama / OpenAI 双 Provider
```

上图概括了 KnoMate 的四条设计原则和核心技术选型。"本地优先"不只是"模型跑在本地"，而是从索引构建到笔记检索的全链路都在用户机器上完成——除非用户主动配置了远端模型或启用了联网搜索，否则 Vault 内容不会离开本机。"安全写入"要求所有写回操作都经过两步确认——Agent 生成预览，用户审阅并点击接受。"协议驱动"意味着插件和后端之间的所有交互都通过明确定义类型的 WebSocket JSON 事件完成，不存在隐式依赖或共享状态。"双索引"则是检索质量的关键——关键词索引负责精确召回，语义向量索引负责模糊泛化，两者互补。

技术栈选择了 TypeScript 全栈——插件用 Obsidian Plugin API（TypeScript）开发，后端用 Node.js（TypeScript）运行，共享协议同样用 TypeScript 编写。插件通过 esbuild 打包，后端通过 tsup 打包为自包含的单文件 bundle。LLM 和 Embedding Provider 均支持 Ollama（本地优先）和 OpenAI 兼容 API（用户自行配置）两种模式，且聊天模型和向量模型可以独立选择不同的 Provider。

**关键数据：** 20 个结构化错误码 · 5 件 Agent 工具 · 26 个测试文件 92 个测试用例 · 3 个 npm workspace。

## 2. 系统架构

### 为什么要分两层

KnoMate 选择了"插件进程 + 后端子进程"的双层架构，而不是把所有逻辑塞到 Obsidian 插件主进程中。这么做有几个实际好处。

首先是稳定性。LLM 调用可能耗时数十秒甚至更长（尤其是大型模型或长上下文），如果在插件主进程中执行，Obsidian 的 UI 会在此期间冻结。独立进程意味着即使后端繁忙，侧边栏仍然可以响应用户操作——滚动聊天记录、切换到其他会话、打开设置页——都不受影响。

其次是部署灵活性。后端作为独立进程运行，可以单独更新而无需重启 Obsidian。后端的健康检查（HTTP `/health` 端点）、启动和停止也都有明确的生命周期管理，出问题时排查起来比在插件进程中调试简单。

最后是安全边界。后端进程不加载 Obsidian API，没有访问 Vault 文件系统的能力——所有 Vault 读写必须通过插件的 `app.vault.read()` 和 `app.vault.create()` 等 API 完成。这意味着即使 Agent 行为异常，它也无法绕过用户直接操作笔记文件。

### 整体架构

```mermaid
C4Container
    title KnoMate 系统架构

    Person(user, "用户", "Obsidian 个人知识库使用者")
    System_Ext(ollama, "Ollama", "本地模型 / Embedding 服务")
    System_Ext(openai, "OpenAI 兼容 API", "用户配置的远端模型")

    Container_Boundary(knomate, "KnoMate") {
        Container(plugin, "Obsidian 插件", "TypeScript esbuild", "UI · 设置 · 索引 · Vault 工具 · 写回确认")
        Container(backend, "本地后端", "Node.js tsup bundle", "Agent Runtime · Provider · ToolRegistry · WebSocket 服务")
        Container(shared, "共享协议", "TypeScript Ajv", "事件类型 · 工具 Schema · 错误码 · 常量")
    }

    ContainerDb(vault, "Obsidian Vault", "Markdown 文件", "用户笔记")

    Rel(user, plugin, "使用侧边栏", "Obsidian UI")
    Rel(plugin, backend, "双向 JSON 事件", "WebSocket ws://127.0.0.1:48765")
    Rel(plugin, vault, "读 / 写", "Obsidian Vault API")
    Rel(backend, ollama, "chat + embedding", "HTTP /api/chat /api/embeddings")
    Rel(backend, openai, "chat + embedding", "HTTPS /v1/chat/completions /v1/embeddings")
    Rel(plugin, shared, "引用类型和校验器")
    Rel(backend, shared, "引用类型和校验器")
```

从 C4 容器图可以看出系统由五个核心实体组成，它们之间的依赖关系是单向且明确的。

**用户**通过 Obsidian 原生的侧边栏 ItemView 与插件交互。所有操作——输入消息、查看检索状态、接受或拒绝写回建议——都在这个视图内完成，不需要切换到外部窗口或浏览器。

**插件容器**承担了 KnoMate 中最多的职责：它渲染 UI（聊天界面、设置页、写回预览卡片），管理索引（解析 Markdown、构建关键词和向量索引、响应 Vault 文件变更），执行工具（检索笔记、读取笔记内容、生成写回预览），以及通过 Obsidian Vault API 写入笔记。插件是唯一能触碰 Vault 的组件——这一约束是代码层面强制执行的，后端物理上没有访问 Vault 文件系统的路径。

**后端容器**被打包为单个 JavaScript 文件（tsup 自包含 bundle，约 281 KB），由插件通过 `child_process.spawn` 以独立子进程方式拉起。它承担 Agent 运行时（AgentLoop 编排单次任务、AgentRunner 管理工具调用循环）、Provider 适配（对接 Ollama 或 OpenAI 兼容 API，处理流式输出格式差异）、ToolRegistry（校验工具参数、根据 scope 决定本地执行还是桥接到插件）和 WebSocket 服务。后端通过 HTTP 协议与外部模型服务通信——本地 Ollama 用 `http://localhost:11434`，远端 OpenAI 兼容 API 用 HTTPS。后端不加载 Obsidian API，不访问 Vault。

**共享协议包**是插件和后端之间的"契约层"。所有跨包的类型定义——包括 12 种 WebSocket 事件的联合类型、5 件工具的 JSON Schema、20 种错误码的枚举、以及端口、维度、超时等常量——都在 shared 包中单一定义。插件和后端通过 npm workspaces 引用，TypeScript 编译器确保两边使用的类型始终一致。工具参数通过 Ajv（编译好的 JSON Schema 校验器）在执行前校验，非法参数在触发模型调用前就会被拦截。

**Vault** 是用户笔记的存储位置——即 Obsidian 打开的本地文件夹，包含所有 `.md` 文件。Vault 访问有且只有一条路径：插件 → `app.vault` API → 文件系统。后端、模型和外部搜索服务都不能直接访问。

### 模块职责

```mermaid
flowchart TB
    subgraph plugin[plugin — Obsidian 插件]
        direction TB
        Main[main.ts] --> Runtime[KnoMateRuntime]
        Main --> View[KnoMateView]
        Main --> Setting[KnoMateSettingTab]
        Runtime --> Index[IndexOrchestrator<br/>KeywordIndex + VectorIndex]
        Runtime --> ToolExec[PluginToolExecutor]
        Runtime --> Writer[VaultWriter]
        Runtime --> Client[KnoMateClient]
        Runtime --> Session[SessionManager]
    end

    subgraph backend[backend — Node.js Agent 后端]
        direction TB
        WSS[websocketServer<br/>+ HTTP /health] --> Handler[messageHandlers]
        Handler --> Loop[AgentLoop<br/>系统提示词注入]
        Loop --> Runner[AgentRunner<br/>工具循环 ≤8]
        Runner --> Registry[ToolRegistry<br/>JSON Schema 校验]
        Runner --> Provider[OllamaProvider<br/>OpenAICompatibleProvider]
        Registry --> Bridge[PluginToolBridge]
        Registry --> WebSearch[TavilyWebSearchProvider]
    end

    subgraph shared[shared — 跨包协议]
        Events[event 类型] & Schemas[工具 JSON Schema] & Errors[20 种错误码] & Const[常量]
    end

    Client <-->|WebSocket| WSS
    plugin -.-> shared
    backend -.-> shared
```

这张模块依赖图展示了三层的内部结构。

**插件侧（plugin）的启动链条**：`main.ts` 是 Obsidian 插件的生命周期入口——它负责注册侧边栏 View（`KnoMateView`）、设置页（`KnoMateSettingTab`）和命令，同时监听 Vault 文件事件以触发索引更新。`KnoMateRuntime` 是这个链条中的核心工厂——用户保存设置或插件启动时，它根据最新的设置创建或重建整个运行时环境：创建 IndexOrchestrator（负责任务编排）、创建 PluginToolExecutor（负责执行四种插件工具）、创建 VaultWriter（负责确认后写入）、创建 KnoMateClient（负责 WebSocket 通信）、创建 SessionManager（负责多会话管理）。这些组件之间不存在循环依赖——Runtime 持有所有组件引用，数据沿着单向边流动。

**后端侧（backend）的处理链条**：`websocketServer` 是入口，它同时监听 WebSocket 连接和 HTTP `GET /health` 请求。`messageHandlers` 负责解析每条客户端消息并路由到对应的 handler——心跳事件直接回复 `ready`，工具结果转交给 PluginToolBridge 去 resolve pending 的 Promise，用户消息创建 AgentLoop 并启动推理。AgentLoop 将 AgentRunner 的内部调用结果（`run()` 的返回值有两种可能：`{ ok: true, content, toolResults }` 或 `{ ok: false, error, toolResults }`）转换为 UI 可消费的 WebSocket 事件。AgentRunner 执行模型调用和工具循环——这是整个后端最核心的循环逻辑。ToolRegistry 在工具执行前校验参数，根据 scope 决定执行路径。Provider 封装了 LLM API 的差异——Ollama 和 OpenAI 兼容 API 的请求格式、流式格式（SSE vs NDJSON）和 tool_call 传输方式各不相同，Provider 层对上层暴露统一接口。

**共享层（shared）** 是纯类型和校验逻辑的集合，不包含运行时可执行逻辑（除了校验函数）。它按功能分为四个子模块：protocol（事件类型定义）、schemas（工具 JSON Schema 和 Ajv 校验器）、errors（20 种错误码）、constants（端口、超时、维度等默认值）。

### 架构边界

架构的核心约束是 Vault 隔离——后端进程永远不能直接触碰用户的 Markdown 文件。这不是"约定"或"最佳实践"，而是从代码层面强制执行的规则：后端没有加载 Obsidian API，不知道 Vault 的文件路径，也没有 `fs` 模块的写权限。这一约束通过以下五条规则实现：

| 规则 | 说明 |
|---|---|
| Vault 隔离 | 后端不直接读取、扫描、创建、修改或删除 Vault 笔记。所有 Vault 操作必须经过插件 → Obsidian Vault API |
| 写回确认 | 后端只能提出写回建议（`propose_note_write` 工具），插件确认后通过 VaultWriter + Obsidian Vault API 执行 |
| 协议通信 | 插件与后端仅通过 WebSocket JSON 事件通信。事件类型在 shared 包定义，工具参数经 Ajv 校验 |
| 联网控制 | 联网搜索默认关闭（`webSearch.enabled: false`）。未启用时对 `web_search` 工具的任何调用都返回 `WEB_SEARCH_DISABLED` |
| API key | 不进入日志、聊天消息、错误信息的 details 字段、测试快照、LLM 上下文。日志输出前一律脱敏 |

这五条规则共同构成了一条安全底线：即使 Agent 在推理过程中产生了幻觉（比如"我应该在 `secret/passwords.md` 里记录一份刚才的信息"），这个意图也无法在未经用户确认的情况下变为实际的 Vault 写入——因为后端根本没有访问 Vault 的能力，它只能通过 WebSocket 把 `write_preview` 推给插件，由插件渲染预览后等用户点"接受"。

## 3. 索引算法

### 从搜索需求到双索引设计

用户在知识库中搜索时，有两种典型需求。一种是精确查找——用户记得某个术语或短语，想找到包含它的笔记。比如"我有一篇笔记提到了'邓宁-克鲁格效应'，帮我找出来"。这时需要的是精确字符串匹配，最好还能按照匹配词的重要性排序。

另一种是模糊探索——用户描述一个概念但不确定笔记中用了什么措辞。比如"我想找讨论'人们高估自己能力'的笔记"，但笔记中写的可能是"过度自信偏差""能力幻觉"或者特定的实验名称。这时需要的是语义层面的匹配，能够把意思相近但措辞不同的内容关联起来。

单一索引无法同时做好这两件事。关键词索引（如倒排索引）精确匹配能力强，但对同义词和近义表达无能为力。向量索引（如 embedding + 余弦相似度）语义泛化能力强，但对专有名词和精确术语的召回不如关键词索引。KnoMate 的做法是两种索引都建、并行检索、结果合并——关键词索引保证"你搜什么就能找到什么"，向量索引保证"你不知道怎么搜的也能被找到"。

### 3.1 索引流水线总览

```mermaid
flowchart LR
    Files[Vault Markdown 文件] --> Parser[MarkdownParser]
    Parser --> Chunks[标题切分片段]
    Chunks --> KW[KeywordIndex<br/>倒排 + IDF]
    Chunks --> Vec[VectorIndex<br/>Embedding + 余弦]

    Query[用户查询] --> Combined[searchCombinedIndex]
    KW --> Combined
    Vec --> Combined
    Combined --> Results[按 path#heading 去重排序<br/>→ topK 结果]
```

上图把索引的完整生命周期分成了两个路径。左边是**构建路径**——它在插件启动或 Vault 文件变更时执行。Vault 中的 Markdown 文件经过解析器拆成片段后，同时送进关键词索引和向量索引两条通道。关键词索引的构建很快（毫秒级，纯字符串处理），向量索引的构建较慢（秒级，需要调用 Embedding API）。两条通道独立运行，互不阻塞。

右边是**查询路径**——它在 Agent 调用 `search_notes` 工具时执行。用户的查询同时送入关键词和向量索引——注意是"同时"而非"先后"——`Promise.all` 并发执行，总耗时取决于两者中较慢的那一个。结果在 `searchCombinedIndex` 中进行去重和合并后返回。

打个比方来说明两种索引的分工。假设用户搜索"认知偏差"：
- 关键词索引会找到所有包含"认知偏差"这四个字（或其 bigram 子串"认知""知偏""偏差"）的笔记片段，按 IDF 加权排序。如果某篇笔记在标题和正文中多次出现这个词，分数就很高。
- 向量索引会把"认知偏差"和所有笔记片段的语义向量做余弦相似度比较。一篇只写了"确认偏误是指人们倾向于寻找支持自己已有信念的证据"的笔记——虽然没有"认知偏差"这四个字，但语义高度相关——也会得高分。
- 合并层把两路的结果按"同一笔记的同一个段落"去重，两路都命中的累积加分排在前面，只被一路命中的排在后面。

### 3.2 Markdown 解析

索引的第一步是把自然书写的 Markdown 笔记变成结构化的、可索引的片段。`MarkdownParser.parseMarkdownNote(path, content)` 负责这一转换。解析过程力求简单和可预测——它不做 AST 构建，只是按约定格式解析。

```
输入：文件路径 + Markdown 原文字符串

处理流程：
  1. YAML frontmatter 提取 → title, tags
     解析文件开头 "---" ... "---" 包裹的 YAML 头部。
     提取 title: 字段（字符串，可选）和 tags: 字段（数组或列表，可选）。
     tags 支持两种 Obsidian 中常见的写法：
       行内数组：tags: [cognitive-bias, psychology]
       列表格式：
         tags:
           - cognitive-bias
           - psychology

  2. 标题收集 → [{ level: 1-6, text, line }]
     遍历 Markdown 正文的每一行，用正则 /^(#{1,6})\s+(.+)$/ 匹配标题行。
     记录每个标题的层级、文本和在原文中的行号。
     层级信息目前未用于排序（后续可用于权重调整），行号用于下一步切分。

  3. 按标题边界切分片段
     找到所有 ## 标题（level=2）作为分段边界：
       每个 ## 标题及其后面的内容（直到下一个 ## 标题或文件末尾）形成一个独立 chunk。
       chunkId = "{filePath}#{headingLine}" ——用行号而非标题文本作为 ID，避免标题重复时的冲突。
     如果文件没有任何标题：
       整个文件作为一个 chunk，chunkId = "{filePath}#body"。

  4. 片段截断
     chunk.content 超出配置的 chunkSize（默认 1200 字符）时截断到前 1200 字符。
     超长笔记（如每日日志或会议记录）被截断后不会让单个片段在检索中占比过大。

输出：{ path, title, tags, headings, chunks: MarkdownChunk[] }
```

每个 `MarkdownChunk` 是一个自包含的检索单元，包含六个字段：

- `chunkId`：唯一标识，格式为 `"{文件路径}#{行号}"` 或 `"{文件路径}#body"`
- `path`：文件在 Vault 中的相对路径，如 `"Projects/KnoMate Design.md"`
- `title`：笔记的展示标题。优先级为 frontmatter 的 `title` > 首个 `#` 标题的文本 > 文件名（去掉 `.md` 后缀）。取 frontmatter 优先是因为 Obsidian 用户习惯用 frontmatter 的 `title` 字段给笔记起一个区别于文件名的显示名称
- `heading`：当前片段所属的 `##` 标题文本。对于 `#body` 片段，heading 等于 title
- `tags`：从 frontmatter 提取的标签数组，用于索引但不用于展示
- `content`：片段的 Markdown 正文，已按 chunkSize 截断

解析的准确度直接影响检索质量。标题切分的粒度决定了搜索结果能否精确到笔记内的某个小节——如果一篇长笔记有 10 个小节，按标题切分后搜索可以定位到具体小节（如"设计考量"节），而不会返回整个笔记让用户去翻阅。

### 3.3 关键词倒排索引

关键词索引是整个检索体系的基石。它不依赖任何外部模型，构建和查询都在毫秒级完成，是用户每次搜索时最先出结果的那一路。

关键词索引内部维护三个 Map 数据结构：

| 结构 | 类型 | 用途 |
|---|---|---|
| chunks | `Map<chunkId, MarkdownChunk>` | 以 chunkId 为键存储完整片段对象，供检索命中后取出展示 |
| inverted | `Map<token, Set<chunkId>>` | 倒排表：从每个 token 映射到包含它的所有 chunkId 集合 |
| docFrequency | `Map<token, number>` | 文档频率：每个 token 出现在多少个不同 chunk 中，用于 IDF 计算 |

倒排表的工作原理很直观——类比书的索引：书末索引告诉你"柏拉图"出现在第 12、45、78 页，这里的倒排表告诉你 token "柏拉图"出现在 chunkId 为 `"Philosophy/Cave.md#4"`、`"Philosophy/Ideas.md#1"` 和 `"Daily/2026-06-15.md#body"` 的三个片段中。查询时给定一个 token，O(1) 时间内就能获取所有命中片段。

#### Tokenize 算法

Tokenize 是关键词索引中最关键也最巧妙的部分。它需要处理英文（天然用空格分词）、中文（无空格分隔）和混合文本，把自然语言转换为可供检索的最小单位。

```
输入：文本字符串（path + title + heading + content + tags 拼接）

1. 规范化
   camelCase 拆分  → "camelCase" → "camel" + "case"
     按大写字母边界将驼峰命名拆开，使"SearchIndex"能匹配只搜"Index"的查询。
   _ 和 - 替换为空格 → "my_file" → "my file"
     下划线和连字符通常是 Obsidian 文件名和标签中的分隔符。
   全小写 → 大小写不敏感匹配。

2. 提取
   正则 /[\p{L}\p{N}]+/gu 匹配 Unicode 字母和数字序列。
   \p{L} 是 Unicode 属性转义，匹配任意语言的"字母"字符——
   包括英文 a-z、中文汉字、日文假名、韩文谚文等。
   \p{N} 匹配任意数字字符。
   这一步把规范化后的文本拆成 token 序列。

3. 中文 bigram 展开
   检查 token 中是否包含汉字（\p{Script=Han}）：
     含汉字 → 保留原完整 token + 生成所有连续二元组
       "洞穴比喻" → ["洞穴比喻", "洞穴", "穴比", "比喻"]
       "认知偏差" → ["认知偏差", "认知", "知偏", "偏差"]
     不含汉字 → 保持 token 不变（英文 token 已经有空格分隔）
   
   为什么需要 bigram：
   中文不像英文用空格分词。如果只把"洞穴比喻"作为一个整体 token，
   用户搜"洞穴"就找不到这篇笔记——因为倒排表中没有"洞穴"这个 key。
   bigram 展开后同时保留了完整 token（精确匹配"洞穴比喻"）和
   二元组（可以匹配只搜"洞穴"或"比喻"的查询）。
   
   为什么不进一步做分词（如 jieba）：
   分词需要词典或统计模型，会大幅增加复杂度。bigram 是一种无需外部
   依赖的折中方案——它会产生一些无意义的二元组（如"知偏"），
   但这些噪声在 IDF 加权和停用词过滤后对结果影响很小，
   而计算成本几乎为零。

4. 去重后过滤
   同一个 token 在同一个 chunk 中多次出现只计一次。
   对去重后的 token 逐一检查：
   · 纯数字 → 丢弃（"2026""42"等无独立检索价值）
   · 单字符英文且非 CJK → 丢弃（"a""b""x"无独立语义）
   · 英文停用词 80+ → 丢弃
   · 中文停用词 40+ → 丢弃
   剩下的 token 才进入倒排索引。
```

停用词过滤是平衡召回率和精确度的关键操作。如果不过滤，每个查询中都会匹配到"的""了""是""in""the""a"等高频词——它们几乎出现在每个 chunk 中，不仅不能帮助区分相关和不相关的片段，还会因为出现在分母中把 IDF 权重压得极低（一个出现在所有 1000 个 chunk 中的词，IDF ≈ log(1+1000/1000) = log(2) ≈ 0.69），反而挤占了真正有区分力的 token 的计算和排序时间。当前停用词表覆盖了中英文最常见的高频功能词，人工挑选而非基于统计——相比自动生成的停用词表，人工选择的优势是不会误删领域特有但恰好高频的词。

#### IDF 加权检索

有了倒排表后，检索的核心问题变为：给定多个查询 token，如何给命中的 chunk 排序。KnoMate 使用 IDF（逆文档频率）加权——核心思想是"出现在越少 chunk 中的词越重要"：

```
输入：查询字符串 query、结果数量 topK

1. tokenize(query) → queryTokens
   对用户查询执行与索引构建相同的 tokenize + 过滤流程。

2. 对 queryTokens 中的每个 token：
   a. 从 inverted Map 获取包含该 token 的所有 chunkId（O(1)）
   b. 计算 IDF = log(1 + totalDocs / docFrequency[token])
      · totalDocs：chunks Map 的大小，即 Vault 中的片段总数
      · docFrequency[token]：包含该 token 的片段数
      · +1 平滑防止 log(1) = 0
   c. 对该集合中的每个 chunkId，在其分值上累加 IDF

3. 按累计分值降序排列所有命中至少一个 token 的 chunk
   分值越高 = 命中越多稀有 token。

4. 取前 topK 个

5. 对每个命中片段调用 extractSnippet() 提取展示用的摘要
```

IDF 的效果用一个具体例子来说明。假设 Vault 有 1000 个 chunk：
- token "笔记" 出现在其中的 800 个 chunk 中——它是几乎所有笔记都会用的常见词 → IDF = log(1 + 1000/800) = log(2.25) ≈ 0.81
- token "洞穴比喻" 只出现在 3 个 chunk 中——它是特定话题的专有名词 → IDF = log(1 + 1000/3) = log(334.33) ≈ 5.81

搜索"洞穴比喻的笔记"时，tokenize 后得到 `["洞穴比喻", "笔记"]`（bigram 展开后还有"洞穴""穴比""比喻"等）。命中同时包含这两个词的 chunk 得分为 0.81 + 5.81 ≈ 6.62，而只包含"笔记"但不涉及"洞穴比喻"的 chunk 得分仅有约 0.81 ×（其他 token 的累加）。差距是 7 倍以上。

这种设计使得常见词几乎不影响排序（权重极低，只是"参与匹配"），而稀有词主导了排序结果。对于中文知识库搜索来说尤其合适——用户搜"Zettelkasten 方法论"时，真正区分相关性的不是"方法论"（太常见），而是"Zettelkasten"（足够稀有）。

#### 摘要提取

检索结果不能只返回一个分数和标题——用户需要看到一段包含搜索关键词的上下文片段来判断相关性。摘要提取不依赖任何外部模型，而是基于一个简单的启发式算法：

```
extractSnippet(content, queryTokens, maxLength=160)：
  对 content 中每个 queryToken 的每个出现位置：
    以该位置为中心，向前后各扩展 maxLength/2 个字符作为窗口
    统计窗口内所有 queryToken 的总出现次数（不区分具体是哪个词）
  遍历完所有出现位置后，返回得分最高窗口的文本
  如果窗口起点在 content 开头之前，开头不加"…"
  如果窗口终点在 content 结尾之后，结尾不加"…"
```

这个算法的效果是——展示给用户的 snippet 是查询词最密集的那段文本。对于查"实验 对照组"的用户来说，snippet 会优先展示同时提到了"实验"和"对照组"的段落，而不是文件开头的 YAML frontmatter。

### 3.4 向量语义索引

关键词索引擅长精确匹配但不懂语义。向量索引反过来——它不关心字符串是否相同，只关心语义是否相近。两者在 KnoMate 中互补。

向量索引的内部结构比关键词索引简单——就是一个数组 `Array<{ chunkId, path, title, content, vector: number[] }>`。每个 chunk 附带一个浮点向量（嵌入表示），检索时遍历全量计算余弦相似度。

#### 为什么需要向量索引

举个实际例子。用户有一篇笔记标题是"过度自信效应"，内容是"人们系统性地高估自己的知识、能力和判断的准确性……"。如果用户搜索"为什么人会高估自己"，关键词索引可能完全找不到这篇笔记——因为全文都没有"高估"这个词（只有"高估"的近似表达"过度自信"），也没有"为什么"（笔记是在描述现象，没有问句）。但向量索引会把"高估自己"的 embedding 和"过度自信效应"的 embedding 做余弦比较，两者在向量空间中距离很近，因此能命中这篇笔记。

这就是双索引的价值——关键词索引负责"字面匹配"（精确但窄），向量索引负责"语义匹配"（模糊但广）。

#### 向量生成

基于 `EmbeddingProvider` 接口，支持两种后端。选择哪种实现取决于用户的偏好和硬件条件：

| Provider | API 端点 | 默认模型 | 默认维度 |
|---|---|---|---|
| OllamaEmbeddingProvider | `POST {baseUrl}/api/embeddings` | nomic-embed-text | 768 |
| OpenAIEmbeddingProvider | `POST {baseUrl}/embeddings` | — | 1536 |

```
输入：chunk 的 "{title} {content}" 拼接文本
      把标题和内容拼接而非只用内容是故意的——标题通常概括了主题，
      放在内容前面有助于向量更好地表示"这个片段在讲什么"。

过程：embedTexts(texts[]) → 并发 HTTP POST
      Ollama API:  body = { model: "nomic-embed-text", prompt: text }
      OpenAI API:  body = { model: "...", input: text }
                   headers = { Authorization: "Bearer {apiKey}" }

输出：number[] 浮点向量，长度等于配置的 dimensions 参数
```

向量生成的性能取决于 Embedding 服务的响应速度。本地 Ollama 的延迟通常在几十到几百毫秒（取决于模型大小和硬件），云端 OpenAI 兼容 API 的延迟取决于网络状况。KnoMate 在构建索引时会并发发送 embedding 请求——所有 chunk 的 embedTexts 调用在 Promise.all 中并行，但实际并发数受限于 HTTP 连接池和 API 服务的处理能力。

维度校验是一个重要的防御措施：如果用户配置了 `dimensions: 768` 但实际上用的模型输出 1536 维（或者反过来），后续 cosine 计算会因为向量长度不匹配而出错。所以每个 Provider 在收到 embedding 响应后立即比对 `embedding.length !== config.dimensions`，不匹配则抛出 `EMBEDDING_REQUEST_FAILED`。

#### Cosine 相似度检索

检索时，对查询文本做同样的 embedding，然后与每个已索引 chunk 的向量计算余弦相似度：

```
输入：查询字符串 query、结果数量 topK

1. 对 query 调用 embedTexts([query])，获取 queryVector

2. 遍历 entries 数组中的每个 chunk：
   similarity = cosineSimilarity(queryVector, chunk.vector)

   余弦相似度的计算很直观：
     dot = Σ(queryVector[i] × chunkVector[i])
       两个向量对应维度相乘再求和。越大 → 方向越一致。
     normQ = √Σ(queryVector[i]²)
     normC = √Σ(chunkVector[i]²)
       各自的 L2 范数，用于归一化消除向量长度的影响。
     result = dot / (normQ × normC)
       归一化到 [-1, 1] 范围：
         ≈ 1  → 语义高度相近（同义词、同一主题）
         ≈ 0  → 语义无关（正交话题）
         ≈ -1 → 语义相反（在 embedding 空间中几乎不会出现）

3. 按 similarity 降序排列，取前 topK 个
```

零向量保护：如果查询向量或 chunk 向量的所有元素都是 0（虽然正常 embedding 不会产生全零向量，但作为防御），分母为 0 会导致 NaN。代码中显式处理了这种情况——`denominator === 0` 时返回 0（视为"不相关"）。

### 3.5 合并检索

`searchCombinedIndex` 是双索引的聚合层。它的职责是把两路检索结果合并为单一的有序列表：

```mermaid
flowchart TD
    Query[查询 query] --> Parallel{并行执行}
    Parallel --> KW[keywordSearch<br/>→ KeywordSearchResult[]]
    Parallel --> Vec[vectorSearch<br/>→ VectorSearchResult[]]
    KW --> Map[按 path#heading 去重 Map]
    Vec --> Map
    Map --> Merge[同 key 结果合并<br/>score 累加<br/>sourceType 标记]
    Merge --> Sort[按合并分值降序]
    Sort --> TopK[取前 topK]
```

合并过程中的每一步都有明确的决策理由：

1. **并行检索**：关键词和向量的检索操作互不依赖，放在 `Promise.all` 中并行执行是最直接的优化——总耗时取决于较慢的那一路，而非两者之和。对于典型的搜索场景，关键词检索通常快于向量检索（毫秒级 vs 秒级），所以并行并不会让关键词等待向量。

2. **去重键的设计**：用 `"{path}#{heading}"` 而不是 `chunkId`。原因是同一个笔记的同一个段落可能同时被关键词和向量两路命中——关键词因为包含查询中的精确词汇，向量因为语义相近。如果用 chunkId 去重，这两路会被识别为同一个 chunk；如果用 heading 去重，同一标题下的多个 chunk 可能被合并。`path + heading` 的组合恰到好处——同一个标题段落只出现一次，不同标题段落的 chunk 被视为不同结果。

3. **分数累加而非取最大值**：如果关键词给某 chunk 打了 3.5 分，向量给了 0.85 分，合并后的分数是 4.35 而不是 max(3.5, 0.85)。这意味着被两路同时命中的片段排名会高于只被一路命中的——即使单独任何一路的分数都不是最高的。

4. **sourceType 标记**：每个结果标注其命中来源。`"keyword"` 表示仅关键词命中，`"vector"` 表示仅语义命中，`"keyword+vector"` 表示两路都命中。这个标记在技术上不影响排序，但为后续的 UI 改进（如在搜索结果卡片上展示"精确匹配"或"语义相关"标签）保留了可能。

5. **snippet 优先级**：如果两路都命中，优先取关键词检索的 snippet。原因是关键词检索的 snippet 是基于查询词密度算法提取的（展示查询词最密集的区域），更有针对性；向量检索本身不生成 snippet——它的 `VectorSearchResult` 只有 `score` 和 `content` 前 160 字符的 fallback 截断。

6. **最终排序**：按合并分值降序排列，取前 `topK` 个。topK 由 `settings.indexing.topK` 控制（默认 8）。

### 3.6 索引生命周期

索引不是一次建完就永远不变的。用户在不停地创建、编辑、重命名和删除笔记，索引需要感知这些变更并做出响应。

```mermaid
flowchart TD
    Start[插件启动 / 设置变更] --> Compute[computeFingerprint<br/>所有 md 文件 {path}:{mtime}<br/>排序拼接 → 整数 hash]
    Compute --> Compare{比对上次快照}
    Compare -->|指纹匹配 + lastBuiltAt 非空| Skip[跳过重建]
    Compare -->|指纹不匹配| Rebuild[全量重建]

    Rebuild --> Read[遍历 vault.getMarkdownFiles]
    Read --> Parse[逐个 parseMarkdownNote]
    Parse --> AddKW[KeywordIndex.addChunks]
    Parse --> AddVec[VectorIndex.addChunks<br/>并发 embedTexts]
    AddKW --> Save[保存快照到 plugin data<br/>knomate-index-snapshot]
    AddVec --> Save

    Event[Vault 文件事件<br/>create/modify/delete/rename] --> Debounce[5 秒防抖]
    Debounce --> Rebuild
```

生命周期的核心机制是指纹比对。指纹是对 Vault 整体状态的紧凑表示——一个整数：

**指纹计算**：遍历 Obsidian 的 `app.vault.getMarkdownFiles()` 获取全部 Markdown 文件的元信息。对每个文件取 `{相对路径}:{最后修改时间}` 作为指纹片段（例如 `"Projects/KnoMate.md:1710000000000"`）。按路径字母序排序后，把所有片段用 `|` 拼接成一个长字符串，通过 djb2 变体的哈希算法转为整数。这个整数的特性是——仅当文件集合（增删文件）或文件修改时间（编辑内容）发生了变化，指纹才会改变。重命名文件会同时改变路径和顺序，所以也会改变指纹。

**快照比对**：启动时从 Obsidian 的 plugin data（`knomate-index-snapshot` key）加载上次保存的快照。快照包含 `fingerprint`（上次的指纹）、`files`（文件数）、`chunks`（片段数）和 `lastBuiltAt`（上次构建时间戳）。比对逻辑有两个条件：(1) `snapshot.fingerprint === currentFingerprint`（Vault 自上次索引后无变化），(2) `snapshot.lastBuiltAt !== ""`（上次确实完成过构建，而非保存了空快照）。两个条件同时满足时才跳过重建。

条件 (2) 是为了防止一个具体的 bug：插件首次启动时还没有快照，如果在 `onunload` 中保存了一个空的 IndexSnapshot（`{ fingerprint: "", files: 0, chunks: 0, lastBuiltAt: "" }`），下次启动时 `fingerprint === currentFingerprint` 的比对会是 `"" === ""`（true），导致永远不重建。`lastBuiltAt` 非空的检查解决了这个问题。

**全量重建**：当指纹不匹配时执行。遍历所有 `.md` 文件，逐个调用 `app.vault.read(file)` 读取内容 → `parseMarkdownNote()` 解析 → `keywordIndex.addChunks()` 和 `vectorIndex.addChunks()` 分别添加。向量构建的并发由 `Promise.all(chunks.map(c => vectorIndex.addChunk(c)))` 实现——所有 chunk 同时发送 embedding 请求。

**增量触发**：Obsidian 提供了 Vault 级别的事件监听——当任何 `.md` 文件被创建（create）、修改（modify）、删除（delete）或重命名（rename）时触发回调。KnoMate 将这些事件汇总后做 5 秒防抖——如果用户在 5 秒内连续做了多次修改（比如在编辑器里快速打字，Obsidian 的自动保存可能每隔几秒触发一次 modify 事件），只执行最后一次重建。防抖通过 `clearTimeout` + `setTimeout` 实现，是前端中最常见的"等用户停止操作后再执行"模式。

**快照持久化**：重建完成后立即保存新快照。此外，在插件卸载（`onunload`）和用户保存设置（`saveSettings`）时也保存——多路径覆盖确保快照尽可能不丢失。

当前重建策略是全量重建而非增量（只重建变更的文件）。这个选择是刻意的——对于中小规模 Vault（几百到几千篇笔记），全量重建的耗时在可接受范围内，而增量的实现复杂度要高得多（需要维护文件路径到 chunk 的映射、处理重命名、处理标题变更导致的 chunk 重组）。后续大 Vault 场景的方向是引入增量更新。

## 4. Agent 运行时

Agent 运行时是 KnoMate 中负责"思考"的部分——它接收用户消息，管理工具调用循环，协调 LLM 推理和插件工具执行。在架构层面，它位于后端进程中，不直接接触 Vault 或 UI。

### 4.1 调用流程

下面这张时序图展示了从用户在侧边栏输入到最终回复的完整路径：

```mermaid
sequenceDiagram
    autonumber
    actor User as 用户
    participant View as KnoMateView
    participant Client as KnoMateClient
    participant WS as WebSocketServer
    participant Loop as AgentLoop
    participant Runner as AgentRunner
    participant Provider as LLM Provider
    participant Registry as ToolRegistry

    User->>View: 输入任务并发送
    View->>Client: sendUserMessage(content)
    Client->>Client: 乐观更新 UI（写入用户消息）
    Client->>WS: user_message { content, messages: history }
    WS->>Loop: runUserMessage(content, taskId, history)

    Loop->>Loop: history 无 system → 注入 SYSTEM_PROMPT
    Loop-->>WS: task_status: calling_model
    WS-->>View: 状态更新

    Loop->>Runner: run({ messages, tools, onDelta, onToolCall })
    Runner->>Provider: chat(messages, tools, onDelta)

    loop 工具调用循环 ≤8 轮
        Provider-->>Runner: tool_calls [{ callId, tool, arguments }]
        Runner-->>WS: task_status: searching_notes / web_searching
        Runner->>Registry: execute(toolCall)
        Registry->>Registry: Ajv JSON Schema 校验参数

        alt 插件作用域工具
            Registry->>WS: tool_call
            WS->>Client: tool_call
            Client->>Plugin: execute
            Client->>WS: tool_result
            WS->>Registry: resolve
        else 后端作用域工具
            Registry->>Registry: 本地执行
        end

        Registry-->>Runner: ToolResultEnvelope
        Runner->>Runner: 写入 assistant tool_calls 消息
        Runner->>Runner: 写入 tool 结果消息
        Runner->>Provider: 带结果继续 chat
    end

    Provider-->>Runner: final content
    Runner-->>Loop: { ok: true, content, toolResults }
    Loop-->>WS: message { content } 或 write_preview
    WS-->>View: 最终回答 / 写回预览
```

流程可以自然分为四个阶段：

**发送阶段**（步骤 1-5）：用户在 View 中输入文本并按发送。KnoMateClient 收到 `sendUserMessage` 调用后做两件事——先截取最近 `contextTurns × 2` 条历史消息作为多轮对话上下文，再执行乐观更新（将用户消息立即写入 ChatState 并在 UI 中显示，不等待服务端响应）。乐观更新让聊天体验更流畅——用户发送后消息立刻出现在聊天区，不会出现"点了发送但消息没出来"的延迟感。如果后续发送失败（WebSocket 断连），乐观更新的消息不会被撤回（它已经写入对话历史），但会在 UI 中显示一条错误提示。

**推理阶段**（步骤 6-12）：AgentLoop 收到用户消息后，首先检查 history（插件传来的历史消息列表）的第一条是否为 `role: "system"`。如果不是（首次对话），则在消息列表最前面插入预定义的系统提示词——这个提示词告诉 LLM 它是 KnoMate、有什么工具可用、以及回答时应该遵守的规则。随后 AgentLoop 推送 `task_status: calling_model`，UI 据此展示"思考中"动画（三个波尔卡跳动点）。AgentRunner 获得完整的 messages 数组（system + 历史 user/assistant + 当前 user message）和 tools 定义（5 件工具的 JSON Schema），一并发给 LLM。

**工具调用阶段**（步骤 13-25，可选，最多 8 轮）：LLM 在推理过程中可能决定调用工具而非直接回复。当 LLM 返回的是 `tool_calls` 数组（而非 final 的 `content`），AgentRunner 进入工具循环。每轮循环的核心操作是：(1) 通过 `onToolCall` 回调通知 UI 当前正在执行的工具（UI 据此展示 `"正在搜索笔记..."` 或 `"正在联网搜索..."`）；(2) 通过 ToolRegistry 执行工具并获取结果；(3) 将 assistant 的工具调用声明和 tool 角色的执行结果写入 messages 历史；(4) 将更新后的 messages 再次发送给 LLM。这个"写入历史→继续推理"的循环设计是 OpenAI 函数调用范式在当前 LLM 生态中的标准做法——LLM 通过阅读自己的工具调用历史和执行结果来决定下一步推理。

**响应阶段**（步骤 26-30）：LLM 最终返回 `finish_reason = "stop"`（而非 `"tool_calls"`）。如果 LLM 启用了流式输出（stream: true），最终的 content 是在流式过程中逐步累积的——每次 `onDelta(chunk)` 通过 WebSocket `delta` 事件推送到 UI，UI 将其累积到 `streamingContent` 中实时显示。流结束时 AgentRunner 收到完整的 content，包装为 `{ ok: true, content, toolResults }` 返回给 AgentLoop。AgentLoop 检查 toolResults 中是否包含写回预览——如果有，发送 `write_preview` 事件让 UI 展示确认卡片；如果没有，发送 `message` 事件让 UI 展示最终回答。

### 4.2 AgentLoop — 任务编排

`AgentLoop` 是 Runner 和 WebSocket 事件层之间的翻译层。它是一个轻量级的编排器，不包含复杂的逻辑——主要工作是"把 Runner 的输出转成 UI 事件，把 UI 不需要的内部状态过滤掉"。

它承担三个职责：

**系统提示词注入**：在消息列表最前面插入预定义的 `SYSTEM_PROMPT`——但只在历史中没有 system 消息时才注入。多轮对话中的第二轮及之后，历史中已经包含了第一轮注入的 system 消息，所以跳过。这个判断是简单的数组检查 `history?.some(m => m.role === "system")`，确保多轮对话中不会出现重复的系统提示词。

**事件转换**：Runner 暴露了四个回调和一个返回值，AgentLoop 把每个都映射为一个 WebSocket 事件：
- `onStatus(status)` → `{ event: "task_status", status }`——告诉 UI 当前任务处于什么阶段
- `onDelta(content)` → `{ event: "delta", content }`——流式文本片段
- `onMessage(content)` → `{ event: "message", content }`——最终完整回复
- `onToolCall(toolName)` → `{ event: "task_status", status: "searching_notes" | "web_searching" }`——根据工具名推送对应的状态
- `onWritePreview(preview)` → `{ event: "write_preview", preview }`——写回预览

**写回预览检测**：Runner 返回的 `toolResults` 是一个 `ToolResultEnvelope[]` 数组——混合了 search_notes 的搜索结果、read_current_note 的笔记内容、以及 propose_note_write 的写回预览。AgentLoop 遍历这个数组，用类型守卫 `isWritePreviewResult()` 检查每个结果是否为 `{ preview: WritePreviewPayload }` 结构——如果是，触发 `onWritePreview`；如果不是，忽略。这与 OpenAI 工具调用的回传机制一致——每个工具结果都是独立的，LLM 在下一轮推理中决定如何处理它们。

系统提示词是 KnoMate Agent 的"角色说明书"。它以中文编写，包含三个部分：
1. 角色声明："你是 KnoMate，一个运行在 Obsidian 中的个人知识库助手"
2. 能力清单：逐项列出 5 件工具的名称和功能描述
3. 行为准则（四条）：
   - 优先用 search_notes 查找相关知识再回答，引用来源时注明笔记标题或路径
   - 联网搜索结果需要标注 URL 来源
   - 写回前先展示预览等用户确认，不得擅自修改 Vault
   - 回答简洁、结构化，使用 Markdown 格式；不确定时诚实说明

这个提示词刻意写得简短——太长的系统提示词会消耗 context window（每轮对话都要携带），而且部分小模型（如 7B/8B 级别）对过长的系统指令遵从度反而下降。如果后续需要更复杂的 Agent 行为（如工具选择策略、多步规划提示），可以通过追加而非替换的方式扩展。

### 4.3 AgentRunner — 工具调用循环

`AgentRunner` 是 KnoMate 最核心的算法组件。它的伪代码描述了单次 Agent 任务的完整执行逻辑：

```
run(request):
  messages = [...request.messages]
    // 从 AgentLoop 传来的 messages，已包含 system prompt + history + user message
  toolResults = []
    // 累计本次任务中所有工具调用的结果

  // 主循环：最多 8 轮
  for loop = 0; loop < maxToolLoops(8); loop++:

    // === 第 1 步：调用模型 ===
    response = provider.chat(messages, tools, onDelta)
    // 模型可能返回：
    //   { type: "final", content: "..." }     → 直接回答完毕
    //   { type: "tool_calls", toolCalls: [...] } → 需要调用工具
    //   抛出异常                              → 网络错误、API key 无效等

    if response 调用失败（如网络错误、超时）:
      return { ok: false, error, toolResults }

    // === 第 2 步：判断是否可以直接结束 ===
    if response.type === "final":
      if content 为空或只含空白:
        return { ok: false, error: "MODEL_REQUEST_FAILED: 空回复" }
      return { ok: true, content, toolResults }

    // === 第 3 步：校验工具调用 ===
    if response.toolCalls 是空数组:
      return { ok: false, error: "MODEL_REQUEST_FAILED: 空工具调用数组" }
    // 正常情况下，LLM 要么返回 final，要么返回非空的 tool_calls
    // 返回空 tool_calls 通常表示模型行为异常

    // === 第 4 步：通知进度 ===
    for each toolCall in response.toolCalls:
      onToolCall(toolCall.tool)
    // UI 据此展示 "正在搜索笔记..." 或 "正在联网搜索..."

    // === 第 5 步：写入 assistant 的 tool_calls 声明 ===
    messages.push({
      role: "assistant",
      content: response.content ?? "",
      tool_calls: response.toolCalls.map(tc => ({
        id: tc.callId,
        type: "function",
        function: {
          name: tc.tool,
          arguments: JSON.stringify(tc.arguments)
        }
      }))
    })
    // 这是 OpenAI 标准格式。Ollama 也兼容此格式（在最近的版本中）。
    // content 可能为空——如果 LLM 在返回 tool_calls 时没有附文，
    // 用空字符串占位而非省略字段。

    // === 第 6 步：并发执行所有工具 ===
    results = await Promise.all(
      response.toolCalls.map(tc => registry.execute(tc))
    )
    // Promise.all 并发执行，而非 for-await 串行。
    // 这对 LLM 同时调用 search_notes 和 read_current_note 时尤其重要——
    // 两个操作互不依赖，并发执行比串行快一倍。

    // === 第 7 步：写入 tool 结果到历史 ===
    for each result in results:
      toolResults.push(result)
      messages.push({
        role: "tool",
        tool_call_id: result.callId,
        content: JSON.stringify(result)
      })
    // 以 tool 角色写入历史，format 为 OpenAI 标准——
    // tool_call_id 对应 assistant 消息中 tool_calls[i].id

    // === 回到第 1 步，继续下一轮 ===

  // 循环 8 轮后仍未得到 final 回复
  return { ok: false, error: TOOL_LOOP_LIMIT_EXCEEDED, toolResults }
```

关键规则背后的设计考量：

| 规则 | 值 | 为什么这样设计 |
|---|---|---|
| 最大工具循环 | 8 轮 | 8 轮对当前工具数量（5 件）足够：比如"搜索 A → 读笔记 B → 搜索相关 C → 总结"只需要 2-3 轮。设置上限的目的是防止 LLM 进入"调用工具→结果不满意→再次调用→仍不满意"的死循环——这在某些开源小模型上偶有发生。一旦超过，返回 `TOOL_LOOP_LIMIT_EXCEEDED` 错误并附带已完成的 toolResults（部分结果仍有价值） |
| 工具并发执行 | `Promise.all` | 多个不相关的工具调用同时执行。例如 LLM 同时搜索"认知偏差"和"确认偏误"，两个关键词检索相互独立，串行执行总耗时 = T1 + T2，并发执行 ≈ max(T1, T2) |
| 空 content 判定 | 视为失败 | 空回复对用户没有价值。如果 LLM 返回了 `{ finish_reason: "stop", content: "" }`，静默地在 UI 中什么都不展示会让用户困惑"Agent 卡住了？"。直接报错反而明确 |
| 空 tool_calls 判定 | 视为失败 | `{ finish_reason: "tool_calls", tool_calls: [] }` 是矛盾信号——声明了要用工具但又不给具体的调用。通常是模型输出异常 |
| 历史写入格式 | OpenAI 格式 | `role: "assistant" + tool_calls[{id, type, function}]` 和 `role: "tool" + tool_call_id` 是 OpenAI 的函数调用规范，Ollama 在 0.1.33+ 版本中也开始支持此格式。选择它而非原始的函数调用（deprecated）是为了兼容主流模型 |

### 4.4 ToolRegistry — 校验与分发

`ToolRegistry` 是工具调用的守门人。它做三件事：校验参数是否合法、判断工具在哪里执行、根据判断执行或桥接。

```mermaid
flowchart TD
    Execute[toolRegistry.execute] --> Validate[validateToolArguments<br/>Ajv JSON Schema 校验]
    Validate -->|失败| Err[返回 INVALID_TOOL_ARGUMENTS]
    Validate -->|通过| Scope{工具 scope}

    Scope -->|plugin| Bridge[PluginToolBridge.requestPluginTool]
    Bridge --> Pending[存入 pending Map<br/>key = callId]
    Pending --> WS[通过 WebSocket 发送 tool_call]
    WS --> Wait[等待 Promise]
    Wait --> Resolve[收到 tool_result 后 resolve]
    Resolve --> Delete[从 pending 中删除]

    Scope -->|backend| Local{工具名}
    Local -->|web_search| WebSearch[WebSearchProvider.search]
```

**参数校验**是 Ajv（JSON Schema 校验器）的典型用法。例如 `search_notes` 的 schema 声明 `query` 最小长度 1、`topK` 范围 1-20，如果 LLM 传了 `{ query: "", topK: 100 }`，Ajv 在工具实际执行之前就拦截并返回 `INVALID_TOOL_ARGUMENTS`（附带详细的校验错误信息）。这个错误会在 AgentRunner 的工具结果历史中写入，LLM 在下一轮推理中看到"上次参数校验失败"后可以调整参数重试。

**插件作用域工具**的 Bridge 机制值得展开。当 ToolRegistry 判断一个工具的 scope 是 `"plugin"` 时，它调用 `PluginToolBridge.requestPluginTool()`。Bridge 内部维护一个 `Map<callId, { resolve, reject, timer }>`——每个 pending 的工具调用在这里占据一个条目：
- 创建条目时，同时启动一个 30 秒的 `setTimeout`——超时则 reject 为 `PLUGIN_TOOL_TIMEOUT` 并从 Map 中删除
- 通过 WebSocket 发送 `{ event: "tool_call", taskId, callId, tool, arguments }`
- 等待插件侧执行完毕并通过 WebSocket 回传 `{ event: "tool_result", taskId, callId, ok, result }`
- 收到结果后，按 `callId` 从 Map 中找到对应的 `{ resolve, reject, timer }`，清除超时定时器，调用 `resolve(toolResultEnvelope)`

这个 Promise-based 的桥接模式让异步的 WebSocket 往返对 ToolRegistry 的调用者（AgentRunner）来说是透明的——AgentRunner 只需要 `await registry.execute(toolCall)`，不需要知道工具是本地执行还是跨越 WebSocket 到插件侧执行。

**后端作用域工具**（当前仅 `web_search`）在本地执行，不需要经过 WebSocket。`DisabledWebSearchProvider` 是 `web_search` 未启用时的 fallback 实现——它直接返回 `{ ok: false, error: { code: "WEB_SEARCH_DISABLED", message: "联网搜索未启用" } }`，不发起任何 HTTP 请求。这个简单的 fallback 比"在 ToolRegistry 层面检查开关再决定是否暴露工具"更安全——Agent 在所有配置下看到的是同一套工具列表，只是未启用时调用会失败——这样 LLM 的行为更可预测（它不需要在"有没有 web_search 工具"这个变化中适应）。

### 4.5 Provider — 流式输出与格式兼容

Provider 层是 KnoMate 与 LLM 世界之间的接口。上层 AgentRunner 只需要传入 messages 和 tools、监听 onDelta 回调、获取返回的 `{ type, content, toolCalls }` 即可——它不需要知道 HTTP 端点的路径、请求体的格式、或者流式响应的解析方式。

```mermaid
flowchart LR
    Factory[providerFactory] -->|KNOMATE_PROVIDER=ollama| Ollama[OllamaProvider]
    Factory -->|KNOMATE_PROVIDER=openai-compatible| OpenAI[OpenAICompatibleProvider]

    Ollama --> OllamaAPI[POST /api/chat<br/>stream: true]
    OpenAI --> OpenAIAPI[POST /v1/chat/completions<br/>stream: true]

    OllamaAPI --> SSE[SSE 格式<br/>逐行 JSON]
    OpenAIAPI --> NDJSON[NDJSON 格式<br/>data: {...}]

    SSE --> Parser[统一解析<br/>delta.content + delta.tool_calls]
    NDJSON --> Parser

    Parser --> Delta[onDelta 回调]
    Parser --> ToolCalls[tool_calls 增量合并]
```

**双格式兼容**是 `OpenAICompatibleProvider` 中比较有意思的实现细节。标准的 OpenAI Chat Completions API 在 `stream: true` 时返回 SSE（Server-Sent Events）格式——每行以 `data: ` 开头，后跟 JSON，以 `data: [DONE]` 结束。但很多 OpenAI 兼容的第三方 API（包括部分国内服务）在实现上有差异——它们直接返回 NDJSON（Newline-Delimited JSON），即每行一个完整的 JSON 对象，没有 `data: ` 前缀。KnoMate 的解析器对两种格式做统一处理：先 `trim()`，如果以 `data: ` 开头就切掉前缀（标准 SSE），否则直接解析（裸 NDJSON）。这个简单判断使得同一个 Provider 可以同时对接标准 OpenAI API、DeepSeek API、本地 vLLM 实例等不同服务。

**工具调用的增量合并**是流式模式下处理 function calling 的关键逻辑。非流式模式下，LLM 在一次响应中返回完整的 `tool_calls` 数组——每个元素包含 `function.name` 和 `function.arguments`（已组装好的 JSON 字符串）。但在流式模式下，一个 `tool_call` 可能跨多个 chunk 到达：
- Chunk 1：`delta.tool_calls[0] = { index: 0, function: { name: "search_notes" } }`
- Chunk 2：`delta.tool_calls[0] = { index: 0, function: { arguments: "{\"query\":" } }`
- Chunk 3：`delta.tool_calls[0] = { index: 0, function: { arguments: "\"洞穴\"," } }`
- Chunk 4：`delta.tool_calls[0] = { index: 0, function: { arguments: "\"topK\":8}" } }`

Provider 在每收到一个 chunk 时，将 `delta.tool_calls` 的片段按 `index` 字段合并到 `toolCallAccumulator` Map 中。当某个 index 的 `name` 和 `arguments` 都齐备（arguments 能成功 `JSON.parse`）时，该工具调用被视为完成，从 accumulator 中移出。这个增量组装过程完全透明——AgentRunner 和 AgentLoop 不需要知道工具调用是在流式中逐步到达的，它们只关心"最终有一个完整的 tool_calls 数组"。

**流式错误检测**内嵌在解析循环中。每个 chunk 在解析 JSON 后都会检查是否包含 `error` 字段（OpenAI 和 Ollama 在流式错误时可能在某个 chunk 中返回 `{ error: { message: "..." } }`）。一旦检测到，立即中止流式读取（不再消费后续 chunk），将已累积的 delta 内容和错误信息一起返回。这防止了"流到一半报错，UI 却已经展示了部分错误内容"的情况。

## 5. WebSocket 通信协议

### 为什么用 WebSocket

插件和后端之间的通信选择了 WebSocket 而非 HTTP REST API。WebSocket 的两个特性恰好匹配 KnoMate 的需求。一是全双工——后端需要主动向插件推送事件（流式 delta、工具调用、写回预览），而插件也需要主动向服务端发送事件（用户消息、工具结果、写回决策）。HTTP 只能由客户端发起请求，做服务端推送需要用 Server-Sent Events 或长轮询，复杂度更高。二是长连接——一次会话中可能有数十次工具调用往返和数百个 delta chunk，如果每次都用 HTTP 请求（带完整的 HTTP 头和三次握手），开销会显著增加。WebSocket 建立连接后保持打开，每条消息是一个 JSON frame，没有额外的 HTTP 开销。

WebSocket 地址默认为 `ws://127.0.0.1:48765`——本地回环地址加上一个非特权端口（>1024，非 IANA 注册，低冲突概率）。`127.0.0.1` 而非 `localhost` 的选择避免了 DNS 解析开销（尽管对 localhost 来说微乎其微），也避免了某些系统上 localhost 同时绑定 IPv4 和 IPv6 导致的连接问题。

### 5.1 连接状态机

连接状态机描述了从建立连接到任务完成的完整生命周期：

```mermaid
stateDiagram-v2
    [*] --> disconnected
    disconnected --> connecting: client.connect(url)
    connecting --> connected: open / ready 事件
    connecting --> disconnected: error / close
    connected --> calling_model: user_message
    calling_model --> searching_notes: tool_call(search_notes)
    searching_notes --> calling_model: tool_result
    calling_model --> web_searching: tool_call(web_search)
    web_searching --> calling_model: tool_result
    calling_model --> waiting_write_confirm: write_preview
    waiting_write_confirm --> writing_note: 用户接受
    waiting_write_confirm --> cancelled: 用户拒绝
    writing_note --> completed: Vault 写入成功
    calling_model --> completed: message
    calling_model --> failed: error
    connected --> disconnected: close / 进程退出
```

这个状态机反映了两个有意思的设计特性。**工具可嵌套**：`calling_model` → `searching_notes` → `calling_model` → `web_searching` → `calling_model` 的路径可以往复——Agent 在一次任务中可以先搜本地笔记，发现信息不够再触发联网搜索，然后回到思考状态继续推理。UI 根据当前状态展示不同的提示文字和动画。

**写回中断**：`waiting_write_confirm` 是唯一需要人为介入的状态。当 Agent 产生写回建议后，流程暂停——LLM 推理完全停止——直到用户做出接受或拒绝的选择。这个暂停不会被跳过或超时自动继续——用户不点按钮，Agent 就保持在等待状态。这是"Agent 建议、用户决策"模型的直接体现。

### 5.2 事件矩阵

KnoMate 的通信协议定义了 12 种 WebSocket 事件，按方向分为两大类。所有消息都是 `{ event: "...", ... }` 格式的 JSON 对象：

| 方向 | 事件 | 触发条件 | 携带数据 |
|---|---|---|---|
| 后端→插件 | `ready` | 连接建立 | connectionId |
| 后端→插件 | `task_status` | 任务阶段变化 | taskId, status (10 种) |
| 后端→插件 | `delta` | 流式文本片段 | taskId, content |
| 后端→插件 | `message` | 模型最终回复 | taskId, content |
| 后端→插件 | `tool_call` | 请求插件执行工具 | taskId, callId, tool, arguments |
| 后端→插件 | `write_preview` | 写回建议生成 | taskId, preview (含 proposalId, operation, targetPath, content, summary, sources, diff) |
| 后端→插件 | `error` | 任何错误 | taskId, error (code, message, details) |
| 插件→后端 | `user_message` | 用户发送消息 | taskId?, content, messages (历史消息数组) |
| 插件→后端 | `tool_result` | 工具执行完成 | taskId, callId, ok, result/error |
| 插件→后端 | `write_decision` | 用户确认/拒绝写回 | taskId, accepted, proposalId? |
| 插件→后端 | `cancel_task` | 用户取消任务 | taskId |
| 插件→后端 | `heartbeat` | 连接保活 | timestamp? |

`delta` 和 `message` 是互斥关系——流式输出期间后端不断推送 `delta` chunk，流结束时发送一条 `message`（完整 content）。同一个任务在 `message` 之后不会再出现 `delta`。这种事件设计让 UI 侧的渲染逻辑清晰：`delta` → 追加到 streamingContent（带闪烁光标），`message` → 替换为完整 content（渲染 Markdown + 加复制按钮）。

`user_message` 的 `messages` 字段携带多轮对话历史（仅 user 和 assistant 角色，不含 system），由 KnoMateClient 在发送前从 ChatState 中截取最近 N 条。默认 N = `contextTurns × 2`（10 轮 = 20 条消息）。

### 5.3 任务状态

10 种任务状态覆盖了从发起请求到最终完成的完整路径：

```
idle → searching_notes → calling_model → completed
                      → web_searching  → failed
                      → waiting_write_confirm → writing_note → completed
                                              → cancelled
```

`idle` 是初始态（还没有发送任何消息或上一个任务已经完成），`searching_notes` 和 `web_searching` 区分了搜索类型（UI 可以展示不同的图标和提示文字），`waiting_write_confirm` 是唯一需要用户交互的暂停状态。

### 5.4 多轮对话上下文

多轮对话让 Agent 能够记住之前的交流内容——用户追问"展开第三点"时，Agent 需要知道上一轮讨论的完整上下文才能给有意义的回答。

实现方式是 KnoMateClient 在发送 `user_message` 时附带 `messages` 字段。这是一个数组，包含从 ChatState.messages 中截取的最近 N 条消息（仅 user 和 assistant 角色）。每轮对话 = 1 条 user + 1 条 assistant，携带轮数由 `settings.indexing.contextTurns` 控制（默认 10 轮 = 20 条消息）。后端 AgentLoop 收到后，检查历史首条是否为 system 角色——若是则直接使用（多轮对话复用已注入的系统提示词），若否则注入。

这个设计的微妙之处在于——系统提示词只在历史中不存在时才注入，而不是每次都由插件传。原因是插件端的 ChatState 不知道系统提示词是什么（它只在后端代码中定义），如果插件每次传空 history，后端就要每次注入——结果就是每轮对话都携带一份重复的系统提示词，浪费 context window。而让后端"看第一轮有没有 system"就实现了——第一轮注入，后续轮次不再重复注入。

## 6. 安全设计

KnoMate 的安全模型围绕一个非常直观的原则构建：**Agent 可以建议任何东西，但只有用户能决定是否写入 Vault**。这不是依靠 LLM 的"自觉"或提示词的约束——它是在代码层面强制执行的。后端代码中没有 `fs.writeFile` 调用，没有 Obsidian Vault API 的引用，甚至不知道 Vault 文件系统的绝对路径。

### 6.1 写回确认链

```mermaid
flowchart TD
    Agent[Agent 调用 propose_note_write] --> Plugin[PluginToolExecutor]
    Plugin --> Preview[生成 WritePreview<br/>proposalId · operation · targetPath · content<br/>summary · sources · diff[]]
    Preview --> UI[侧边栏展示预览 + LCS diff]

    UI --> Decision{用户选择}
    Decision -->|接受| Writer[VaultWriter.write<br/>Obsidian Vault API]
    Writer -->|成功| Notify[sendWriteDecision accepted=true]
    Writer -->|失败| Err[chat.lastError<br/>不发送 accepted=true]

    Decision -->|拒绝| Reject[清空 pendingWritePreview<br/>sendWriteDecision accepted=false<br/>Vault 不变]
```

写回确认链共五步，其中从 Agent 调用到预览生成的几步是全自动的，但最后一步的决策权完全在用户手中：

1. **Agent 决定写回**：LLM 在推理过程中认为需要沉淀结果，调用 `propose_note_write` 工具，传递操作类型、目标路径和写入内容。这个调用可以包含错误——比如 Agent 幻觉出一个不存在的路径——这正是需要后续步骤来拦截的。

2. **生成预览**：PluginToolExecutor 将工具参数封装为 `WritePreviewPayload` 对象，包含 proposalId（UUID，用于后续追踪）、operation（三种之一）、targetPath、content、summary（用于预览卡片标题）、sources（来源引用数组，标注笔记路径或 URL）和 diff（行级差异，仅 update 操作产生）。预览生成不修改任何文件——它只是把"如果用户接受，将会发生什么"的信息打包好。

3. **展示预览**：KnoMateView 在聊天区渲染一张预览卡片。卡片包含完整内容的 Markdown 渲染（用户可以审阅 Agent 准备写入什么）、LCS diff 差异可视化（绿色 + 和红色 - 标记变更）、以及来源追溯。用户看到的不只是一个"接受/拒绝"按钮——他们能看到完整的内容，在确认前充分审阅。

4. **用户决策**：这是唯一的人为断点。用户点击"接受"或"拒绝"。在点击之前，Agent 推理处于暂停状态——不消耗模型调用，不继续生成内容。

5. **执行或放弃**：接受时，VaultWriter 通过 Obsidian Vault API 执行写入——`app.vault.create()`（新建）、`app.vault.adapter.write()`（覆写）或 `app.vault.adapter.append()`（追加）。操作成功后才向 Agent 发送 `write_decision { accepted: true }`。写入失败时不发送 accepted=true——这样 Agent 可以感知到失败并尝试不同的路径。拒绝时，pendingWritePreview 被清空，write_decision { accepted: false } 通知 Agent 用户放弃了这次写回。

三种写回操作的差异：

| 操作 | 具体行为 | 安全约束 |
|---|---|---|
| `create_note` | 创建目标路径的父目录（如不存在），新建 `.md` 文件，写入 content | 目标路径已有文件时拒绝覆盖——不会意外覆写用户的已有笔记 |
| `append_to_current_note` | 读取当前打开笔记的完整内容，在末尾追加 content（保留原文不变） | 仅追加到末尾，不修改已有内容的任何字符 |
| `update_note` | 读取目标笔记原文，在预览阶段生成 LCS diff（原文 vs 新内容），用户接受后整体替换为目标内容 | 预览时必须展示完整 diff——红色删、绿色增——让用户清楚看到哪些内容会被修改 |

### 6.2 Vault 隔离

Vault 隔离不仅是一个原则，更是通过进程边界实现的物理隔离：

| 能力 | 为什么能做到 |
|---|---|
| 插件通过 Obsidian Vault API 读写单个文件 | 插件运行在 Obsidian 渲染进程中，有 `app.vault` 实例 |
| 用户确认后才写入 | 写入代码只在 `acceptWritePreview()` 的回调中调用，这个回调只有用户点击接受按钮时才触发 |
| 只传检索片段给模型 | 检索结果已经由 KeywordIndex 和 VectorIndex 过滤——模型收到的 context 只包含命中的 path、title、snippet，不是完整的 Vault 内容 |

| 限制 | 为什么做不到 |
|---|---|
| 后端直接访问 Vault | 后端进程没有加载 Obsidian API，不知道 Vault 路径，没有设计上的文件系统访问权限 |
| 自动写入、批量改写、删除笔记 | 所有写入操作都经过 VaultWriter，而 VaultWriter 只在用户确认后才被调用。没有定时写入、没有批量改写逻辑、没有删除笔记的工具 |
| 全量 Vault 发送给模型 | `search_notes` 返回的是片段列表（每个片段最多 1200 字符 × topK 个），不是 Vault 全量内容的拷贝 |

### 6.3 API Key 保护

本地 AI 应用中，API Key 是最容易泄露的敏感信息。KnoMate 通过四层防护来保护密钥：

- **输入层**：所有 API key 字段在设置页使用 `password` 类型的 `<input>` 框——Obsidian 不会在 UI 中明文回显已保存的密码。
- **存储层**：API key 保存在 Obsidian 的 plugin data 中（`data.json`），与其他设置项一起存储。Obsidian 不会将 data.json 同步到 Obsidian Sync 之外的任何位置，且该文件在 `.gitignore` 中。
- **日志层**：在任何需要输出设置到日志的场景（调试、错误报告），先调用 `redactSettingsForLog()` 生成脱敏副本。该函数将所有非空的 API key 值替换为 `"[redacted]"`，空值保持空格以区分"未配置"和"已配置"。
- **传输层**：API key 仅在发送 HTTP 请求时出现在 `Authorization: Bearer {key}` header 中。它不进入 WebSocket 消息（插件和后端之间的所有通信）、不进入 LLM 的 messages 上下文、不进入错误信息的 details 字段、不写入测试快照。

### 6.4 联网搜索控制

联网搜索是 KnoMate 唯一的"出站"功能——它能将用户的查询发送到 Tavily 搜索引擎。因为这是数据外发的唯一途径，所以它使用了最严格的控制模式：

```mermaid
flowchart TD
    A[Agent 调用 web_search] --> B{Tavily API key 是否配置}
    B -->|否| D[返回 WEB_SEARCH_DISABLED]
    B -->|是| C[POST Tavily Search API]
    C --> E[返回 title/url/snippet]
```

- 默认情况下 `webSearch.enabled` 为 `false`。此时 `web_search` 工具仍然存在于工具列表中（Agent 可以尝试调用），但调用后的唯一响应是 `{ ok: false, error: { code: "WEB_SEARCH_DISABLED" } }`——没有 HTTP 请求发出。
- 用户需要两个步骤才能启用联网搜索：在设置页将开关打开，并填写有效的 Tavily API key。两者缺一不可。
- 启用后，Agent 会在认为需要时调用 `web_search`。搜索结果中的每个条目包含 title、url 和 snippet。这些 URL 必须保留在最终回答中——系统提示词明确要求"联网搜索结果需标注 URL 来源"。
- Tavily API key 只出现在 `POST https://api.tavily.com/search` 的请求体中，不写入错误输出的 message 字段。

## 7. 功能与工具

### 7.1 五件 Agent 工具

Agent 可以调用的工具共有五件，涵盖了知识库 Agent 的核心需求——读取当前上下文、搜索相关笔记、按路径查找、网页搜索和写回沉淀：

| 工具 | 执行端 | 只读 | 需确认 | 能做什么 |
|---|---|---|---|---|
| `read_current_note` | 插件 | ✓ | — | 读取用户当前在 Obsidian 中打开的笔记。通常在 Agent 被问到"帮我完善当前这篇笔记"时作为上下文起点 |
| `search_notes` | 插件 | ✓ | — | 在 Vault 中搜索相关笔记片段。这是 Agent 最常用的工具——每次回答前通常都会调用来获取相关知识 |
| `get_note_by_path` | 插件 | ✓ | — | 按路径读取整篇笔记。通常在 search_notes 返回了结果后，Agent 想深入了解某篇笔记的完整内容时使用 |
| `web_search` | 后端 | ✓ | — | 联网搜索。仅在用户启用后可用。返回网页标题、URL 和摘要片段 |
| `propose_note_write` | 插件 | ✗ | ✓ | 生成写回建议。Agent 将整理好的内容打包为预览，推送给用户确认。这是唯一能写入 Vault 的途径 |

每件工具都有对应的 JSON Schema（定义在 `shared/src/schemas/toolSchemas.ts`）。Schema 不仅用于传给 LLM（告诉模型"这个工具接受什么参数"），也用于 ToolRegistry 在执行前的 Ajv 校验——双重用途避免 LLM 幻觉出的参数（如 `{ topK: 999 }`）渗透到工具执行层。

### 7.2 Provider 支持矩阵

KnoMate 对 LLM 和 Embedding 的选择是完全独立的——用户可以用本地 Ollama 的 `llama3.1` 做聊天推理，同时用 OpenAI 的 `text-embedding-3-small` 做向量生成。下表总结了两种 Provider 的能力：

| 能力 | Ollama | OpenAI 兼容 |
|---|---|---|
| 聊天 | `POST /api/chat` | `POST /v1/chat/completions` |
| 流式输出 | ✓（SSE） | ✓（SSE + NDJSON） |
| 工具调用 | ✓（与 OpenAI 格式兼容） | ✓ |
| 工具调用增量合并 | ✓ | ✓ |
| Embedding | `POST /api/embeddings` | `POST /embeddings` |
| 独立 Embedding 地址 | ✓（`embeddingBaseUrl`） | ✓（`embeddingBaseUrl`） |
| 独立 Embedding API Key | — | ✓（`embeddingApiKey`，留空退回到聊天 key） |

### 7.3 设置项

插件设置按功能分组，所有敏感字段使用密码输入框：

| 分组 | 字段 | 说明 |
|---|---|---|
| backend | host, port, entryPath | 后端地址和端口。entryPath 可覆盖默认入口路径，用于开发时指定自定义构建产物 |
| llmProvider | ollama / openai | 聊天模型 Provider 二选一 |
| embeddingProvider | ollama / openai | 向量模型 Provider 独立二选一 |
| ollama | baseUrl, model, embeddingBaseUrl, embeddingModel, embeddingDimensions | Ollama 连接地址和模型名。embedding 相关字段可独立配置 |
| openAICompatible | baseUrl, apiKey, model, embeddingBaseUrl, embeddingApiKey, embeddingModel, embeddingDimensions | OpenAI 兼容连接配置。embedding 可用独立的 URL 和 API key，不填则回退到聊天配置 |
| webSearch | enabled, provider, apiKey | 联网搜索开关和 Tavily 配置。默认关闭 |
| indexing | enabled, topK, chunkSize, contextTurns | 索引参数：搜索返回条数（默认 8）、片段截断长度（默认 1200）、多轮对话轮数（默认 10） |
| writeBack | defaultDirectory | 新建笔记的默认目录（默认 `KnoMate/`） |

## 8. 核心数据流

### 8.1 端到端用户消息处理

下面这张完整的端到端时序图从前端到后端再到 Vault，追踪了用户消息处理全过程中的每一步数据变化：

```mermaid
sequenceDiagram
    autonumber
    participant UI as KnoMateView
    participant Client as KnoMateClient
    participant State as ChatState
    participant WS as WebSocketServer
    participant Loop as AgentLoop
    participant Runner as AgentRunner
    participant Provider as LLM
    participant Registry as ToolRegistry
    participant Plugin as PluginToolExecutor
    participant Vault as Obsidian Vault

    Note over UI,Vault: === 发送阶段 ===
    UI->>Client: sendUserMessage(content)
    Client->>State: 截取历史 contextTurns×2 条消息
    Client->>State: 乐观更新 — 写入用户消息
    Client->>WS: { event: "user_message", content, messages: history }

    Note over UI,Vault: === Agent 推理阶段 ===
    WS->>Loop: runUserMessage(content, taskId, history)
    Loop->>Loop: 注入 SYSTEM_PROMPT（若需要）
    Loop-->>WS: task_status: calling_model
    WS-->>Client: task_status
    Client->>State: 更新状态

    Loop->>Runner: run(messages, tools, onDelta, onToolCall)
    Runner->>Provider: chat

    Note over UI,Vault: === 工具调用阶段（可选，≤8 轮） ===
    Provider-->>Runner: tool_calls
    Runner-->>WS: task_status: searching_notes
    Runner->>Registry: execute

    Registry->>WS: tool_call
    WS->>Client: tool_call
    Client->>Plugin: execute
    Plugin->>Plugin: KeywordIndex + VectorIndex 并行搜索
    Plugin-->>Client: tool_result
    Client->>WS: tool_result
    WS->>Registry: resolve

    Runner->>Runner: 写入工具调用历史
    Runner->>Provider: 带结果继续

    Note over UI,Vault: === 响应阶段 ===
    Provider-->>Runner: delta chunk
    Runner-->>Loop: onDelta
    Loop-->>WS: delta
    WS-->>Client: delta
    Client->>State: 流式更新 streamingContent

    Provider-->>Runner: final content
    Runner-->>Loop: result
    Loop-->>WS: message
    WS-->>Client: message
    Client->>State: 替换为最终 content

    Note over UI,Vault: === 写回阶段（可选） ===
    alt 含写回建议
        Loop-->>WS: write_preview
        WS-->>Client: write_preview
        Client->>Client: pendingWritePreview
        UI->>UI: 展示预览 + LCS diff
        UI->>Client: acceptWritePreview
        Client->>Plugin: VaultWriter.write
        Plugin->>Vault: create/modify 文件
        Client->>WS: write_decision accepted=true
    end
```

沿着时序图走一遍，可以看到每个阶段数据在哪个组件中被修改、以什么形式传递：

**发送阶段**（步骤 1-5）：用户在 View 的 `<textarea>` 中键入内容并回车。View 调用 `client.sendUserMessage(content)`。Client 内部先取 `state.chat.messages.slice(-contextTurns*2)` 截取历史——只取 user 和 assistant 角色的消息——作为多轮对话上下文。然后乐观更新 ChatState：`{ role: "user", content }` 被 push 到 messages 数组末尾，View 重绘显示刚发送的消息。最后通过 WebSocket 发送 `{ event: "user_message", content, messages: history }`。如果 WebSocket 不可用（`socket` 为 undefined），`sendPluginEvent` 抛出 `WEBSOCKET_DISCONNECTED` 并被 catch 捕获——乐观更新的消息保留在 UI 中，但附加一条 error 提示"连接已断开"。

**推理阶段**（步骤 6-12）：后端 `messageHandlers.handleUserMessage` 接收事件，提取 content、taskId（如果没有则用 `randomUUID()` 生成）和 history（过滤掉非 user/assistant 角色的消息）。创建 AgentLoop 实例并调用 `loop.runUserMessage(content, taskId, history)`。AgentLoop 内部检查 history 首条是否为 system → 注入 `SYSTEM_PROMPT` → 推送 `task_status: calling_model` → 调用 `runner.run({ messages, tools, onDelta, onToolCall })` → `runner` 内部调用 `provider.chat()`。

**工具调用阶段**（步骤 13-25，可选，最多 8 轮）：当 Provider 返回 `{ type: "tool_calls", toolCalls: [...] }` 时，AgentRunner 首先通过 `onToolCall` 通知 UI（推送 `task_status: searching_notes` 或 `web_searching`），然后遍历 toolCalls 并发调用 `registry.execute()`。对于 `scope: "plugin"` 的工具，执行路径是 WebSocket 往返——`tool_call` → `plugin execute` → `tool_result` → resolve。对于 `scope: "backend"` 的 `web_search`，是本地调用 `WebSearchProvider.search()`。每个结果都通过 `{ role: "tool", tool_call_id, content: JSON.stringify(result) }` 写入历史。一轮结束后带上新历史继续调用 Provider。

**响应阶段**（步骤 26-32）：Provider 的流式响应通过 `onDelta` 逐 chunk 推送到 UI——UI 将这些片段累积到 `chat.streamingContent` 中，每次收到新 delta 就重绘（以 MarkdownRenderer 渲染累积内容）。流结束后 `message` 事件携带完整 content——UI 将 `streamingContent` 置空，将 assistant 消息 push 到 `chat.messages`，持久化到 plugin data。

**写回阶段**（步骤 33-40，可选）：AgentLoop 在 `toolResults` 中检测到 `isWritePreviewResult` 匹配的结果 → 发送 `write_preview` 事件 → KnoMateClient.receive() 将 preview 存入 `state.pendingWritePreview` → View 渲染预览卡片。用户点击接受按钮 → `client.acceptWritePreview()` → 先调用 `handleWriteDecision`（插件侧 VaultWriter 执行实际写入）→ 成功后调用 `sendWriteDecision`（通知后端 accept）。用户点击拒绝 → `client.rejectWritePreview()` → 清空 pendingWritePreview → 通知后端 reject。

### 8.2 数据持久化

不同阶段的数据有不同的持久化策略——这与数据的生命周期和恢复价值有关：

| 阶段 | 数据变更 | 持久化目标 | 时机 |
|---|---|---|---|
| 发送 | user 消息 → ChatState.messages | Obsidian plugin data (`knomate-sessions`) | 每次 ChatState 变更时自动保存 |
| 流式推理 | delta → ChatState.streamingContent | 仅内存，不持久化 | — |
| 推理完成 | streamingContent → ChatState.messages（assistant） | Obsidian plugin data | 收到 `message` 事件后保存 |
| 工具调用 | 工具结果仅影响 LLM 上下文 | 不持久化（中间状态） | — |
| 写回确认 | pendingWritePreview → accept/reject | accept → Vault 文件系统；reject → 丢弃 | 用户确认/拒绝时 |
| 索引快照 | IndexSnapshot | Obsidian plugin data (`knomate-index-snapshot`) | 重建完成 / 插件卸载 / 设置保存 |

`streamingContent` 不持久化是一个刻意的设计选择。如果 Obsidian 在流式输出过程中崩溃或被强制关闭，重启后 ChatState 从 plugin data 恢复——恢复的是上次持久化的状态，即 `messages` 数组（包含已完成的 user 和 assistant 消息）。不完整的流式内容不会被恢复，因为这会导致用户看到"半句话"的消息挂在聊天区，体验比"那条回复丢了，请重试"更差。

## 9. 项目结构

KnoMate 的代码仓库按 npm workspaces 组织为三个包——`plugin`（Obsidian 插件）、`backend`（Node.js Agent 后端）和 `shared`（跨包共享协议）。外加根目录的测试、文档和配置文件。下面是完整的目录树及每个文件的职责：

```
obsidian-knomate/
├── plugin/                          # Obsidian 插件 workspace（esbuild 构建）
│   └── src/
│       ├── main.ts                  # 插件入口：注册 ItemView、SettingTab、Command、Vault 事件监听
│       ├── KnoMateRuntime.ts        # 运行时工厂：组装 IndexOrchestrator、PluginToolExecutor、
│       │                             #   KnoMateClient、VaultWriter、BackendProcessManager、SessionManager
│       ├── views/KnoMateView.ts     # ItemView 侧边栏：多会话标签页切换、MarkdownRenderer 渲染消息、
│       │                             #   流式输出、写回预览确认 UI、copy 按钮
│       ├── settings/
│       │   ├── KnoMateSettings.ts   # 设置模型类型 + createDefaultKnoMateSettings() + mergeKnoMateSettings()
│       │   │                         #   + redactSettingsForLog()（密钥脱敏）
│       │   └── KnoMateSettingTab.ts # 插件设置页：Provider 下拉、API key 密码输入、索引参数滑块
│       ├── ws/KnoMateClient.ts      # WebSocket 客户端控制器：connect/sendUserMessage/sendToolResult、
│       │                             #   acceptWritePreview/rejectWritePreview/receive（事件分发）
│       ├── chat/
│       │   ├── chatState.ts         # ChatState 类型 + reduceChatEvent 纯状态 reducer
│       │   ├── sessionManager.ts    # 多会话 CRUD：list/create/switchTo/remove/setTitle + 持久化
│       │   └── messageHistoryStore.ts # 消息存储接口 + PersistentMessageHistoryStore（plugin data）
│       │                               #   + MemoryMessageHistoryStore（测试用，非 mock）
│       ├── indexing/
│       │   ├── MarkdownParser.ts    # Markdown → frontmatter 解析 + 标题收集 + 按标题切 chunk
│       │   ├── KeywordIndex.ts      # 倒排索引：tokenize（CJK bigram + 停用词过滤 + IDF 加权检索 + snippet 提取）
│       │   ├── VectorIndex.ts       # 向量索引：cosine 相似度全量扫描
│       │   ├── EmbeddingProvider.ts # Embedding 接口：{ name, dimensions, embedTexts }
│       │   ├── OllamaEmbeddingProvider.ts  # POST /api/embeddings → number[][]
│       │   ├── OpenAIEmbeddingProvider.ts  # POST /embeddings → number[][]（Bearer auth）
│       │   ├── searchIndex.ts       # searchCombinedIndex：并行检索 + 按 path#heading 去重合并
│       │   └── IndexOrchestrator.ts # 索引编排：指纹计算（djb2 hash）+ 快照比对 + 全量重建 + Vault 事件防抖
│       ├── tools/pluginTools.ts     # 插件工具执行层：read_current_note / search_notes / get_note_by_path
│       │                             #   / propose_note_write
│       ├── writeback/
│       │   ├── VaultWriter.ts       # Vault 写入：create_note（防覆盖）/ append / update
│       │   └── writePreview.ts      # 写回预览生成 + LCS diff 计算
│       └── backend/
│           └── BackendProcessManager.ts # 子进程管理：spawn / HTTP health 轮询 / SIGTERM→SIGKILL 停止
│
├── backend/                         # Node.js Agent 后端 workspace（tsup 自包含 bundle）
│   └── src/
│       ├── index.ts                 # 启动入口：创建 WebSocket + HTTP /health 服务
│       ├── server/
│       │   ├── websocketServer.ts   # ws.Server + http.createServer + CORS headers + /health 端点
│       │   └── messageHandlers.ts   # 事件路由：parseAndValidate → handleHeartbeat/handleUserMessage/
│       │                             #   handleToolResult/handleWriteDecision/handleCancelTask
│       ├── agent/
│       │   ├── AgentLoop.ts         # 任务编排：系统提示词注入 + 事件转换 + 写回预览检测
│       │   └── AgentRunner.ts       # 工具循环：callProvider → tool_calls → execute → 写入历史 → 继续
│       ├── providers/
│       │   ├── Provider.ts          # AgentProvider 接口 + ChatMessage 类型（system/user/assistant/tool）
│       │   ├── OllamaProvider.ts    # POST /api/chat stream → SSE 解析 → { type, content, toolCalls }
│       │   ├── OpenAICompatibleProvider.ts # POST /v1/chat/completions stream → SSE/NDJSON 双格式解析
│       │   └── providerFactory.ts   # 按 KNOMATE_PROVIDER 环境变量创建对应 Provider 实例
│       └── tools/
│           ├── ToolRegistry.ts      # 工具注册 + Ajv Schema 校验 + scope 分发（plugin/backend）
│           ├── pluginToolBridge.ts  # 插件工具桥接：Map<callId, {resolve,reject,timer}> + 30s 超时
│           └── webSearchProvider.ts # TavilyWebSearchProvider + DisabledWebSearchProvider
│
├── shared/                          # 跨包共享协议 workspace（tsc 编译）
│   └── src/
│       ├── index.ts                 # 统一导出入口
│       ├── constants.ts             # 默认值：端口 48765 · 超时 120s/30s · 维度 768/1536 · topK 8
│       ├── utils.ts                 # isRecord / joinUrl / normalizeArguments / extractErrorMessage
│       ├── protocol/
│       │   ├── events.ts            # BackendEvent / PluginEvent 联合类型 + validateEventEnvelope()
│       │   ├── errors.ts            # 20 种 KnoMateErrorCode + createKnoMateError()
│       │   ├── tools.ts             # ToolDefinition / ToolCallEnvelope / ToolResultEnvelope /
│       │   │                         #   WritePreviewPayload / SourceReference 等类型
│       │   └── tasks.ts             # TaskStatus 联合类型（10 种状态）
│       └── schemas/
│           └── toolSchemas.ts       # 5 件工具 JSON Schema + getBuiltInToolDefinitions()
│                                     #   + toProviderTools()（转为 OpenAI function 格式）
│
├── docs/                            # 项目文档
│   ├── PRD.md                       # 产品需求：定位、功能范围、成功标准、风险边界
│   ├── TECH.md                      # 技术设计：架构图、模块职责、Agent Runtime、WebSocket、索引、安全
│   ├── TODO.md                      # 当前不足与后续方向
│   ├── API.md                       # WebSocket 协议：12 种事件 + 5 件工具请求/响应 + 20 种错误码
│   └── FLOW.md                      # 业务流程：9 条核心流程的 mermaid 图 + 数据流描述
│
├── test/                            # 测试
│   └── acceptance/                  # 人工验收：步骤说明、结果模板、vault fixture（真实 Markdown 测试数据）
│
├── CLAUDE.md                        # AI 助手项目上下文指令
├── README.md                        # 项目说明：架构、算法、快速开始、方向
├── PROJECT_REPORT.md                # 本报告：完整技术报告
├── package.json                     # npm workspaces 根配置
├── tsconfig.base.json               # 共享 TypeScript strict 配置
└── vitest.config.ts                 # Vitest 测试配置
```

## 10. 质量与测试

### 10.1 测试策略与理念

KnoMate 的测试策略有一条明确的底线——不使用 mock。项目中的 92 个测试用例全部使用真实数据、可控 fixture 或接口注入点。这条规则的理由是：mock 测试验证的是"你对代码行为的假设"而非"代码的真实行为"。对于跨进程通信（WebSocket）、模型调用（Provider 流式解析）、索引检索等核心路径，mock 无法发现真实的集成问题。

具体的测试方式因场景而异。WebSocket 层使用 `TestSocket`（一个实现了 `KnoMateSocketLike` 接口的内存 socket，发送和接收在同一个进程内完成），验证事件路由、状态更新和错误处理。索引层使用真实的 Markdown 文件和 Obsidian Vault fixture（`test/acceptance/vault-fixture/` 中的 `.md` 文件），验证解析和检索的完整性。Provider 层通过注入 `fetch` 函数来控制 HTTP 响应——这不是 mock，而是依赖注入（如果 Provider 的 `fetch` 参数未注入，默认使用全局 `fetch` 发起真实 HTTP 请求）。Agent 层使用实现了 `AgentRunner` 接口的假 Runner 来验证 AgentLoop 的编排逻辑。

| workspace | 测试文件 | 测试用例 | 重点覆盖 |
|---|---|---|---|
| shared | 2 | 8 | 事件校验、JSON Schema 校验（Ajv 生成的校验器）、工具类型序列化 |
| backend | 5 | 18 | AgentLoop 系统提示词注入（4 个场景）、AgentRunner 工具循环、ToolRegistry 执行路径、WebSocket 消息解析和路由 |
| plugin | 15 | 48 | KnoMateClient 连接/事件/工具回调、ChatState 纯 reducer、BackendProcessManager 生命周期、MarkdownParser 解析、KeywordIndex 检索、LCS diff |
| 根目录 | 4 | 18 | 跨包集成测试：端到端 WebSocket 消息流、工具调用往返 |
| **合计** | **26** | **92** | 全部通过，零失败 |

### 10.2 类型安全

全项目启用 TypeScript strict 模式（`tsconfig.base.json` 中 `strict: true`），`tsc --noEmit` 零错误。跨包协议类型（BackendEvent、PluginEvent、ToolDefinition、KnoMateError 等）在 `shared` 包中单一定义——插件和后端不是各自复制一份类型再手动保持同步，而是通过 npm workspaces 的 TypeScript path mapping 引用同一份源文件。这意味着如果某人在 `shared` 中修改了 `BackendEvent` 的联合类型（比如新增了一个事件），插件和后端的所有消费代码都会在 `tsc --noEmit` 时得到编译反馈——未处理的 case、遗漏的字段、类型不匹配都会被捕获。

### 10.3 构建流程

三个 workspace 的构建流程和产物各不相同，但目标一致——能在 Obsidian 插件目录中独立运行：

```
npm run build
  → shared:    tsc 编译为 JS + .d.ts 类型声明文件
  → backend:   tsup 打包为自包含 ESM bundle → backend/dist/index.js (~281 KB)
               包含 ws、ajv 和所有项目内部依赖，运行时只需 Node.js，不需要 node_modules
  → plugin:    esbuild 打包 → plugin/main.js + plugin/styles.css
               + 复制 backend/dist/ 到 plugin/backend/
               + 复制 ws 包到 plugin/node_modules/ws/
```

后端打包为单文件是分发需求驱动的。Obsidian 插件加载时，`plugin/` 目录下的所有内容被复制到 vault 的 `.obsidian/plugins/knomate/`。如果后端保留了 `node_modules` 依赖树，分发大小会从几百 KB 膨胀到几十 MB。tsup 的 bundle 模式将所有依赖内联到单个 JS 文件中，最终产物只有 ~281 KB（含 ws 和 ajv），可以直接随插件目录分发。`child_process.spawn('node', ['backend/index.js'])` 拉起后即可运行。

## 11. 不足与方向

### 当前已完成的

KnoMate 当前已完成从索引到对话到写回的完整闭环。用户可以安装插件、配置模型、重建索引、在侧边栏中发起知识任务、看到 Agent 搜索笔记和生成回答的完整过程、预览并确认或拒绝写回建议。多轮对话支持可配置的上下文轮数，多个会话可以独立进行。索引快照持久化使得两次重启之间不需要每次都重建索引。二十种结构化错误码覆盖了从协议层到模型层到 Vault 层的异常场景。

### 已知不足

以下是在当前版本中已知的、在后续迭代中值得改进的方面。

**索引层面**有三个明显的改进空间。第一是增量重建——当前任一笔记修改都会触发全量重新解析和向量化，对于有数千篇笔记的 Vault 来说这是一种浪费。第二是 ANN 近似检索——当前向量检索是全量余弦扫描，时间与 chunk 数量成线性关系。大规模 Vault（如数万篇笔记对应数十万个 chunk）会出现明显的检索延迟。第三是向量构建的并发控制——当前对每个 chunk 的 embedding 调用是 `Promise.all` 全线并发，没有限制同时发出的请求数。如果 Vault 有 5000 个 chunk，等于同时对 Embedding API 发出 5000 个请求——本地 Ollama 可能会被压垮，云端 API 可能会触发速率限制。

**运行可靠性**方面。后端进程的日志目前只输出到 stdout/stderr——如果 Obsidian 关闭了开发者控制台，这些日志就消失了，排查问题时缺乏可追溯的记录。进程崩溃后没有自动重启机制——插件能检测到 WebSocket 断开，但不会主动重新拉后端。WebSocket 的重连逻辑也比较简单，没有指数退避或 jitter 处理。

**Agent 能力**方面。当前的工具调用是"调用→等结果→继续→调用"的单步循环——Agent 不会事先规划"我需要先搜 A、再根据 A 的结果搜 B、最后整合写报告"这样的多步策略。它只是对每一轮推理做出反应。此外，来源引用没有质量评分——搜索结果的相关性完全依赖 IDF 权重和 cosine 相似度这两个数值分数，没有 LLM 对搜索结果做二次评估（"这几条结果中，哪条真正回答了用户的问题？"）。输出格式也只限于 Markdown 文本——Agent 不能生成带有明确章节结构的报告模板。

**验收体系**方面，端到端测试必须在真实的 Obsidian 桌面环境中人工执行——安装插件、配置模型、执行用例、记录结果。目前没有模拟 Obsidian 环境的自动化端到端测试方案。

### 后续方向

```mermaid
mindmap
  root((后续路线))
    索引增强
      增量单文件更新 — 仅重建变更的文件，而非整个 Vault
      ANN 近似检索 — 用 HNSW 或 IVF 等近似索引替换全量余弦扫描
      向量构建并发控制 — 限制同时发出的 embedding 请求数
    运行可靠性
      日志持久化到文件 — 写入 Vault 外的本地文件
      崩溃自动重启 + 多进程保护 — 检测到子进程退出后自动重新拉起
      WebSocket 重连策略优化 — 指数退避 + jitter
    Agent 能力
      多工具规划与编排 — Agent 在调用工具前先生成规划，再按规划执行
      来源可信度评分 — LLM 对检索结果做二次评估，标记相关度和可信度
      结构化研究报告生成 — 支持带有章节、摘要、引用列表的报告模板
      用户偏好学习 — 根据用户的接受/拒绝行为调整 Agent 的回答风格
    验收体系
      Obsidian 环境端到端自动化 — 探索 Playwright 或 Obsidian 测试 API
      安全回归清单 — 每次发布前自动检查 API key 泄露、未授权写回等
      CI/CD 集成 — GitHub Actions 自动运行 typecheck + test + build
```

### 不做的

有些方向是明确排除的——不是因为技术不可行，而是因为它们违背了项目的核心设计原则，或者超出了 MVP 的定位范围：

- **后端直接读写 Vault**：这是架构底线。让后端访问 Vault 文件系统会完全绕过确认机制，使得"Agent 建议、用户决策"的安全模型失去代码层面的保障。永远不做。
- **未经确认的自动写回**：同上。即使 Agent 100% 确定"这段内容应该写入"，也必须生成预览等待用户确认。永远不做。
- **删除笔记、批量迁移、后台定时改写**：KnoMate 不是 Vault 管理工具——它的核心功能是检索和生成，不是 Vault 操作。
- **多用户、云同步、移动端适配**：Obsidian 桌面版是 MVP 的唯一目标平台。这些需求属于产品拓展的方向，不是当前项目的范围。
- **旧版本兼容层**：Node.js 和 Obsidian 都在快速迭代。KnoMate 以当前 LTS 版本的 Node.js 和当前稳定版 Obsidian API 为基准，不做向下兼容。
