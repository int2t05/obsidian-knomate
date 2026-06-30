import { describe, expect, test } from "vitest";
import { createVaultWriter } from "../src/writeback/vaultWriter";

class InMemoryVault {
  readonly files = new Map<string, string>();

  async create(path: string, content: string): Promise<void> {
    this.files.set(path, content);
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path);
  }

  async read(path: string): Promise<string> {
    const content = this.files.get(path);
    if (content === undefined) {
      throw new Error(`missing ${path}`);
    }
    return content;
  }

  async modify(path: string, content: string): Promise<void> {
    this.files.set(path, content);
  }
}

describe("vaultWriter", () => {
  test("does not write when the user rejects a proposal", async () => {
    const vault = new InMemoryVault();
    const writer = createVaultWriter(vault);

    const result = await writer.write({
      accepted: false,
      proposal: { action: "create_note", targetPath: "A.md", content: "A" }
    });

    expect(result.ok).toBe(false);
    expect(vault.files.size).toBe(0);
  });

  test("creates, appends and updates notes after confirmation", async () => {
    const vault = new InMemoryVault();
    const writer = createVaultWriter(vault);

    await writer.write({ accepted: true, proposal: { action: "create_note", targetPath: "A.md", content: "A" } });
    await writer.write({ accepted: true, proposal: { action: "append_to_current_note", targetPath: "A.md", content: "B" } });
    await writer.write({ accepted: true, proposal: { action: "update_note", targetPath: "A.md", content: "C" } });

    expect(vault.files.get("A.md")).toBe("C");
  });

  test("does not overwrite an existing note when creating", async () => {
    const vault = new InMemoryVault();
    vault.files.set("A.md", "original");
    const writer = createVaultWriter(vault);

    const result = await writer.write({
      accepted: true,
      proposal: { action: "create_note", targetPath: "A.md", content: "replacement" }
    });

    expect(result.ok).toBe(false);
    expect(vault.files.get("A.md")).toBe("original");
  });

  test("fails create_note when the adapter cannot check file existence", async () => {
    const files = new Map<string, string>();
    const writer = createVaultWriter({
      async create(path, content) {
        files.set(path, content);
      },
      async read() {
        return "";
      },
      async modify() {
        return undefined;
      }
    } as never);

    const result = await writer.write({
      accepted: true,
      proposal: { action: "create_note", targetPath: "A.md", content: "A" }
    });

    expect(result.ok).toBe(false);
    expect(files.size).toBe(0);
  });
});
