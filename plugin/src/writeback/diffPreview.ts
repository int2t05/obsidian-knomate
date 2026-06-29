/**
 * 文件功能：生成写回修改前后的 diff 数据。
 * 边界说明：这里仅生成展示数据，不执行 Vault 修改。
 */

export type DiffLine = {
  type: "added" | "removed" | "unchanged";
  content: string;
};

/**
 * 生成简单行级 diff。
 * @param previousContent 原内容
 * @param nextContent 新内容
 * @returns 可展示的行级 diff
 */
export function createLineDiff(previousContent: string, nextContent: string): DiffLine[] {
  if (previousContent === nextContent) {
    return previousContent.split(/\r?\n/).map((content) => ({ type: "unchanged", content }));
  }

  return [
    ...previousContent.split(/\r?\n/).filter(Boolean).map((content) => ({ type: "removed" as const, content })),
    ...nextContent.split(/\r?\n/).filter(Boolean).map((content) => ({ type: "added" as const, content }))
  ];
}
