/**
 * 文件功能：生成写回确认前展示给用户的预览模型。
 * 边界说明：这里只生成摘要和 diff，不直接修改 Vault。
 */

import type { SourceReference, WriteAction, WritePreviewPayload } from "@knomate/shared";
import { createLineDiff, type DiffLine } from "./diffPreview";

export type WriteProposal = {
  action: WriteAction;
  targetPath: string;
  content: string;
  previousContent?: string;
  sources?: SourceReference[];
};

export type WritePreview = WritePreviewPayload & {
  action: WriteAction;
  diff: DiffLine[];
};

/**
 * 生成功能性的写回预览。
 * @param proposal Agent 生成的写回建议
 * @returns 用户确认前可检查的预览数据
 */
export function createWritePreview(proposal: WriteProposal): WritePreview {
  const diff = proposal.action === "update_note" ? createLineDiff(proposal.previousContent ?? "", proposal.content) : [];
  return {
    proposalId: createProposalId(proposal),
    action: proposal.action,
    operation: proposal.action,
    targetPath: proposal.targetPath,
    content: proposal.content,
    summary: createSummary(proposal.content),
    sources: proposal.sources ?? [],
    diff
  };
}

function createSummary(content: string): string {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" ");
}

function createProposalId(proposal: WriteProposal): string {
  const seed = `${proposal.action}:${proposal.targetPath}:${proposal.content}`;
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return `proposal_${hash.toString(16)}`;
}
