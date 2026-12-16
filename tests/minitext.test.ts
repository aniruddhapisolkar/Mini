import { describe, it, expect } from "vitest";
import { parseMarkdown, parseBlocks, renderDocument, registerCodeHighlighter } from "../MiniText/index.js";
import { highlightCode } from "../MiniCode/index.js";

// Mirrors the composition root: MiniCode provides the fenced-code highlighter.
registerCodeHighlighter(highlightCode);

describe("MiniText parser", () => {
  it("parses ATX headings", () => {
    const doc = parseMarkdown("# Hello\n## World");
    expect(parseBlocks("# Hello\n## World")).toEqual(doc);
    expect(doc.children.length).toBe(2);
    expect(doc.children[0].type).toBe("heading");
    expect((doc.children[0] as any).level).toBe(1);
  });

  it("parses paragraphs and emphasis", () => {
    const doc = parseMarkdown("This is **bold** and *italic*.");
    expect(doc.children[0].type).toBe("paragraph");
    const html = renderDocument(doc);
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
  });

  it("parses fenced code blocks", () => {
    const doc = parseMarkdown("```js\nconst x = 1;\n```");
    expect(doc.children[0].type).toBe("codeBlock");
    expect((doc.children[0] as any).language).toBe("js");
    const html = renderDocument(doc);
    expect(html).toContain("const");
    expect(html).toContain(">1<");
  });

  it("renders plain code when no highlighter is registered", () => {
    registerCodeHighlighter(null);
    const html = renderDocument(parseMarkdown("```js\nconst x = 1;\n```"));
    expect(html).toContain("<code class=\"language-js\">const x = 1;\n</code>");
    registerCodeHighlighter(highlightCode);
  });

  it("parses GFM tables", () => {
    const md = "| a | b |\n|---|---|\n| 1 | 2 |";
    const doc = parseMarkdown(md);
    expect(doc.children[0].type).toBe("table");
    const html = renderDocument(doc);
    expect(html).toContain("<table");
    expect(html).toContain("<th");
  });

  it("parses task lists", () => {
    const md = "- [ ] todo\n- [x] done";
    const doc = parseMarkdown(md);
    expect(doc.children[0].type).toBe("list");
    const html = renderDocument(doc);
    expect(html).toContain('type="checkbox"');
  });

  it("parses blockquotes", () => {
    const doc = parseMarkdown("> quote");
    expect(doc.children[0].type).toBe("blockquote");
  });

  it("renders tight lists without paragraph wrappers", () => {
    const html = renderDocument(parseMarkdown("- a\n- b"));
    expect(html).not.toContain("<p");
    expect(html).toContain("<li");
  });

  it("renders loose lists with paragraph wrappers", () => {
    const html = renderDocument(parseMarkdown("- a\n\n- b"));
    expect(html).toContain("<p");
  });

  it("parses thematic break", () => {
    const doc = parseMarkdown("---");
    expect(doc.children[0].type).toBe("thematicBreak");
  });

  it("parses links and images", () => {
    const doc = parseMarkdown("[link](https://example.com) ![img](a.png)");
    const html = renderDocument(doc);
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain("<img");
  });

  it("parses strikethrough (GFM)", () => {
    const doc = parseMarkdown("~~deleted~~");
    const html = renderDocument(doc);
    expect(html).toContain("<del>deleted</del>");
  });

  it("parses inline code", () => {
    const doc = parseMarkdown("use `foo()` here");
    const html = renderDocument(doc);
    expect(html).toContain("<code");
    expect(html).toContain("foo()");
  });

  it("preserves code block whitespace and literal backslash-n text", () => {
    const markdown = "```text\nfirst\n\\n\nlast\n```";
    const code = renderDocument(parseMarkdown(markdown)).replace(/<[^>]*>/g, "");
    expect(code).toBe("first\n\\n\nlast\n");
  });

  it("resolves forward and collapsed references, with first definition winning", () => {
    const html = renderDocument(parseMarkdown("[item][]\n\n[item]: first.md\n[item]: second.md"));
    expect(html).toContain('<a href="first.md">item</a>');
    expect(html).not.toContain("second.md");
  });

  it("does not collect link definitions from code blocks or paragraphs", () => {
    const html = renderDocument(parseMarkdown("```\n[item]: example.md\n```\n\nParagraph\n[other]: another.md\n\n[item] [other]"));
    expect(html).toContain("[item] [other]");
    expect(html).not.toContain("<a ");
  });

  it("keeps malformed link definitions as text", () => {
    const html = renderDocument(parseMarkdown('[item]: example.md "title" trailing'));
    expect(html).toContain("[item]: example.md &quot;title&quot; trailing");
  });

  it("honors parse options inside link labels and task items", () => {
    const html = renderDocument(parseMarkdown("[~~label~~](doc.md)\n\n- [x] done", { gfm: false, extensions: false }));
    expect(html).toContain("~~label~~");
    expect(html).toContain("[x] done");
    expect(html).not.toContain("<del>");
    expect(html).not.toContain("<input");
  });

  it("uses plain-text image descriptions for alt text", () => {
    const html = renderDocument(parseMarkdown("![**a** `b` &amp; c](image.png)"));
    expect(html).toContain('alt="a b &amp; c"');
  });

  it("keeps plain text paragraphs in nested tight lists", () => {
    const html = renderDocument(parseMarkdown("- outer\n  - inner"));
    expect(html).not.toContain("<p");
    expect(html).toContain("outer");
    expect(html).toContain("inner");
  });

  it("keeps GFM table columns aligned with escaped pipes and uneven rows", () => {
    const doc = parseMarkdown("| a | b |\n|---|---|\n| one\\|two | three |\n| four |\n| five | six | seven |");
    const table = doc.children[0];
    expect(table?.type).toBe("table");
    if (table?.type !== "table") throw new Error("Expected table");
    expect(table.rows.map(row => row.length)).toEqual([2, 2, 2]);
    expect(table.rows[0]?.[0]).toEqual([{ type: "text", value: "one|two" }]);
    expect(table.rows[1]?.[1]).toEqual([]);
  });
});
