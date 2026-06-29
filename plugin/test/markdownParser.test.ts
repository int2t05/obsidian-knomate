import { describe, expect, test } from "vitest";
import { parseMarkdownNote } from "../src/indexing/MarkdownParser";

const note = `---
title: 柏拉图洞穴
tags:
  - philosophy
  - allegory
---
# 洞穴比喻

第一段介绍洞穴比喻。

## 认识论

这里讨论知识和影子。
`;

describe("MarkdownParser", () => {
  test("extracts frontmatter title, tags and h1 title", () => {
    const parsed = parseMarkdownNote("Philosophy/Cave.md", note);

    expect(parsed.title).toBe("柏拉图洞穴");
    expect(parsed.tags).toEqual(["philosophy", "allegory"]);
    expect(parsed.headings[0]?.text).toBe("洞穴比喻");
  });

  test("splits markdown into heading based chunks", () => {
    const parsed = parseMarkdownNote("Philosophy/Cave.md", note);

    expect(parsed.chunks.map((chunk) => chunk.heading)).toEqual(["洞穴比喻", "认识论"]);
    expect(parsed.chunks[1]?.content).toContain("知识和影子");
  });
});
