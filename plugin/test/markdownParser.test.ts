/**
 * 文件功能：验证 Markdown 元数据解析和标题分片行为。
 * 边界说明：测试只覆盖纯文本解析，不访问 Obsidian Vault。
 */

import { describe, expect, test } from "vitest";
import { parseMarkdownNote } from "../src/indexing/MarkdownParser";

const note = `---
title: Plato Cave
tags:
  - philosophy
  - allegory
---
# Cave Allegory

First paragraph introduces the cave.
## Knowledge
This section discusses knowledge and shadows.`;

describe("MarkdownParser", () => {
  test("extracts frontmatter title, tags and h1 title", () => {
    const parsed = parseMarkdownNote("Philosophy/Cave.md", note);

    expect(parsed.title).toBe("Plato Cave");
    expect(parsed.tags).toEqual(["philosophy", "allegory"]);
    expect(parsed.headings[0]?.text).toBe("Cave Allegory");
  });

  test("splits markdown into heading based chunks", () => {
    const parsed = parseMarkdownNote("Philosophy/Cave.md", note);

    expect(parsed.chunks.map((chunk) => chunk.heading)).toEqual(["Cave Allegory", "Knowledge"]);
    expect(parsed.chunks[1]?.content).toContain("knowledge and shadows");
  });

  test("keeps the heading line inside the heading chunk", () => {
    const parsed = parseMarkdownNote("Philosophy/Cave.md", note);

    expect(parsed.chunks[0]?.content.startsWith("# Cave Allegory")).toBe(true);
  });

  test("strips only paired frontmatter quotes", () => {
    const parsed = parseMarkdownNote(
      "Notes/Quoted.md",
      `---
title: "Quoted Title"
tags:
  - "tag with spaces"
  - 'single tag'
---
# Body`
    );
    const mismatched = parseMarkdownNote(
      "Notes/Mismatched.md",
      `---
title: "Mismatched'
---
# Body`
    );

    expect(parsed.title).toBe("Quoted Title");
    expect(parsed.tags).toEqual(["tag with spaces", "single tag"]);
    expect(mismatched.title).toBe("\"Mismatched'");
  });
});
