import { describe, it, expect } from "vitest";
import { parseLatex, renderToHTML, renderToMathML } from "../MiniMath/index.js";

describe("MiniMath parse/renderToHTML", () => {
  const cases = [
    "x^2 + y^2 = z^2",
    "\\frac{1}{2}",
    "\\sqrt{2}",
    "\\sqrt[3]{8}",
    "\\alpha + \\beta",
    "\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}",
    "\\begin{cases}x&x>0\\\\-x&x\\le0\\end{cases}",
    "\\binom{n}{k}",
    "\\boxed{x^2}",
    "\\color{red}{x}",
    "\\text{hello}",
    "\\mathbf{B}",
    "\\sum_{i=0}^n i",
    "\\int_0^1 x\\,dx",
    "\\lim_{x\\to0}\\frac{\\sin x}{x}",
    "\\overrightarrow{AB}",
    "\\widehat{x}",
    "\\stackrel{def}{=}",
    "\\xrightarrow[f]{g}",
    "\\fbox{x}",
    "\\mathclap{x}",
    "\\overset{def}{=}",
    "\\underset{x}{\\lim}",
    "\\left(\\frac{a}{b}\\right)",
    "\\left[\\begin{matrix}1&2\\3&4\\end{matrix}\\right]",
    "\\begin{equation}x^2\\end{equation}",
    "\\begin{gather}a=b\\c=d\\end{gather}",
    "\\begin{array}{cc}a&b\\\\\\hline c&d\\end{array}",
    "\\left(\\frac{a}{b}\\right)",
    "\\overline{abc}",
    "\\hat{x}",
    "\\vec{v}",
    "\\begin{aligned}a&=b\\\\c&=d\\end{aligned}",
  ];
  for (const c of cases) {
    it(`renders: ${c.slice(0, 40)}`, () => {
      const out = renderToHTML(c);
      expect(typeof out).toBe("string");
      expect(out.length).toBeGreaterThan(0);
    });
  }
  it("parseLatex returns expr", () => {
    const r = parseLatex("a+b");
    expect(r.expr).toBeTruthy();
    expect(r.error).toBeUndefined();
  });
  it("renderToMathML", () => {
    const out = renderToMathML("x^2");
    expect(out).toContain("math");
  });
  it("handles error gracefully", () => {
    const out = renderToHTML("\\unknowncmd{x}");
    expect(typeof out).toBe("string");
  });
  it("display mode", () => {
    const out = renderToHTML("x^2", { displayMode: true });
    expect(out).toContain("katex");
  });
});

