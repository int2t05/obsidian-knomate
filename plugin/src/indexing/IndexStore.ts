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
 * 创建内存索引存储。
 * @returns 可保存索引快照的测试存储
 */
export function createMemoryIndexStore(): IndexStorage {
  // TODO: 用 Obsidian 插件 data API 实现 files/chunks/keyword/vector 快照持久化和损坏索引重建。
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
