import { describe, it, expect } from "vitest";
import { tokenize, getGrammar, listLanguages } from "../MiniCode/tokenizer";
import { getTheme } from "../MiniCode/themes";
import { codeModule } from "../MiniCode/index.js";

describe("MiniCode tokenizer", () => {
  it("tokenizes javascript keywords", () => {
    const toks = tokenize("const x = 42;", "javascript");
    const scopes = toks.map(t => t.scope);
    expect(scopes).toContain("keyword");
    expect(scopes).toContain("number");
  });

  it("tokenizes strings", () => {
    const toks = tokenize('const s = "hello";', "javascript");
    const str = toks.find(t => t.scope === "string");
    expect(str?.text).toBe('"hello"');
  });

  it("tokenizes comments", () => {
    const toks = tokenize("// comment\nconst x = 1;", "javascript");
    expect(toks.some(t => t.scope === "comment")).toBe(true);
  });

  it("supports multiple languages", () => {
    expect(listLanguages().length).toBeGreaterThan(10);
    for (const lang of ["python", "rust", "go", "sql", "json", "css"]) {
      expect(getGrammar(lang)).toBeDefined();
    }
  });

  it("tokenizes python", () => {
    const toks = tokenize("def foo():\n    return 1", "python");
    expect(toks.some(t => t.scope === "keyword" && t.text === "def")).toBe(true);
  });

  it("themes available", () => {
    const t = getTheme("one-dark");
    expect(t.type).toBe("dark");
    expect(t.colors.keyword).toBeDefined();
  });

  it("honors case-insensitive grammar rules", () => {
    const tokens = tokenize("select name from users", "sql");
    expect(tokens.filter(t => t.scope === "keyword").map(t => t.text)).toEqual(["select", "from"]);
  });

  it("preserves multiline tokens and exact source positions", () => {
    const source = "/* first\nsecond */\nconst x = 1;";
    const tokens = tokenize(source, "js");
    expect(tokens.map(t => t.text).join("")).toBe(source);
    expect(tokens.filter(t => t.scope === "comment")).toEqual([
      { text: "/* first", scope: "comment", line: 0, column: 0 },
      { text: "second */", scope: "comment", line: 1, column: 0 },
    ]);
    expect(tokens.find(t => t.text === "const")).toMatchObject({ line: 2, column: 0 });
  });

  it("retains rendering options in the parsed code model", () => {
    const options = { language: "js", theme: "dracula", lineNumbers: false, highlightLines: [2] };
    expect(codeModule.parse("let a = 1;", options).metadata).toEqual(options);
  });

  it("falls back consistently for unknown grammar and theme IDs", () => {
    expect(getGrammar("not-a-language")).toBe(getGrammar("text"));
    expect(getGrammar("js")).toBe(getGrammar("javascript"));
    expect(getTheme("not-a-theme")).toBe(getTheme("github-light"));
  });
});

describe("MiniCode language coverage", () => {
  it("registers at least 100 distinct grammars", () => {
    const ids = new Set(listLanguages().map(l => getGrammar(l).id));
    expect(ids.size).toBeGreaterThanOrEqual(100);
  });

  it("tokenizes table-driven languages with real scopes", () => {
    const scopes = (src: string, lang: string) => new Set(tokenize(src, lang).map(t => t.scope));
    expect(scopes("class A { public int X { get; set; } }", "csharp")).toContain("keyword");
    expect(scopes("const std = @import(\"std\");", "zig")).toContain("string");
    expect(scopes("(defn f [x] (+ x 1))", "clojure")).toContain("keyword");
    expect(scopes("resource \"aws_s3_bucket\" \"b\" { bucket = \"x\" }", "terraform")).toContain("attribute");
    expect(scopes("[sec]\nkey = value", "ini")).toContain("section");
    expect(scopes("mov eax, 1\nret", "asm")).toContain("keyword");
  });

  it("falls back to plain text for unknown languages", () => {
    expect(tokenize("x", "not-a-language").every(t => t.scope === "plain")).toBe(true);
  });
});
