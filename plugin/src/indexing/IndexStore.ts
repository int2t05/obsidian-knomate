/**
 * 文件功能：定义插件索引快照的读写端口。
 * 边界说明：真实实现应写入 Obsidian 插件 data 目录，不污染用户 Vault。
 */

export type IndexSnapshot = {
  files: unknown[];
  chunks: unknown[];
  keywordIndex: unknown;
  vectorIndex: unknown;
};

export type IndexStorage = {
  read(): Promise<IndexSnapshot | undefined>;
  write(snapshot: IndexSnapshot): Promise<void>;
};

/**
 * 创建进程内索引存储。
 * @returns 当前插件进程期可保存索引快照的存储端口
 */
export function createMemoryIndexStore(): IndexStorage {
  let snapshot: IndexSnapshot | undefined;
  return {
    async read() {
      return snapshot;
    },
    async write(nextSnapshot) {
      snapshot = nextSnapshot;
    }
  };
}
