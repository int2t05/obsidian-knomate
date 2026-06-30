/**
 * 文件功能：在用户确认后执行 Vault 写回。
 * 边界说明：所有真实写入都必须经过这里，且拒绝时不得修改 Vault。
 */

import { createKnoMateError, type KnoMateError } from "@knomate/shared";
import type { WriteProposal } from "./writePreview";

export type VaultWriteAdapter = {
  create(path: string, content: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  modify(path: string, content: string): Promise<void>;
};

export type WriteDecision = {
  accepted: boolean;
  proposal: WriteProposal;
};

export type VaultWriteResult =
  | { ok: true; path: string }
  | { ok: false; error: KnoMateError };

export type VaultWriter = {
  write(decision: WriteDecision): Promise<VaultWriteResult>;
};

/**
 * 创建 Vault 写入器。
 * @param vault Obsidian Vault API 适配器
 * @returns 可执行确认后写回的对象
 */
export function createVaultWriter(vault: VaultWriteAdapter): VaultWriter {
  return {
    async write(decision) {
      if (!decision.accepted) {
        return { ok: false, error: createKnoMateError("WRITE_REJECTED", "用户拒绝写回") };
      }

      try {
        if (decision.proposal.action === "create_note") {
          if (typeof vault.exists !== "function") {
            return {
              ok: false,
              error: createKnoMateError("WRITE_FAILED", "Vault adapter must check whether a target note already exists")
            };
          }
          if (await vault.exists(decision.proposal.targetPath)) {
            return {
              ok: false,
              error: createKnoMateError("WRITE_FAILED", `Target note already exists: ${decision.proposal.targetPath}`)
            };
          }
          await vault.create(decision.proposal.targetPath, decision.proposal.content);
        } else if (decision.proposal.action === "append_to_current_note") {
          const previous = await vault.read(decision.proposal.targetPath);
          await vault.modify(decision.proposal.targetPath, `${previous}\n${decision.proposal.content}`);
        } else {
          await vault.modify(decision.proposal.targetPath, decision.proposal.content);
        }
        return { ok: true, path: decision.proposal.targetPath };
      } catch (error) {
        return { ok: false, error: createKnoMateError("VAULT_WRITE_FAILED", "写回 Vault 失败", String(error)) };
      }
    }
  };
}