describe("MiniMath new functionality (gap fill)", () => {
  it("infix fractions: \\choose produces binomial delimiters", () => {
    const out = renderToHTML("n \\choose k");
    expect(out).toContain("mfrac");
    expect(out).toContain('class="mopen">(<');
    expect(out).toContain('class="mclose">)<');
  });
  it("infix fractions: \\atop has no bar line", () => {
    const out = renderToHTML("a \\atop b");
    expect(out).toContain("mfrac");
    expect(out).not.toContain("frac-line");
  });
  it("infix fractions: \\over groups everything to the left", () => {
    const out = renderToHTML("a+b \\over c");
    expect(out).toContain("frac-line");
    const numStart = out.indexOf('class="frac-num"');
    const denStart = out.indexOf('class="frac-den"');
    const num = out.slice(numStart, denStart);
    expect(num).toContain(">a<");
    expect(num).not.toContain(">c<");
    expect(out.slice(denStart)).toContain(">c<");
  });
  it("\\above accepts a rule thickness", () => {
    const r = parseLatex("a \\above 2pt b");
    expect(r.error).toBeUndefined();
    const node = r.expr![0] as any;
    expect(node.type).toBe("genfrac");
    expect(node.ruleThickness).toBe(2);
  });
  it("\\brace and \\brack", () => {
    expect(renderToHTML("n \\brace k")).toContain("{");
    expect(renderToHTML("n \\brack k")).toContain("[");
  });
  it("\\overwithdelims", () => {
    const out = renderToHTML("a \\overwithdelims [ ] b");
    expect(out).toContain("[");
    expect(out).toContain("]");
  });
  it("\\pmod closes the paren", () => {
    const out = renderToHTML("x \\pmod{n}");
    expect(out).toContain("(mod");
    expect(out).toContain(")");
  });
  it("\\pod wraps in parens", () => {
    const out = renderToHTML("f(x) \\pod{n}");
    expect(out).toContain(")");
  });
  it("\\surd, \\maltese render symbols", () => {
    expect(renderToHTML("\\surd")).toContain("√");
    expect(renderToHTML("\\maltese")).toContain("✠");
    expect(renderToHTML("\\minuso")).toContain("⊖");
  });
  it("\\smash[t] and \\smash[b] are recorded", () => {
    expect(renderToHTML("\\smash[t]{x}")).toContain("msmash-t");
    expect(renderToHTML("\\smash[b]{x}")).toContain("msmash-b");
  });
  it("\\mathrel changes the atom type", () => {
    const out = renderToHTML("a \\mathrel{+} b");
    expect(out).toContain('class="mrel"');
  });
  it("\\leftroot and \\uproot shift the root index", () => {
    const out = renderToHTML("\\uproot{2}\\leftroot{-1}\\sqrt[3]{x}");
    expect(out).toContain("sqrt-index");
    expect(out).toContain("margin-left:0.05");
    expect(out).toContain("vertical-align:0.11");
  });
  it("\\multicolumn and \\multirow parse inside arrays", () => {
    const out = renderToHTML("\\begin{array}{cc}\\multicolumn{2}{c}{x}\\\\ a&b\\end{array}");
    expect(out).toContain("multicolumn");
    expect(out).toContain('data-cols="2"');
    const out2 = renderToHTML("\\begin{array}{cc}\\multirow{2}{*}{x}&a\\\\ &b\\end{array}");
    expect(out2).toContain("multirow");
    expect(out2).toContain('data-rows="2"');
  });
  it("\\arraystretch affects row spacing", () => {
    const out = renderToHTML("\\renewcommand{\\arraystretch}{1.5}\\begin{matrix}a&b\\\\c&d\\end{matrix}");
    expect(out).toContain("line-height:1.8");
  });
  it("\\nonumber and \\notag are silent no-ops", () => {
    const stripLatex = (s: string) => s.replace(/ data-latex="[^"]*"/, "");
    expect(stripLatex(renderToHTML("x \\nonumber", { output: "html" }))).not.toContain("nonumber");
    expect(stripLatex(renderToHTML("x \\notag", { output: "html" }))).not.toContain("notag");
  });
  it("\\href renders a link only with trust", () => {
    expect(renderToHTML("\\href{https://x.com}{link}")).not.toContain("<a href=");
    expect(renderToHTML("\\href{https://x.com}{link}", { trust: true })).toContain('<a href="https://x.com"');
    expect(renderToHTML("\\href{https://x.com}{link}", { trust: (c) => !!c.url?.startsWith("https:") })).toContain('<a href="https://x.com"');
    expect(renderToHTML("\\href{javascript:alert(1)}{link}", { trust: (c) => !!c.url?.startsWith("https:") })).not.toContain("<a href=");
  });
  it("\\htmlClass requires trust", () => {
    expect(renderToHTML("\\htmlClass{c}{x}")).not.toContain('class="c"');
    expect(renderToHTML("\\htmlClass{c}{x}", { trust: true })).toContain('class="c"');
  });
  it("\\includegraphics parses width/height/alt with trust", () => {
    const out = renderToHTML("\\includegraphics[width=3em,height=2em,alt=pic]{f.png}", { trust: true });
    expect(out).toContain("width:3em");
    expect(out).toContain("height:2em");
    expect(out).toContain('alt="pic"');
    expect(renderToHTML("\\includegraphics[width=3em]{f.png}")).not.toContain("<img");
  });
  it("infix fractions render in MathML", () => {
    expect(renderToMathML("n \\choose k")).toContain("mfrac");
  });
  it("\\gdef persists as a global macro", () => {
    const out = renderToHTML("\\gdef\\myx{x^2}\\myx");
    expect(out).toContain("msupsub");
  });
  it("\\global\\def defines a macro", () => {
    const out = renderToHTML("\\global\\def\\myy{y}\\myy");
    expect(out).toContain(">y<");
  });
  it("user macros shadow builtins", () => {
    const out = renderToHTML("\\def\\bar{Q}\\bar");
    expect(out).toContain(">Q<");
  });
  it("\\relax is a silent no-op", () => {
    const stripLatex = (s: string) => s.replace(/ data-latex="[^"]*"/, "");
    expect(stripLatex(renderToHTML("a\\relax b", { output: "html" }))).not.toContain("relax");
  });
  it("\\textcircled renders an enclosing circle", () => {
    expect(renderToHTML("\\textcircled{r}")).toContain("◯");
  });
  it("\\hdashline renders a dashed rule", () => {
    const out = renderToHTML("\\begin{array}{cc}a&b\\\\ \\hdashline c&d\\end{array}");
    expect(out).toContain("dashed");
  });
  it("\\ce processes arrows and charges", () => {
    expect(renderToHTML("\\ce{A <=> B}")).toContain("⇄");
    expect(renderToHTML("\\ce{A <-> B}")).toContain("↔");
    expect(renderToHTML("\\ce{A -> B}")).toContain("→");
    expect(renderToHTML("\\ce{SO4^{2-}}")).toContain("sup");
    expect(renderToHTML("\\ce{H2O}")).toContain("sub");
  });
});

