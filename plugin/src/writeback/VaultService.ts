/**
 * 文件功能：封装 Vault 写回适配器和文件操作工具。
 * 边界说明：所有 Vault 修改必须通过本模块，确保权限检查和父目录自动创建。
 */

import { TFile, TFolder, type App } from "obsidian";
import { createVaultWriter, type VaultWriteAdapter } from "./vaultWriter";
import type { WriteProposal } from "./writePreview";

/**
 * Vault 文件服务，提供读写存在检查和写回前置处理。
 */
export type VaultService = ReturnType<typeof createVaultService>;

/**
 * 创建 Vault 文件服务。
 */
export function createVaultService(app: App) {
  const vaultWriter = createVaultWriter(createVaultWriteAdapter(app));
  return { vaultWriter };
}

function createVaultWriteAdapter(app: App): VaultWriteAdapter {
  return {
    async create(path, content) {
      await ensureParentFolders(app, path);
      await app.vault.create(path, content);
    },
    async exists(path) {
      return app.vault.getAbstractFileByPath(path) !== null;
    },
    async read(path) {
      return app.vault.read(getMarkdownFile(app, path));
    },
    async modify(path, content) {
      await app.vault.modify(getMarkdownFile(app, path), content);
    }
  };
}

function getMarkdownFile(app: App, path: string): TFile {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) {
    throw new Error(`不是 Markdown 文件: ${path}`);
  }
  return file;
}

async function ensureParentFolders(app: App, path: string): Promise<void> {
  const parts = path.split("/").filter(Boolean);
  parts.pop();
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    const existing = app.vault.getAbstractFileByPath(current);
    if (existing === null) {
      await app.vault.createFolder(current);
    } else if (!(existing instanceof TFolder)) {
      throw new Error(`写回目录路径已被文件占用: ${current}`);
    }
  }
}

/**
 * 将写回预览转换为写回提议。
 */
export function previewToProposal(preview: {
  operation: WriteProposal["action"];
  targetPath: string;
  content: string;
  sources?: WriteProposal["sources"];
}): WriteProposal {
  const proposal: WriteProposal = {
    action: preview.operation,
    targetPath: preview.targetPath,
    content: preview.content
  };
  if (preview.sources !== undefined) {
    proposal.sources = preview.sources;
  }
  return proposal;
}
