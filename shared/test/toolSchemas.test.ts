import { describe, expect, test } from "vitest";
import { getBuiltInToolDefinitions, validateToolArguments } from "../src/index";

describe("shared tool schemas", () => {
  test("exports the MVP built-in tools", () => {
    const tools = getBuiltInToolDefinitions().map((tool) => tool.name);

    expect(tools).toEqual([
      "read_current_note",
      "search_notes",
      "get_note_by_path",
      "web_search",
      "propose_note_write"
    ]);
  });

  test("accepts valid search_notes arguments", () => {
    const result = validateToolArguments("search_notes", { query: "柏拉图洞穴", topK: 8 });

    expect(result.ok).toBe(true);
  });

  test("rejects search_notes arguments without query", () => {
    const result = validateToolArguments("search_notes", { topK: 8 });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_TOOL_ARGUMENTS");
  });

  test("limits propose_note_write to supported write actions", () => {
    const allowed = validateToolArguments("propose_note_write", {
      action: "update_note",
      targetPath: "Inbox/Idea.md",
      content: "新的正文"
    });
    const rejected = validateToolArguments("propose_note_write", {
      action: "delete_note",
      targetPath: "Inbox/Idea.md",
      content: ""
    });

    expect(allowed.ok).toBe(true);
    expect(rejected.ok).toBe(false);
  });

  test("returns independent tool definition schemas", () => {
    const first = getBuiltInToolDefinitions();
    const searchNotes = first.find((tool) => tool.name === "search_notes");
    if (!searchNotes) {
      throw new Error("search_notes missing");
    }
    (searchNotes.parameters.properties as Record<string, unknown>).query = { type: "number" };

    const second = getBuiltInToolDefinitions();
    const secondSearchNotes = second.find((tool) => tool.name === "search_notes");

    expect((secondSearchNotes?.parameters.properties as Record<string, unknown>).query).toEqual({
      type: "string",
      minLength: 1
    });
  });
});
