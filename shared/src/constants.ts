/**
 * 文件功能：KnoMate 跨包共享常量。
 * 边界说明：所有默认值在这里单一定义，插件和后端统一引用，避免硬编码分散。
 */

/** 后端 WebSocket 默认端口 */
export const DEFAULT_BACKEND_PORT = 48765;

/** 后端默认绑定地址 */
export const DEFAULT_BACKEND_HOST = "127.0.0.1";

/** Ollama 默认地址 */
export const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";

/** 模型请求默认超时（毫秒） */
export const DEFAULT_MODEL_TIMEOUT_MS = 120_000;

/** 插件工具调用默认超时（毫秒） */
export const DEFAULT_TOOL_TIMEOUT_MS = 30_000;

/** Agent 工具循环最大次数 */
export const DEFAULT_MAX_TOOL_LOOPS = 8;

/** Ollama embedding 默认向量维度（nomic-embed-text） */
export const DEFAULT_EMBEDDING_DIMENSIONS = 768;

/** 搜索默认返回条数 */
export const DEFAULT_TOP_K = 8;

/** 索引片段默认最大字符数 */
export const DEFAULT_CHUNK_SIZE = 1200;

/** 后端构建产物相对于仓库根的入口路径 */
export const DEFAULT_BACKEND_ENTRY = "backend/dist/index.js";

/** 后端日志默认路径 */
export const DEFAULT_BACKEND_LOG_PATH = "logs/knomate-backend.log";

/** 写回默认目录 */
export const DEFAULT_WRITE_BACK_DIRECTORY = "KnoMate/Inbox";
