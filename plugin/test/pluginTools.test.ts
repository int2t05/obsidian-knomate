import { describe, expect, test } from "vitest";
import { createPluginToolExecutor } from "../src/tools/pluginTools";

const noteMap = new Map([
  ["Cave.md", "# 洞穴\n\n柏拉图影子知识"],
  ["Research.md", "# 研究\n\nObsidian 插件"]
]);

describe("pluginTools", () => {
  test("reads current note through the plugin adapter", async () => {
    const executor = createPluginToolExecutor({
      getCurrentNotePath: async () => "Cave.md",
      readNoteByPath: async (path) => noteMap.get(path) ?? "",
      searchNotes: async () => []
    });

    const result = await executor.execute({ taskId: "t", callId: "c", tool: "read_current_note", arguments: {} });

    expect(result.ok).toBe(true);
    expect(result.result).toMatchObject({ path: "Cave.md" });
  });

  test("rejects invalid arguments before adapter calls", async () => {
    let readCount = 0;
    const executor = createPluginToolExecutor({
      getCurrentNotePath: async () => undefined,
      readNoteByPath: async () => {
        readCount += 1;
        return "";
      },
      searchNotes: async () => []
    });

    const result = await executor.execute({ taskId: "t", callId: "c", tool: "get_note_by_path", arguments: {} });

    expect(result.ok).toBe(false);
    expect(readCount).toBe(0);
  });

  test("proposes writes without modifying notes", async () => {
    const executor = createPluginToolExecutor({
      getCurrentNotePath: async () => "Cave.md",
      readNoteByPath: async (path) => noteMap.get(path) ?? "",
      searchNotes: async () => []
    });

    const result = await executor.execute({
      taskId: "t",
      callId: "c",
      tool: "propose_note_write",
      arguments: { action: "create_note", targetPath: "New.md", content: "# New" }
    });

    expect(result.ok).toBe(true);
    expect(noteMap.has("New.md")).toBe(false);
  });
});
