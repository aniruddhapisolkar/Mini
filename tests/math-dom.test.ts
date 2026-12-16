import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import { renderMathInElement, createIncrementalMath, createMathStream, enableCopyTex } from "../MiniMath/index.js";

beforeAll(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.Node = dom.window.Node;
  Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
});

describe("MiniMath DOM rendering", () => {
  it("auto-renders configured delimiters and skips ignored tags", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>inline $x^2$ and display $$y$$</p><code>$not$</code>";
    renderMathInElement(root);
    expect(root.querySelectorAll(".mini-math-autorender").length).toBe(2);
    expect(root.querySelector("code")?.textContent).toBe("$not$");
  });

  it("honours custom delimiters, processEscapes and preProcess", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>\\(a\\) and \\[b\\] and [[c]]</p>";
    renderMathInElement(root, {
      processEscapes: true,
      delimiters: [{ left: "[[", right: "]]", display: false }],
      preProcess: (m) => m.toUpperCase(),
    });
    const rendered = root.querySelectorAll(".mini-math-autorender");
    expect(rendered.length).toBe(3);
    expect(root.textContent).toContain("A");
    expect(root.textContent).toContain("C");
  });

  it("ignores empty or incomplete delimiters without looping", () => {
    const root = document.createElement("div");
    root.textContent = "plain $x$";
    renderMathInElement(root, { delimiters: [] });
    renderMathInElement(root, { delimiters: [{ left: "", right: "", display: false }] });
    expect(root.querySelector(".mini-math-autorender")).toBeNull();
  });

  it("finds formulas that use only the second configured delimiter", () => {
    const root = document.createElement("div");
    root.textContent = "inline $x$ only";
    renderMathInElement(root);
    expect(root.querySelector(".mini-math-autorender [data-latex]")?.getAttribute("data-latex")).toBe("x");
  });

  it("clears the error placeholder when an incremental update becomes valid", () => {
    const host = document.createElement("div");
    const inc = createIncrementalMath(host);
    inc.update("{");
    expect(host.querySelector(".katex-error")).not.toBeNull();
    inc.update("x");
    expect(host.querySelector(".katex-error")).toBeNull();
    expect(host.querySelectorAll(".mini-math-node")).toHaveLength(1);
  });

  it("patches only changed top-level nodes on update", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const inc = createIncrementalMath(host);
    expect(inc.update("x + y").changedRanges).toEqual([{ start: 0, end: 5 }]);
    const first = host.querySelector(".mini-math-node");
    expect(inc.update("x + z").changedRanges).toEqual([{ start: 4, end: 5 }]);
    expect(host.querySelector(".mini-math-node")).toBe(first); // unchanged prefix kept
    expect(inc.update("x + z").changedRanges).toEqual([]);
    inc.destroy();
    expect(host.childNodes.length).toBe(0);
  });

  it("applies stream backpressure and incremental updates", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const stream = createMathStream(host);
    expect(stream.push("a")).toBe(true);
    stream.pause();
    expect(stream.push("b")).toBe(false);
    expect(host.querySelectorAll(".mini-math-node").length).toBe(1);
    stream.resume();
    expect(host.querySelectorAll(".mini-math-node").length).toBe(2);
    expect(stream.update("c").changedRanges.length).toBe(1);
    stream.destroy();
  });

  it("copies the LaTeX source on click", () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderMathInElement(root, { copyTex: true });
    root.innerHTML = '<span data-latex="x^2">x²</span>';
    let copied = "";
    Object.defineProperty((globalThis as any).navigator, "clipboard", {
      value: { writeText: (t: string) => { copied = t; return Promise.resolve(); } },
      configurable: true,
    });
    enableCopyTex(root);
    root.querySelector("span")!.dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    expect(copied).toBe("x^2");
  });
});
