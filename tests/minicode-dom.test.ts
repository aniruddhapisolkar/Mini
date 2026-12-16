import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import { codeModule, createCodeStream } from "../MiniCode/index.js";
import { tokenize, tokenizeIncremental, computeFoldRanges } from "../MiniCode/tokenizer.js";

beforeAll(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.Node = dom.window.Node;
  Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
});

function render(src: string, opts: Record<string, unknown> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const model = codeModule.parse(src, { language: "javascript", ...opts });
  const result = codeModule.render(model, { container: { element: container } } as any);
  return { container, handle: result.handle };
}

describe("MiniCode DOM features", () => {
  it("renders fold toggles and collapses a block on click", () => {
    const { container } = render("function f() {\n  return 1;\n}\n");
    const toggle = container.querySelector(".mini-code-fold") as HTMLElement;
    expect(toggle).toBeTruthy();
    expect(container.querySelector(".mini-code-folded")?.textContent).toContain("2 lines");
    toggle.dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    const lines = container.querySelectorAll(".mini-code-line");
    expect((lines[1] as HTMLElement).style.display).toBe("none");
    toggle.dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    expect((lines[1] as HTMLElement).style.display).toBe("");
  });

  it("starts collapsed when foldedLines is given", () => {
    const { container } = render("function f() {\n  return 1;\n}\n", { foldedLines: [1] });
    const lines = container.querySelectorAll(".mini-code-line");
    expect((lines[1] as HTMLElement).style.display).toBe("none");
  });

  it("shows line annotations and token annotations", () => {
    const { container } = render("let a = 1;\n", { annotations: [{ line: 1, text: "note" }] });
    expect(container.querySelector(".mini-code-annotation")?.textContent).toBe("note");
    const { container: c2 } = render("let a = 1;\n", { annotate: (t: any) => (t.scope === "keyword" ? "kw" : undefined) });
    expect(c2.querySelector("[data-annotation='kw']")?.textContent).toBe("let");
  });

  it("copies the source with the copy button", () => {
    const { container } = render("const x = 1;\n");
    let copied = "";
    Object.defineProperty((globalThis as any).navigator, "clipboard", {
      value: { writeText: (t: string) => { copied = t; return Promise.resolve(); } },
      configurable: true,
    });
    (container.querySelector(".mini-code-copy") as HTMLElement)
      .dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    expect(copied).toBe("const x = 1;\n");
  });

  it("reports line and token clicks", () => {
    const lines: number[] = [];
    const scopes: string[] = [];
    const { container } = render("let a = 1;\n", {
      onLineClick: (l: number) => lines.push(l),
      onTokenClick: (t: any) => scopes.push(t.scope),
    });
    (container.querySelector(".mini-code-line") as HTMLElement)
      .dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    (container.querySelector(".token") as HTMLElement)
      .dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    // the token click bubbles up to its line as well
    expect(lines).toEqual([1, 1]);
    expect(scopes.length).toBe(1);
  });

  it("streams code and reuses tokens for unchanged lines", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const stream = createCodeStream(host, { language: "javascript" });
    stream.push("const a = 1;\n");
    stream.push("const b = 2;\n");
    expect(host.querySelectorAll(".mini-code-line").length).toBe(3);
    expect(host.textContent).toContain("const b = 2;");
    stream.destroy();
    expect(host.childNodes.length).toBe(0);
  });

  it("incremental tokenization matches a full pass", () => {
    const src = "const a = 1;\nfunction f() {\n  return a;\n}\n";
    const first = tokenizeIncremental(src, "javascript");
    const edited = src.replace("return a;", "return a + 1;");
    const second = tokenizeIncremental(edited, "javascript", first.state);
    expect(second.tokens).toEqual(tokenizeIncremental(edited, "javascript").tokens);
    expect(second.reusedLines).toBeGreaterThan(0);
  });

  it("keeps embedded languages in source order", () => {
    const src = "<style>a{color:red}</style>\n<script>const x = 1;</script>";
    const tokens = tokenize(src, "html");
    expect(tokens.map(t => t.text).join("")).toBe(src);
    expect(tokens.find(t => t.text === "color")?.scope).toBe("property");
    expect(tokens.find(t => t.text === "const")?.scope).toBe("keyword");
  });

  it("incrementally tokenizes embedded languages without losing tokens", () => {
    const src = "<script>const a = 1;</script>\n<div>hello</div>\n<p>world</p>";
    const first = tokenizeIncremental(src, "html");
    for (const edited of [src.replace("world", "earth"), `${src}\nmore`]) {
      expect(tokenizeIncremental(edited, "html", first.state).tokens).toEqual(tokenize(edited, "html"));
    }
  });

  it("computes fold ranges for braces and indentation", () => {
    expect(computeFoldRanges("function f() {\n  return 1;\n}\n")).toEqual([{ start: 1, end: 3 }]);
    expect(computeFoldRanges("def f():\n    x = 1\n    y = 2\nz = 3\n")).toEqual([{ start: 1, end: 3 }]);
  });
});
