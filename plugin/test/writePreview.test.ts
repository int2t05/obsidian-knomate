import { describe, expect, test } from "vitest";
import { createWritePreview } from "../src/writeback/writePreview";

describe("writePreview", () => {
  test("creates a note preview with target path and summary", () => {
    const preview = createWritePreview({
      action: "create_note",
      targetPath: "KnoMate/Inbox/Cave.md",
      content: "# 洞穴比喻\n\n正文内容"
    });

    expect(preview.targetPath).toBe("KnoMate/Inbox/Cave.md");
    expect(preview.proposalId).toMatch(/^proposal_/);
    expect(preview.operation).toBe("create_note");
    expect(preview.content).toContain("#");
    expect(preview.sources).toEqual([]);
    expect(preview.summary).toContain("洞穴比喻");
  });

  test("requires diff data when updating an existing note", () => {
    const preview = createWritePreview({
      action: "update_note",
      targetPath: "Cave.md",
      content: "新内容",
      previousContent: "旧内容"
    });

    expect(preview.diff.length).toBeGreaterThan(0);
  });
});