describe("MiniMath correctness regressions", () => {
  it("parses unbraced arguments and attaches adjacent scripts to their base", () => {
    const result = parseLatex("\\frac 12^3_4");
    expect(result.error).toBeUndefined();
    expect(result.expr?.[0]).toMatchObject({
      type: "supsub",
      base: { type: "genfrac", numerator: [{ text: "1" }], denominator: [{ text: "2" }] },
      sup: [{ text: "3" }], sub: [{ text: "4" }],
    });
    expect(renderToHTML("\\sqrt x")).toContain('class="sqrt-body"');
    expect(renderToHTML("\\hat{xy}")).toContain('>y<');
  });
  it("takes the rest of the enclosing group as an infix denominator", () => {
    const result = parseLatex("{a\\over b+c}");
    expect(result.expr?.[0]).toMatchObject({
      body: [{ type: "genfrac", denominator: expect.arrayContaining([{ type: "mathord", mode: "math", text: "c" }]) }],
    });
  });
  it("preserves empty matrix cells and requires matching environment ends", () => {
    const result = parseLatex("\\begin{matrix}a&&c\\\\&b&\\end{matrix}");
    const rows = result.expr?.[0]?.body as unknown[][];
    expect(rows.map(row => row.length)).toEqual([3, 3]);
    expect(parseLatex("\\begin{matrix}a\\end{array}").error).toBeTruthy();
    expect(parseLatex("\\begin{matrix}a").error).toBeTruthy();
  });
  it("renders complete nested delimiters and text in math accents", () => {
    const result = parseLatex("\\left(\\left[x\\right]+y\\right)");
    expect(result.error).toBeUndefined();
    expect(result.expr?.[0]).toMatchObject({ type: "leftright", right: ")" });
    expect(renderToHTML("\\overset{!}{ab}", { output: "html" })).toContain(">b<");
    expect(renderToHTML("\\fcolorbox{red}{blue}{x}", { output: "html" })).toContain("background:blue");
  });
  it("provides real MathML, source metadata, and standalone visual markup", () => {
    const out = renderToHTML('x^2', { displayMode: true });
    expect(out).toContain('data-latex="x^2"');
    expect(out).toContain("<msup>");
    expect(out).toContain("<sup ");
    expect(out).not.toContain(">…<");
    expect(renderToHTML('x"$y', { output: "html" })).toContain('data-latex="x&quot;$y"');
    expect(renderToMathML("n\\choose k")).toContain('linethickness="0"');
    expect(renderToHTML("x", { output: "mathml" })).toMatch(/^<math/);
    expect(renderToHTML("x", { output: "html" })).not.toContain("<math");
  });
});

describe("MiniMath KaTeX parity batch", () => {
  const text = (s: string) => renderToHTML(s, { output: "html" }).replace(/<[^>]*>/g, "");

  it("renders commutative diagrams with labelled arrows", () => {
    const html = renderToHTML("\\begin{CD} A @>{f}>> B \\\\ @V{g}V @| \\\\ C @>>{h}> D \\end{CD}", { output: "html" });
    expect(html).toContain("cd-arrow");
    expect(html).toContain("⟶");
    expect(html).toContain("↓");
    expect(html).toContain("║");
    expect(text("\\begin{CD} A @>{f}>> B \\end{CD}")).toContain("f");
  });

  it("resolves label/ref/eqref to equation numbers", () => {
    expect(text("\\label{a} x \\eqref{a} \\ref{a}")).toBe("x(1)1");
    expect(text("\\ref{missing}")).toBe("??");
    expect(text("\\label{a}\\label{b}\\ref{b}")).toBe("2");
    expect(text("\\ref{a}").length).toBeGreaterThan(0);
    expect(renderToHTML("\\ref{a}", { output: "html", labels: { a: "7" } })).toContain("7");
  });

  it("places sideset scripts on both sides of the base", () => {
    const html = renderToHTML("\\sideset{_a^b}{_c^d}\\sum", { output: "html" });
    expect(html).toContain("msideset");
    expect(text("\\sideset{_a^b}{_c^d}\\sum")).toContain("a");
  });

  it("expands \\@ifstar, \\@ifnextchar and \\expandafter", () => {
    expect(text("\\@ifstar{a}{b}*")).toBe("a");
    expect(text("\\@ifstar{a}{b}")).toBe("b");
    expect(text("\\@ifnextchar{x}{yes}{no}x")).toBe("yes");
    expect(text("\\@ifnextchar{x}{yes}{no}y")).toBe("noy");
    expect(text("\\def\\foo#1{[#1]}\\def\\b{y}\\expandafter\\foo\\b")).toBe("[y]");
  });

  it("supports mhchem bonds and explicit bond groups", () => {
    expect(text("\\ce{A~>B}")).toContain("⇝");
    expect(text("\\ce{A<~B}")).toContain("⇜");
    expect(text("\\ce{A{#}B}")).toContain("≡");
    expect(text("\\ce{A{-}B}")).toContain("-");
  });

  it("reads the subarray column spec instead of printing it", () => {
    const html = renderToHTML("\\begin{subarray}{c} a \\\\ b \\end{subarray}", { output: "html" });
    expect(text("\\begin{subarray}{c} a \\\\ b \\end{subarray}")).toBe("ab");
    expect(html).toContain("font-size:0.7em");
  });
});
