import { describe, expect, test } from "vitest";
import { createLineDiff } from "../src/writeback/diffPreview";

describe("createLineDiff", () => {
  test("preserves blank lines and interleaves changed lines", () => {
    const diff = createLineDiff("Title\n\nold body\nEnd", "Title\n\nnew body\nEnd");

    expect(diff).toEqual([
      { type: "unchanged", content: "Title" },
      { type: "unchanged", content: "" },
      { type: "removed", content: "old body" },
      { type: "added", content: "new body" },
      { type: "unchanged", content: "End" }
    ]);
  });
});
