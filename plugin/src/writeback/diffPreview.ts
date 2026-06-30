/**
 * 文件功能：生成写回修改前后的 diff 数据。
 * 边界说明：这里只生成展示数据，不执行 Vault 修改。
 */

export type DiffLine = {
  type: "added" | "removed" | "unchanged";
  content: string;
};

/**
 * 生成行级 diff。
 * @param previousContent 原内容
 * @param nextContent 新内容
 * @returns 可展示的行级 diff
 */
export function createLineDiff(previousContent: string, nextContent: string): DiffLine[] {
  const previousLines = splitLines(previousContent);
  const nextLines = splitLines(nextContent);
  const table = buildLcsTable(previousLines, nextLines);
  return backtrackDiff(previousLines, nextLines, table);
}

function splitLines(content: string): string[] {
  return content.split(/\r?\n/);
}

function buildLcsTable(previousLines: string[], nextLines: string[]): number[][] {
  const table = Array.from({ length: previousLines.length + 1 }, () => Array<number>(nextLines.length + 1).fill(0));

  for (let previousIndex = previousLines.length - 1; previousIndex >= 0; previousIndex -= 1) {
    for (let nextIndex = nextLines.length - 1; nextIndex >= 0; nextIndex -= 1) {
      const value = lineAt(previousLines, previousIndex) === lineAt(nextLines, nextIndex)
        ? cell(table, previousIndex + 1, nextIndex + 1) + 1
        : Math.max(cell(table, previousIndex + 1, nextIndex), cell(table, previousIndex, nextIndex + 1));
      table[previousIndex]![nextIndex] = value;
    }
  }

  return table;
}

function backtrackDiff(previousLines: string[], nextLines: string[], table: number[][]): DiffLine[] {
  const diff: DiffLine[] = [];
  let previousIndex = 0;
  let nextIndex = 0;

  while (previousIndex < previousLines.length && nextIndex < nextLines.length) {
    const previous = lineAt(previousLines, previousIndex);
    const next = lineAt(nextLines, nextIndex);
    if (previous === next) {
      diff.push({ type: "unchanged", content: previous });
      previousIndex += 1;
      nextIndex += 1;
    } else if (cell(table, previousIndex + 1, nextIndex) >= cell(table, previousIndex, nextIndex + 1)) {
      diff.push({ type: "removed", content: previous });
      previousIndex += 1;
    } else {
      diff.push({ type: "added", content: next });
      nextIndex += 1;
    }
  }

  while (previousIndex < previousLines.length) {
    diff.push({ type: "removed", content: lineAt(previousLines, previousIndex) });
    previousIndex += 1;
  }

  while (nextIndex < nextLines.length) {
    diff.push({ type: "added", content: lineAt(nextLines, nextIndex) });
    nextIndex += 1;
  }

  return diff;
}

function lineAt(lines: string[], index: number): string {
  return lines[index] ?? "";
}

function cell(table: number[][], previousIndex: number, nextIndex: number): number {
  return table[previousIndex]?.[nextIndex] ?? 0;
}
