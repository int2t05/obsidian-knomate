/**
 * 文件功能：解析 Markdown 笔记元数据和检索片段。
 * 边界说明：解析逻辑只处理文本，不读取 Vault，也不调用模型。
 */

export type ParsedHeading = {
  level: number;
  text: string;
  line: number;
};

export type MarkdownChunk = {
  chunkId: string;
  path: string;
  title: string;
  heading: string;
  tags: string[];
  content: string;
};

export type ParsedMarkdownNote = {
  path: string;
  title: string;
  tags: string[];
  headings: ParsedHeading[];
  chunks: MarkdownChunk[];
};

/**
 * 解析 Markdown 笔记。
 * @param path 笔记路径
 * @param content Markdown 原文
 * @returns 元数据和按标题切分的片段
 */
export function parseMarkdownNote(path: string, content: string): ParsedMarkdownNote {
  const { body, frontmatter } = splitFrontmatter(content);
  const lines = body.split(/\r?\n/);
  const headings = collectHeadings(lines);
  const title = frontmatter.title || headings[0]?.text || path.split(/[\\/]/).pop()?.replace(/\.md$/i, "") || path;
  const tags = frontmatter.tags;

  return {
    path,
    title,
    tags,
    headings,
    chunks: createHeadingChunks(path, title, tags, lines, headings)
  };
}

function splitFrontmatter(content: string): { body: string; frontmatter: { title?: string; tags: string[] } } {
  if (!content.startsWith("---")) {
    return { body: content, frontmatter: { tags: [] } };
  }

  const end = content.indexOf("\n---", 3);
  if (end === -1) {
    return { body: content, frontmatter: { tags: [] } };
  }

  const raw = content.slice(3, end).trim();
  const body = content.slice(end + 4).replace(/^\r?\n/, "");
  return { body, frontmatter: parseSimpleFrontmatter(raw) };
}

function parseSimpleFrontmatter(raw: string): { title?: string; tags: string[] } {
  const lines = raw.split(/\r?\n/);
  let title: string | undefined;
  const tags: string[] = [];
  let readingTags = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("title:")) {
      title = stripPairedQuotes(trimmed.slice("title:".length).trim());
      readingTags = false;
      continue;
    }
    if (trimmed.startsWith("tags:")) {
      readingTags = true;
      const inline = trimmed.slice("tags:".length).trim();
      if (inline) {
        tags.push(
          ...inline
            .replace(/^\[|\]$/g, "")
            .split(",")
            .map((tag) => stripPairedQuotes(tag.trim()))
            .filter(Boolean)
        );
      }
      continue;
    }
    if (readingTags && trimmed.startsWith("-")) {
      tags.push(stripPairedQuotes(trimmed.slice(1).trim()));
    }
  }

  return title ? { title, tags } : { tags };
}

function stripPairedQuotes(value: string): string {
  const first = value.at(0);
  const last = value.at(-1);
  return value.length >= 2 && ((first === "\"" && last === "\"") || (first === "'" && last === "'"))
    ? value.slice(1, -1)
    : value;
}

function collectHeadings(lines: string[]): ParsedHeading[] {
  return lines.flatMap((line, index) => {
    const match = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (!match) {
      return [];
    }
    const marker = match[1];
    const text = match[2];
    if (!marker || !text) {
      return [];
    }
    return [{ level: marker.length, text: text.trim(), line: index + 1 }];
  });
}

function createHeadingChunks(
  path: string,
  title: string,
  tags: string[],
  lines: string[],
  headings: ParsedHeading[]
): MarkdownChunk[] {
  if (headings.length === 0) {
    return [{ chunkId: `${path}#body`, path, title, heading: title, tags, content: lines.join("\n").trim() }];
  }

  return headings.map((heading, index) => {
    const next = headings[index + 1];
    const start = heading.line - 1;
    const end = next ? next.line - 1 : lines.length;
    return {
      chunkId: `${path}#${heading.line}`,
      path,
      title,
      heading: heading.text,
      tags,
      content: lines.slice(start, end).join("\n").trim()
    };
  });
}
