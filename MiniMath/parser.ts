// MiniMath — Parser (recursive descent, KaTeX-inspired)

import { Lexer} from "./lexer.js";
import * as N from "./nodes.js";
import {greekLower, greekUpper, bigOps, mathOperators, relations, binOps, delimiters, arrows, misc, accents, fontCommands, sizeCommands} from "./symbols.js";

type Token = import("./lexer.js").Token;

export class ParseError extends Error {
  constructor(msg: string, public loc?: { line: number; column: number }) { super(msg); }
}

export class Parser {
  private tokens: Token[];
  private i: number = 0;
  private mode: "math" | "text";
  private options: { macros?: Record<string, string>; maxExpand?: number; throwOnError?: boolean; trust?: boolean | ((context: any) => boolean); arraystretch?: number };
  private macros: Record<string, { params: number; body: N.Expression }> = Object.create(null);
  private expanded: number = 0;
  private suppressScripts = false;
  // \leftroot / \uproot shifts to apply to the next \sqrt
  private rootLeftShift: number | undefined;
  private rootUpShift: number | undefined;

  constructor(input: string, mode: "math" | "text" = "math", options: any = {}) {
    this.tokens = new Lexer(input).tokenize();
    this.mode = mode;
    this.options = options ?? {};
    // seed macros from options
    if (this.options.macros) {
      for (const [name, body] of Object.entries(this.options.macros)) {
        const bs = String.fromCharCode(92);
        const key = name.startsWith(bs) ? name.slice(1) : name;
        const p = new Parser(body, this.mode, { ...this.options, macros: undefined });
        try { this.macros[key] = { params: 0, body: p.parse() }; } catch { /* ignore */ }
      }
    }
  }

  parse(): N.Expression {
    const expr = this.parseExpression();
    if (this.peek().type !== "eof") throw new ParseError("Unexpected token: " + this.peek().value, this.peek().loc);
    return expr;
  }

  private peek(n = 0): Token { return this.tokens[this.i + n] ?? { type: "eof", value: "", loc: { line: 0, column: 0 } }; }
  private next(): Token { return this.tokens[this.i++]!; }
  private expect(type: string, val?: string) {
    const t = this.peek();
    if (t.type !== type || (val !== undefined && t.value !== val)) throw new ParseError(`Expected ${type}${val ? " " + val : ""}, got ${t.type} ${t.value}`, t.loc);
    return this.next();
  }

  // top-level expression until terminator
  parseExpression(terminator?: Set<string>): N.Expression {
    let nodes: N.ParseNode[] = [];
    while (!this.isTerminator(terminator)) {
      const n = this.parseUnary();
      if (n) nodes.push(n);
      // TeX infix fraction commands: everything to the left in this group
      // becomes the numerator; the rest of the group is the denominator.
      const p = this.peek();
      if (p.type === "command" && INFIX_FRACTIONS.has(p.value)) {
        nodes = [this.parseInfixFraction(nodes, terminator)];
      }
    }
    return nodes;
  }

  private parseInfixFraction(numerator: N.Expression, terminator?: Set<string>): N.ParseNode {
    const infix = this.next().value;
    let leftDelim: string | null = null;
    let rightDelim: string | null = null;
    let hasBarLine = false;
    let ruleThickness: number | undefined;
    if (infix === "over") hasBarLine = true;
    else if (infix === "above") { hasBarLine = true; ruleThickness = this.parseDimension(); }
    else if (infix === "atop") { hasBarLine = false; }
    else if (infix === "choose") { hasBarLine = false; leftDelim = "("; rightDelim = ")"; }
    else if (infix === "brace") { hasBarLine = false; leftDelim = "{"; rightDelim = "}"; }
    else if (infix === "brack") { hasBarLine = false; leftDelim = "["; rightDelim = "]"; }
    else if (infix.endsWith("withdelims")) {
      hasBarLine = infix === "overwithdelims" || infix === "abovewithdelims";
      leftDelim = this.parseDelimiter();
      rightDelim = this.parseDelimiter();
      if (infix === "abovewithdelims") ruleThickness = this.parseDimension();
    }
    const denominator = this.parseExpression(terminator);
    return { type: "genfrac", mode: this.mode, numerator, denominator, hasBarLine, leftDelim, rightDelim, ruleThickness } as N.ParseNode;
  }

  private isTerminator(t?: Set<string>): boolean {
    const p = this.peek();
    if (p.type === "eof") return true;
    if (p.type === "group_close") return true;
    if (p.type === "align") return true; // & handled by caller
    if (p.type === "sup" || p.type === "sub") return true; // handled by parseSupSub on base
    if (t && t.has(p.value)) return true;
    // \end, \right, \middle terminators handled via commands
    if (p.type === "command" && (p.value === "right" || p.value === "middle" || p.value === "end")) return true;
    if (p.type === "end") return true;
    return false;
  }

  private parseUnary(): N.ParseNode | null {
    const t = this.peek();
    if (t.type === "space") {
      this.next();
      if (this.mode === "text") return { type: "text", mode: "text", text: t.value };
      return { type: "spacing", mode: this.mode, width: 0 };
    }
    if (t.type === "group_open") {
      this.next();
      const inner = this.parseExpression();
      this.expect("group_close");
      // apply sup/sub if present
      return this.parseSupSub({ type: "group", mode: this.mode, body: inner } as any);
    }
    if (t.type === "text" && t.value === "#" && this.peek(1)?.type === "text" && /[1-9]/.test(this.peek(1)!.value)) {
      this.next(); // #
      const idxTok = this.next();
      return { type: "macroparam", mode: this.mode, index: idxTok.value } as N.ParseNode;
    }
    if (t.type === "text") {
      const ch = t.value;
      this.next();
      const atomType = this.mode === "text" ? "text" :
        "+-*".includes(ch) ? "bin" :
        "=<>".includes(ch) ? "rel" :
        "([{".includes(ch) ? "open" :
        ")]}".includes(ch) ? "close" :
        ",;".includes(ch) ? "punct" : "mathord";
      const node: N.ParseNode = { type: atomType, mode: this.mode, text: ch };
      return this.parseSupSub(node);
    }
    if (t.type === "command") {
      return this.parseCommand();
    }
    if (t.type === "begin") {
      return this.parseEnvironment();
    }
    if (t.type === "sup") {
      // dangling sup
      this.next();
      const body = this.parseSupSubBody();
      return { type: "supsub", mode: this.mode, sup: body } as N.ParseNode;
    }
    if (t.type === "sub") {
      this.next();
      const body = this.parseSupSubBody();
      return { type: "supsub", mode: this.mode, sub: body } as N.ParseNode;
    }
    // skip unknown
    this.next();
    return null;
  }

  private parseCommand(): N.ParseNode | null {
    const t = this.next(); // command token
    return this.parseCommandInner(t.value);
  }

  private parseCommandInner(name: string): N.ParseNode | null {

    // user-defined macros shadow builtins
    if (name !== "def" && name !== "newcommand" && name !== "renewcommand" && name !== "providecommand" && name !== "gdef" && name !== "xdef" && this.macros[name]) {
      if (this.expanded++ >= (this.options.maxExpand ?? 1000)) throw new ParseError("Max expansion exceeded");
      const macro = this.macros[name]!;
      const args: N.Expression[] = [];
      for (let i = 0; i < macro.params; i++) {
        const arg = this.parseGroupOrAtom();
        args.push(Array.isArray(arg) ? arg : [arg]);
      }
      const expanded = this.expandMacro(macro.body, args);
      return this.parseSupSub({ type: "group", mode: this.mode, body: expanded } as N.ParseNode);
    }

    // macro expansion (options)
    if (this.options.macros) {
      const bs = String.fromCharCode(92);
      const macroBody = this.options.macros[name] || this.options.macros[bs + name];
      if (macroBody) {
        if (this.expanded++ > (this.options.maxExpand ?? 1000)) throw new ParseError("Max expansion exceeded");
        const expanded = String(macroBody);
        const p = new Parser(expanded, this.mode, { ...this.options, macros: undefined });
        const nodes = p.parse();
        return this.parseSupSub({ type: "macro", mode: this.mode, body: nodes } as any);
      }
    }

    // macro definitions: \\def, \\newcommand, ...
    if (name === "def" || name === "newcommand" || name === "renewcommand" || name === "providecommand") {
      let macroName = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        macroName = inner.map(n => (n as any).text ?? "").join("").replace(/^\\/, "");
      } else if (this.peek().type === "command") {
        macroName = this.next().value;
      }
      // parameter spec
      let params = 0;
      while (this.peek().type === "text" && this.peek().value === "#") {
        this.next();
        const d = this.next();
        params = Math.max(params, parseInt(d.value, 10) || 0);
      }
      if (this.peek().type === "text" && this.peek().value === "[") {
        this.next();
        const numStr = this.peek().type === "text" ? this.next().value : "";
        params = parseInt(numStr, 10) || 0;
        if (this.peek().type === "text" && this.peek().value === "]") this.next();
      }
      let body: N.Expression = [];
      if (this.peek().type === "group_open") {
        this.next();
        body = this.parseExpression();
        this.expect("group_close");
      }
      if (macroName) {
        if (name === "providecommand" && this.macros[macroName]) {
          // keep existing
        } else {
          this.macros[macroName] = { params, body };
          // TeX count register style: \renewcommand{\arraystretch}{1.5}
          if (macroName === "arraystretch") {
            const v = parseFloat(body.map(n => (n as any).text ?? "").join(""));
            if (!isNaN(v) && v > 0) this.options.arraystretch = v;
          }
        }
      }
      return null;
    }

    // \gdef, \xdef — global definitions persist across expressions
    if (name === "gdef" || name === "xdef") {
      let macroName = "";
      if (this.peek().type === "command") macroName = this.next().value;
      else if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        macroName = inner.map(n => (n as any).text ?? "").join("").replace(/^\\/, "");
      }
      let params = 0;
      while (this.peek().type === "text" && this.peek().value === "#") {
        this.next();
        const d = this.next();
        params = Math.max(params, parseInt(d.value, 10) || 0);
      }
      let body: N.Expression = [];
      if (this.peek().type === "group_open") {
        this.next();
        body = this.parseExpression();
        this.expect("group_close");
      }
      if (macroName) {
        this.macros[macroName] = { params, body };
        // persist as source text for later expressions
        if (!this.options.macros) this.options.macros = {};
        this.options.macros[macroName] = body.map(n => (n as any).text ?? "").join("");
      }
      return null;
    }

    // \global prefix: \global\def\foo{...} / \global\gdef...
    if (name === "global") {
      const nx = this.peek();
      if (nx.type === "command") {
        this.next();
        return this.parseCommandInner(nx.value);
      }
      return null;
    }

    // \relax, \noexpand — no-ops in math rendering
    if (name === "relax" || name === "noexpand") {
      return null;
    }

    // begin/end handled separately
    if (name === "begin") {
      // \begin{env}
      const envTok = this.peek();
      // expect group_open
      // actually begin token already consumed as command; need {env}
      let envName = "";
      if (this.peek().type === "group_open") {
        this.next();
        envName = this.parseExpression().map(n => (n as any).text ?? "").join("");
        this.expect("group_close");
      }
      return this.parseEnvironmentByName(envName);
    }
    if (name === "end") {
      // shouldn't happen at top
      return null;
    }

    // left/right/middle — \left...\right becomes a single leftright node
    if (name === "left") {
      const delim = this.parseDelimiter();
      const inner: N.Expression = [];
      // tallness estimated after parsing; placeholder size 1.2
      const sizeEst = 1.2;
      while (true) {
        if (this.isTerminator() && !(this.peek().type === "command" && this.peek().value === "middle")) break;
        if (this.peek().type === "command" && this.peek().value === "middle") {
          this.next();
          const md = this.parseDelimiter();
          inner.push({ type: "middle", mode: this.mode, delim: md, size: sizeEst } as N.ParseNode);
          continue;
        }
        const n = this.parseUnary();
        if (n) inner.push(n);
      }
      const tall = countTall(inner);
      const size = 1 + 0.12 * Math.min(tall, 8);
      this.expect("command", "right");
      const rightDelim = this.parseDelimiter();
      return this.parseSupSub({ type: "leftright", mode: this.mode, left: delim, right: rightDelim, body: inner, size } as N.ParseNode);
    }
    if (name === "right") {
      const d = this.parseDelimiter();
      return { type: "right", mode: this.mode, delim: d } as N.ParseNode;
    }
    if (name === "middle") {
      const d = this.parseDelimiter();
      return { type: "middle", mode: this.mode, delim: d } as N.ParseNode;
    }

    // fractions
    if (name === "frac" || name === "dfrac" || name === "tfrac" || name === "cfrac") {
      const num = this.parseGroupOrAtom();
      const den = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "genfrac", mode: this.mode, numerator: num, denominator: den, hasBarLine: true, leftDelim: null, rightDelim: null, size: name === "dfrac" ? "display" : name === "tfrac" ? "text" : undefined } as N.ParseNode);
    }
    if (name === "binom" || name === "dbinom" || name === "tbinom") {
      const num = this.parseGroupOrAtom();
      const den = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "binom", mode: this.mode, numerator: num, denominator: den } as N.ParseNode);
    }

    // sqrt
    if (name === "sqrt") {
      let index: N.Expression | undefined;
      if (this.peek().type === "group_open") {
        // optional index in brackets? KaTeX uses \sqrt[3]{x}; handle [ ]
        // We'll handle bracket via group_open of '['? Our lexer doesn't special-case brackets. Treat '[' as text.
      }
      // handle \sqrt[...]
      if (this.peek().type === "text" && this.peek().value === "[") {
        this.next();
        index = this.parseExpression(new Set(["]"]));
        if (this.peek().type === "text" && this.peek().value === "]") this.next();
      }
      const body = this.parseGroupOrAtom();
      const node: N.ParseNode = { type: "sqrt", mode: this.mode, body, index } as N.ParseNode;
      // \leftroot / \uproot shifts pending for this root (mu = 1/18 em)
      if (this.rootLeftShift !== undefined) { (node as any).leftroot = this.rootLeftShift; this.rootLeftShift = undefined; }
      if (this.rootUpShift !== undefined) { (node as any).uproot = this.rootUpShift; this.rootUpShift = undefined; }
      return this.parseSupSub(node);
    }

    // accents
    if (accents[name]) {
      const base = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "accent", mode: this.mode, label: name, base } as N.ParseNode);
    }
    if (name === "overrightarrow" || name === "overleftarrow" || name === "overleftrightarrow" ||
        name === "widehat" || name === "widetilde" || name === "overparen" || name === "underparen" ||
        name === "underleftrightarrow" || name === "overleftharpoon" || name === "overrightharpoon" ||
        name === "overgroup" || name === "undergroup" || name === "Overrightarrow" ||
        name === "overbracket" || name === "underbracket" || name === "overlinesegment" ||
        name === "underlinesegment" || name === "widecheck" || name === "utilde" ||
        name === "mathring" || name === "dddot" || name === "ddddot" || name === "textcircled") {
      const base = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "accent", mode: this.mode, label: name, base } as N.ParseNode);
    }
    if (name === "overline" || name === "bar") {
      const base = this.parseGroupOrAtom();
      if (name === "overline") return this.parseSupSub({ type: "overline", mode: this.mode, body: Array.isArray(base) ? base : [base] } as N.ParseNode);
      return this.parseSupSub({ type: "accent", mode: this.mode, label: "bar", base } as N.ParseNode);
    }
    if (name === "underline") {
      const base = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "underline", mode: this.mode, body: Array.isArray(base) ? base : [base] } as N.ParseNode);
    }
    if (name === "overbrace") {
      const base = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "overbrace", mode: this.mode, body: Array.isArray(base) ? base : [base] } as N.ParseNode);
    }
    if (name === "underbrace") {
      const base = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "underbrace", mode: this.mode, body: Array.isArray(base) ? base : [base] } as N.ParseNode);
    }
    if (name === "vec" || name === "hat" || name === "tilde" || name === "dot" || name === "ddot" || name === "check" || name === "breve" || name === "acute" || name === "grave") {
      const base = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "accent", mode: this.mode, label: name, base } as N.ParseNode);
    }

    // phantom
    if (name === "phantom" || name === "vphantom" || name === "hphantom") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "phantom", mode: this.mode, body: Array.isArray(body) ? body : [body], vphantom: name === "vphantom", hphantom: name === "hphantom" } as N.ParseNode);
    }

    // sizing
    if (sizeCommands[name] !== undefined) {
      const body = this.parseExpression();
      return this.parseSupSub({ type: "sizing", mode: this.mode, size: name, body } as N.ParseNode);
    }

    if (name === "pmb" || name === "boldsymbol" || name === "bm") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "styling", mode: this.mode, style: "mathbf", body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }
    // font styling
    if (fontCommands[name]) {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "styling", mode: this.mode, style: fontCommands[name], body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // spacing commands
    const spacingMap: Record<string, number> = {
      ",": 0.1667, ":": 0.2222, ";": 0.2778, "!": -0.1667,
      quad: 1, qquad: 2, " ": 0.5,
    };
    if (spacingMap[name] !== undefined || name === "hspace" || name === "mspace" || name === "kern" || name === "mkern" || name === "hfill" || name === "hfil" || name === "hfilll") {
      if (name === "hspace" || name === "mspace") {
        // parse dimension argument
        const dim = this.parseDimension();
        return this.parseSupSub({ type: "spacing", mode: this.mode, width: dim } as N.ParseNode);
      }
      if (name === "kern" || name === "mkern") {
        const dim = this.parseDimension();
        return this.parseSupSub({ type: "kern", mode: this.mode, dimension: dim } as N.ParseNode);
      }
      if (name === "hfill" || name === "hfil" || name === "hfilll") {
        return this.parseSupSub({ type: "spacing", mode: this.mode, width: Infinity } as N.ParseNode);
      }
      const w = spacingMap[name] ?? 0;
      return this.parseSupSub({ type: "spacing", mode: this.mode, width: w } as N.ParseNode);
    }

    // big ops
    if (bigOps[name]) {
      const node = { type: "operator", mode: this.mode, text: bigOps[name], big: true, name } as N.ParseNode;
      return this.parseSupSub(node);
    }

    // greek
    if (greekLower[name]) {
      const node = { type: "mathord", mode: this.mode, text: greekLower[name] } as N.ParseNode;
      return this.parseSupSub(node);
    }
    if (greekUpper[name]) {
      const node = { type: "mathord", mode: this.mode, text: greekUpper[name] } as N.ParseNode;
      return this.parseSupSub(node);
    }

    // relations
    if (relations[name]) {
      const node = { type: "rel", mode: this.mode, text: relations[name] } as N.ParseNode;
      return this.parseSupSub(node);
    }
    // bin ops
    if (binOps[name]) {
      const node = { type: "bin", mode: this.mode, text: binOps[name] } as N.ParseNode;
      return this.parseSupSub(node);
    }
    // delimiters
    if (delimiters[name]) {
      const node = { type: "open", mode: this.mode, text: delimiters[name] } as N.ParseNode; // treat generically
      return this.parseSupSub(node);
    }
    // arrows
    if (arrows[name]) {
      const node = { type: "rel", mode: this.mode, text: arrows[name] } as N.ParseNode;
      return this.parseSupSub(node);
    }
    // misc
    if (misc[name]) {
      const node = { type: "mathord", mode: this.mode, text: misc[name] } as N.ParseNode;
      return this.parseSupSub(node);
    }

    // math operators (sin, cos, etc.)
    if (mathOperators.includes(name)) {
      const node = { type: "operator", mode: this.mode, text: name, limits: name === "sum" || name === "prod" || name === "int" } as N.ParseNode;
      // attach following expression? operators just render name; sup/sub handled by parseSupSub
      return this.parseSupSub(node);
    }

    // \text, \mathrm etc handled; \mbox, \hbox
    if (name === "text" || name === "mbox" || name === "hbox") {
      let body: N.Expression = [];
      if (this.peek().type === "group_open") {
        this.next();
        // parse as text mode
        const prevMode = this.mode;
        this.mode = "text";
        body = this.parseExpression();
        this.mode = prevMode;
        this.expect("group_close");
      } else {
        // read next token as text
      }
      return this.parseSupSub({ type: "hbox", mode: this.mode, body } as N.ParseNode);
    }

    // \operatorname
    if (name === "operatorname" || name === "operatorname*" || name === "DeclareMathOperator" || name === "DeclareMathOperator*") {
      let txt = "";
      if (this.peek().type === "group_open") {
        this.next();
        const prevMode = this.mode;
        this.mode = "text";
        const inner = this.parseExpression();
        this.mode = prevMode;
        this.expect("group_close");
        txt = inner.map(n => (n as any).text ?? "").join("");
      }
      return this.parseSupSub({ type: "operatorname", mode: this.mode, name: txt } as N.ParseNode);
    }

    // \color
    if (name === "color" || name === "textcolor") {
      // \color{red}{...} or \color red
      let color = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        color = inner.map(n => (n as any).text ?? "").join("");
      } else {
        // single token
        const tk = this.next();
        color = tk.value;
      }
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "color", mode: this.mode, color, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // \boxed
    if (name === "includegraphics") {
      let opts = "";
      if (this.peek().type === "text" && this.peek().value === "[") {
        this.next();
        const inner = this.parseExpression(new Set(["]"]));
        if (this.peek().type === "text" && this.peek().value === "]") this.next();
        opts = inner.map(n => (n as any).text ?? "").join("");
      }
      let src = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        src = inner.map(n => (n as any).text ?? "").join("");
      }
      if (!this.isTrusted({ command: name, src })) {
        return this.parseSupSub({ type: "group", mode: this.mode, body: [{ type: "mathord", mode: this.mode, text: "" } as N.ParseNode] } as N.ParseNode);
      }
      return this.parseSupSub({ type: "includegraphics", mode: this.mode, src, opts, imgOpts: parseGraphicsOpts(opts) } as N.ParseNode);
    }
    if (name === "colorbox") {
      let color = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        color = inner.map(n => (n as any).text ?? "").join("");
      }
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "colorbox", mode: this.mode, color, body } as N.ParseNode);
    }
    if (name === "boxed" || name === "fbox" || name === "framebox") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "boxed", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // \rule{w}{h}
    if (name === "rule") {
      const w = this.parseDimension();
      const h = this.parseDimension();
      let shift = 0;
      // optional [shift]
      return this.parseSupSub({ type: "rule", mode: this.mode, width: w, height: h, shift } as N.ParseNode);
    }

    // \not
    if (name === "cancelto") {
      const top = this.parseGroupOrAtom();
      const body = this.parseGroupOrAtom();
      const t = Array.isArray(top) ? top : [top];
      const b = Array.isArray(body) ? body : [body];
      const cancelNode = { type: "cancel", mode: this.mode, body: b } as N.ParseNode;
      return this.parseSupSub({ type: "supsub", mode: this.mode, base: cancelNode, sup: t } as N.ParseNode);
    }
    if (name === "enclose") {
      let notation = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        notation = inner.map(n => (n as any).text ?? "").join("");
      }
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      return this.parseSupSub({ type: "enclose", mode: this.mode, notation, body: b } as any);
    }
    if (name === "not") {
      const base = this.parseGroupOrAtom();
      const b = Array.isArray(base) ? base[0]! : base;
      return this.parseSupSub({ type: "not", mode: this.mode, body: b } as N.ParseNode);
    }

    // \cancel
    if (name === "cancel" || name === "bcancel" || name === "xcancel") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "cancel", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // \binom handled; \choose
    // \pmod, \mod, \bmod, \pod
    if (name === "pmod" || name === "mod" || name === "bmod" || name === "pod") {
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      let lead = " mod ";
      let tail: N.ParseNode | null = null;
      if (name === "pmod") { lead = " (mod "; tail = { type: "mathord", mode: this.mode, text: ")" } as N.ParseNode; }
      else if (name === "pod") { lead = " ("; tail = { type: "mathord", mode: this.mode, text: ")" } as N.ParseNode; }
      const bodyNodes: N.Expression = tail ? [...b, tail] : b;
      return this.parseSupSub({ type: "operatorname", mode: this.mode, name: lead, body: bodyNodes } as any);
    }

    // \leftroot, \uproot — root index positioning for the next \sqrt
    if (name === "leftroot" || name === "uproot") {
      const amt = this.parseDimension();
      if (name === "leftroot") this.rootLeftShift = amt;
      else this.rootUpShift = amt;
      return null;
    }

    // \multicolumn{N}{align}{body} within array environments
    if (name === "multicolumn") {
      const n = this.parseGroupOrAtom();
      const span = parseInt((Array.isArray(n) ? n : [n]).map(x => (x as any).text ?? "").join(""), 10) || 1;
      let align = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        align = inner.map(x => (x as any).text ?? "").join("").replace(/\s/g, "");
      }
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      return this.parseSupSub({ type: "multicolumn", mode: this.mode, span, align, body: b } as N.ParseNode);
    }

    // \multirow{N}{width}{body} within array environments
    if (name === "multirow") {
      const n = this.parseGroupOrAtom();
      const rows = parseInt((Array.isArray(n) ? n : [n]).map(x => (x as any).text ?? "").join(""), 10) || 1;
      // optional width argument — consume and ignore
      if (this.peek().type === "group_open") {
        this.next();
        this.parseExpression();
        this.expect("group_close");
      }
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      return this.parseSupSub({ type: "multirow", mode: this.mode, rows, body: b } as N.ParseNode);
    }

    // cr / line break
    if (name === "cr" || name === "\\" || name === "newline") {
      return { type: "cr", mode: this.mode } as N.ParseNode;
    }

    // vcenter
    if (name === "vcenter") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "vcenter", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // smash
    if (name === "smash") {
      let part: "t" | "b" | undefined;
      if (this.peek().type === "text" && this.peek().value === "[") {
        this.next();
        const p = this.next();
        if (p.value === "t" || p.value === "b") part = p.value;
        if (this.peek().type === "text" && this.peek().value === "]") this.next();
      }
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "smash", mode: this.mode, part, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // lap
    if (name === "llap" || name === "rlap" || name === "clap") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "lap", mode: this.mode, side: name[0] as "l" | "r" | "c", body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // reflectbox
    if (name === "reflectbox") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "reflectbox", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // \tag
    if (name === "tag" || name === "tag*") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "tag", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }

    // \label{id} / \ref{id} / \eqref{id}: resolved to equation numbers by the renderer
    if (name === "label" || name === "ref" || name === "eqref") {
      const arg = this.parseGroupOrAtom();
      const id = exprToSource(arg).trim();
      return name === "label"
        ? { type: "label", mode: this.mode, id } as N.ParseNode
        : { type: "ref", mode: this.mode, id, eqref: name === "eqref" } as N.ParseNode;
    }

    // \limits, \nolimits, \displaylimits: placement flags, no output
    if (name === "limits" || name === "nolimits" || name === "displaylimits") {
      return null;
    }

    // \nonumber, \notag: suppress numbering, no output
    if (name === "nonumber" || name === "notag") {
      return null;
    }

    // \@ifstar{yes}{no}: pick a branch depending on a following *
    if (name === "@ifstar") {
      const yes = this.parseGroupOrAtom();
      const no = this.parseGroupOrAtom();
      const star = this.peek().type === "text" && this.peek().value === "*";
      if (star) this.next();
      return this.parseSupSub({ type: "group", mode: this.mode, body: star ? yes : no } as N.ParseNode);
    }

    // \@ifnextchar{char}{yes}{no}
    if (name === "@ifnextchar") {
      const target = exprToSource(this.parseGroupOrAtom()).trim();
      const yes = this.parseGroupOrAtom();
      const no = this.parseGroupOrAtom();
      let k = 0;
      while (this.peek(k).type === "space") k++;
      const matches = this.peek(k).value === target;
      if (matches) for (let j = 0; j <= k; j++) this.next();
      return this.parseSupSub({ type: "group", mode: this.mode, body: matches ? yes : no } as N.ParseNode);
    }

    // \expandafter\A\B: expand \B first; a macro \A then reads that expansion
    if (name === "expandafter") {
      const aTok = this.peek(0);
      const bTok = this.peek(1);
      if (bTok.type !== "command") return this.parseUnary();
      const first = this.tokens[this.i]!;
      this.tokens.splice(this.i, 1); // hide \A while \B expands
      const expanded = [this.parseUnary()].filter((n): n is N.ParseNode => n !== null);
      if (aTok.type === "command" && this.macros[aTok.value]) {
        this.next(); // consume \A
        const macro = this.macros[aTok.value]!;
        const args: N.Expression[] = [expanded];
        while (args.length < macro.params) args.push(this.parseGroupOrAtom());
        return this.parseSupSub({ type: "group", mode: this.mode, body: this.expandMacro(macro.body, args) } as N.ParseNode);
      }
      this.tokens.splice(this.i, 0, first); // put \A back in front of what follows
      const a = this.parseUnary();
      return this.parseSupSub({ type: "group", mode: this.mode, body: [...(a ? [a] : []), ...expanded] } as N.ParseNode);
    }

    if (name === "sideset") {
      // \sideset{_a^b}{_c^d}base — scripts on both sides of the base
      const left = this.parseScriptPair();
      const right = this.parseScriptPair();
      const base = this.parseUnary();
      if (!base) return null;
      return { type: "sideset", mode: this.mode, left, right, base } as N.ParseNode;
    }
    if (name === "overset" || name === "underset") {
      const top = this.parseGroupOrAtom();
      const base = this.parseGroupOrAtom();
      const t = Array.isArray(top) ? top : [top];
      const b = Array.isArray(base) ? base : [base];
      if (name === "overset") {
        return this.parseSupSub({ type: "accent", mode: this.mode, label: "overset", base: { type: "group", mode: this.mode, body: b }, top: t } as N.ParseNode);
      }
      return this.parseSupSub({ type: "accent", mode: this.mode, label: "underset", base: { type: "group", mode: this.mode, body: b }, bottom: t } as N.ParseNode);
    }
    if (name === "underleftrightarrow" || name === "overleftharpoon" || name === "overrightharpoon" || name === "overleftarrow" ) {
      const base = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "accent", mode: this.mode, label: name, base } as N.ParseNode);
    }
    if (name === "mathop" || name === "mathbin" || name === "mathrel" || name === "mathopen" || name === "mathclose" || name === "mathpunct" || name === "mathinner" || name === "mathord") {
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      const atomType = name === "mathop" ? "operator"
        : name === "mathbin" ? "bin"
        : name === "mathrel" ? "rel"
        : name === "mathopen" ? "open"
        : name === "mathclose" ? "close"
        : name === "mathpunct" ? "punct"
        : name === "mathinner" ? "inner"
        : "mathord";
      return this.parseSupSub({ type: atomType, mode: this.mode, text: "", body: b } as N.ParseNode);
    }
    if (name === "href") {
      // \href{url}{content}
      let url = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        url = inner.map(n => (n as any).text ?? "").join("");
      }
      const body = this.parseGroupOrAtom();
      if (!this.isTrusted({ command: name, url })) {
        return this.parseSupSub({ type: "group", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
      }
      return this.parseSupSub({ type: "href", mode: this.mode, href: url, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }
    if (name === "htmlClass" || name === "htmlId" || name === "htmlStyle" || name === "htmlData") {
      // consume class/id/style arg
      let arg = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        arg = inner.map(n => (n as any).text ?? "").join("");
      }
      const body = this.parseGroupOrAtom();
      if (!this.isTrusted({ command: name, arg })) {
        return this.parseSupSub({ type: "group", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
      }
      return this.parseSupSub({ type: "html", mode: this.mode, html: "", meta: { kind: name, arg }, body: Array.isArray(body) ? body : [body] } as any);
    }
    if (name === "strut") {
      return this.parseSupSub({ type: "rule", mode: this.mode, width: 0, height: 0.75, shift: -0.25 } as N.ParseNode);
    }
    if (name === "raisebox") {
      const amt = this.parseDimension();
      let height: number | undefined;
      let depth: number | undefined;
      // optional [height]
      if (this.peek().type === "text" && this.peek().value === "[") {
        this.next();
        const inner = this.parseExpression(new Set(["]"]));
        if (this.peek().type === "text" && this.peek().value === "]") this.next();
        height = parseFloat(inner.map(n => (n as any).text ?? "").join("")) || undefined;
      }
      // optional [depth]
      if (this.peek().type === "text" && this.peek().value === "[") {
        this.next();
        const inner = this.parseExpression(new Set(["]"]));
        if (this.peek().type === "text" && this.peek().value === "]") this.next();
        depth = parseFloat(inner.map(n => (n as any).text ?? "").join("")) || undefined;
      }
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "raisebox", mode: this.mode, amount: amt, height, depth, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }
    if (name === "mathchoice") {
      const d = this.parseGroupOrAtom();
      const t = this.parseGroupOrAtom();
      const sc = this.parseGroupOrAtom();
      const scs = this.parseGroupOrAtom();
      // Default to display style (first)
      const dd = Array.isArray(d) ? d : [d];
      return this.parseSupSub({ type: "group", mode: this.mode, body: dd } as N.ParseNode);
    }
    if (name === "mathpalette") {
      // \mathpalette{fn}{arg}: consume fn and arg, render arg
      this.parseGroupOrAtom();
      const arg = this.parseGroupOrAtom();
      const a = Array.isArray(arg) ? arg : [arg];
      return this.parseSupSub({ type: "group", mode: this.mode, body: a } as N.ParseNode);
    }
    if (name === "subarray") {
      // handled as environment already; if invoked as command, parse group
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      return this.parseSupSub({ type: "environment", mode: this.mode, envName: "subarray", body: [b] } as N.ParseNode);
    }
    if (name === "includegraphics") {
      // handled earlier with trust + option parsing
      return null;
    }
    if (name === "reflectbox") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "reflectbox", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }
    if (name === "llap" || name === "rlap" || name === "clap") {
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      return this.parseSupSub({ type: "lap", mode: this.mode, side: name[0] as "l" | "r" | "c", body: b } as N.ParseNode);
    }
    // \def\name{...} / \newcommand{\name}{...}
    if (name === "def" || name === "newcommand" || name === "renewcommand" || name === "providecommand") {
      let cmdName = "";
      if (name === "def") {
        // \def\foo#1{...}
        if (this.peek().type === "command") { cmdName = this.next().value; }
      } else {
        if (this.peek().type === "group_open") {
          this.next();
          const inner = this.parseExpression();
          this.expect("group_close");
          cmdName = inner.map(n => (n as any).text ?? "").join("").replace(/^\\/, "");
        }
      }
      // skip optional arg count [n]
      if (this.peek().type === "text" && this.peek().value === "[") {
        this.next();
        this.parseExpression(new Set(["]"]));
        if (this.peek().type === "text" && this.peek().value === "]") this.next();
      }
      // parse body
      let body: N.Expression = [];
      if (this.peek().type === "group_open") {
        this.next();
        body = this.parseExpression();
        this.expect("group_close");
      }
      // register macro (naive: store as string)
      if (cmdName) {
        if (!this.options.macros) this.options.macros = {};
        this.options.macros[cmdName] = body.map(n => (n as any).text ?? "").join("");
      }
      return null;
    }
    if (name === "pod") {
      const body = this.parseGroupOrAtom();
      const b = Array.isArray(body) ? body : [body];
      // render as "( ... )"
      return this.parseSupSub({ type: "genfrac", mode: this.mode, numerator: b, denominator: [], hasBarLine: false, leftDelim: "(", rightDelim: ")" } as N.ParseNode);
    }
    if (name === "fcolorbox") {
      let border = "", bg = "";
      if (this.peek().type === "group_open") { this.next(); const i = this.parseExpression(); this.expect("group_close"); border = i.map(n => (n as any).text ?? "").join(""); }
      if (this.peek().type === "group_open") { this.next(); const i = this.parseExpression(); this.expect("group_close"); bg = i.map(n => (n as any).text ?? "").join(""); }
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "fcolorbox", mode: this.mode, border, bg, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }
    if (name === "sout") {
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "sout", mode: this.mode, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }
    if (name === "colorbox") {
      let color = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        color = inner.map(n => (n as any).text ?? "").join("");
      }
      const body = this.parseGroupOrAtom();
      return this.parseSupSub({ type: "colorbox", mode: this.mode, color, body: Array.isArray(body) ? body : [body] } as N.ParseNode);
    }
    // \\ce (mhchem-ish basic)
    if (name === "ce" || name === "cee" || name === "pu") {
      let raw = "";
      if (this.peek().type === "group_open") {
        const start = this.i;
        this.next();
        this.parseExpression();
        this.expect("group_close");
        raw = this.tokens.slice(start + 1, this.i - 1).map(t =>
          t.raw ?? (t.type === "group_open" ? "{" : t.type === "group_close" ? "}" : t.type === "sup" ? "^" : t.type === "sub" ? "_" : t.type === "align" ? "&" : t.value)).join("");
      }
      const transformed = raw
        .replace(/<=>>/g, "\\dblrightleftarrows ")
        .replace(/<=>/g, "\\rightleftarrows ")
        .replace(/<->/g, "\\leftrightarrow ")
        .replace(/<~>/g, "\\leftrightsquiggarrow ")
        .replace(/~>/g, "\\rightsquigarrow ")
        .replace(/<~/g, "\\leftsquigarrow ")
        .replace(/->/g, "\\rightarrow ")
        .replace(/<-/g, "\\leftarrow ")
        .replace(/=>/g, "\\Rightarrow ")
        // explicit bonds written as {-} {=} {#} {~}
        .replace(/\{-\}/g, "-")
        .replace(/\{=\}/g, "=")
        .replace(/\{#\}/g, "\\equiv ")
        .replace(/\{~\}/g, "\\sim ")
        .replace(/([A-Za-z)\]])(\d+)/g, "$1_{$2}");
      const p = new Parser(transformed || raw, this.mode, { ...this.options, macros: undefined });
      const nodes = p.parse();
      return this.parseSupSub({ type: "styling", mode: this.mode, style: "mathrm", body: nodes } as N.ParseNode);
    }

    // user-defined macro invocation
    if (this.macros[name]) {
      const macro = this.macros[name]!;
      const args: N.Expression[] = [];
      for (let i = 0; i < macro.params; i++) {
        const arg = this.parseGroupOrAtom();
        args.push(Array.isArray(arg) ? arg : [arg]);
      }
      const expanded = this.expandMacro(macro.body, args);
      return this.parseSupSub({ type: "group", mode: this.mode, body: expanded } as N.ParseNode);
    }

    // default: unknown command -> render as text (or error)
    if (this.options.throwOnError) throw new ParseError("Unknown command: \\" + name);
    return this.parseSupSub({ type: "mathord", mode: this.mode, text: "\\" + name } as N.ParseNode);
  }

  private parseEnvironment(): N.ParseNode | null {
    // \begin{env} already? Actually begin token
    if (this.peek().type === "begin") {
      const envName = this.next().value;
      return this.parseEnvironmentByName(envName);
    }
    return null;
  }

  private parseEnvironmentByName(envName: string): N.ParseNode | null {
    // parse body until \end{envName}
    if (envName === "array") {
      // \begin{array}{cols} ... \end{array}
      let colAlign = "";
      if (this.peek().type === "group_open") {
        this.next();
        const inner = this.parseExpression();
        this.expect("group_close");
        colAlign = inner.map(n => (n as any).text ?? "").join("").replace(/\s/g, "");
      }
      const rows = this.parseArrayRows(envName);
      return { type: "array", mode: this.mode, envName, body: rows, colAlign: colAlign.split(""), arraystretch: this.options.arraystretch } as N.ParseNode;
    }
    const baseEnv = envName.replace(/\*$/, "");
    if (baseEnv === "matrix" || baseEnv === "pmatrix" || baseEnv === "bmatrix" || baseEnv === "vmatrix" || baseEnv === "Vmatrix" || baseEnv === "Bmatrix" || baseEnv === "smallmatrix") {
      const envNameNorm = baseEnv;
      const rows = this.parseArrayRows(envName);
      const delimMap: Record<string, [string | null, string | null]> = {
        matrix: [null, null], pmatrix: ["(", ")"], bmatrix: ["[", "]"],
        vmatrix: ["|", "|"], Vmatrix: ["‖", "‖"], Bmatrix: ["{", "}"],
        smallmatrix: [null, null],
      };
      const [l, r] = delimMap[envNameNorm] ?? [null, null];
      return { type: "matrix", mode: this.mode, envName: envNameNorm, body: rows, leftDelim: l, rightDelim: r, arraystretch: this.options.arraystretch } as N.ParseNode;
    }
    if (envName === "cases" || envName === "dcases" || envName === "rcases") {
      const rows = this.parseArrayRows(envName);
      return { type: "cases", mode: this.mode, envName, body: rows, ...(envName === "rcases" ? { rightDelim: "}" } : { leftDelim: "{" }), arraystretch: this.options.arraystretch } as N.ParseNode;
    }
    if (envName === "subarray") {
      // \begin{subarray}{c} ... \end{subarray}: optional column alignment
      let colAlign: string[] | undefined;
      if (this.peek().type === "group_open") {
        this.next();
        const spec = this.parseExpression();
        this.expect("group_close");
        colAlign = exprToSource(spec).trim().split("");
      }
      const rows = this.parseArrayRows(envName);
      return { type: "aligned", mode: this.mode, envName, body: rows, colAlign } as N.ParseNode;
    }
    if (envName === "aligned" || envName === "gathered" || envName === "align" || envName === "align*" || envName === "eqnarray" || envName === "split" || envName === "flalign" || envName === "flalign*" || envName === "multline" || envName === "subarray" || envName === "multline*" || envName === "equation" || envName === "equation*" || envName === "gather" || envName === "gather*") {
      const rows = this.parseArrayRows(envName);
      return { type: "aligned", mode: this.mode, envName, body: rows, arraystretch: this.options.arraystretch } as N.ParseNode;
    }
    if (envName === "CD" || envName === "cd") {
      return { type: "cd", mode: this.mode, envName, body: this.parseCdRows(envName) } as N.ParseNode;
    }
    // generic environment: parse until \end
    const body: N.Expression = this.parseExpressionUntilEnd(envName);
    return { type: "environment", mode: this.mode, envName, body: [body] } as N.ParseNode;
  }

  /** Parse {_a^b} into its scripts. */
  private parseScriptPair(): { sub?: N.Expression; sup?: N.Expression } {
    const out: { sub?: N.Expression; sup?: N.Expression } = {};
    while (this.peek().type === "space") this.next();
    if (this.peek().type !== "group_open") return out;
    this.next();
    while (this.peek().type === "sub" || this.peek().type === "sup") {
      const kind = this.next().type;
      const arg = this.parseGroupOrAtom();
      if (kind === "sub") out.sub = arg; else out.sup = arg;
    }
    this.expect("group_close");
    return out;
  }

  private cdArrowNode(dir: string, labels: N.Expression[]): N.ParseNode {
    const kind = dir.includes(">") ? "right" : dir.includes("<") ? "left"
      : dir.includes("V") ? "down" : dir.includes("A") ? "up"
      : dir.includes("=") ? "eq" : dir.includes("|") ? "veq" : "empty";
    const vertical = kind === "down" || kind === "up" || kind === "veq";
    return {
      type: "cdArrow",
      mode: this.mode,
      kind,
      labelAbove: vertical ? undefined : labels[0] ?? [],
      labelBelow: vertical ? undefined : labels[1] ?? [],
      labelLeft: vertical ? labels[0] ?? [] : undefined,
      labelRight: vertical ? labels[1] ?? [] : undefined,
    } as N.ParseNode;
  }

  /**
   * amscd-style CD rows: `@`-arrows separate the cells, `\\` ends a row.
   * Arrow syntax: @>>> @<<< @VVV @AAA @= @| @. with up to two {label} groups.
   */
  private parseCdRows(envName: string): N.ParseNode[][] {
    const rows: N.ParseNode[][] = [];
    let row: N.ParseNode[] = [];
    let cell: N.Expression = [];
    const flushCell = () => {
      if (cell.length) row.push({ type: "group", mode: this.mode, body: cell } as N.ParseNode);
      cell = [];
    };
    const flushRow = () => { flushCell(); if (row.length) rows.push(row); row = []; };
    while (true) {
      const p = this.peek();
      if (p.type === "end" || p.type === "eof") break;
      if (p.type === "command" && (p.value === "\\" || p.value === "cr" || p.value === "newline")) { this.next(); flushRow(); continue; }
      if (p.type === "align") { this.next(); flushCell(); continue; }
      if (p.type === "text" && p.value === "@") {
        flushCell();
        this.next();
        const labels: N.Expression[] = [];
        let dir = "";
        for (;;) {
          const t = this.peek();
          if (t.type === "text" && /[<>=VA|.]/.test(t.value)) { dir += t.value; this.next(); continue; }
          if (t.type === "group_open") { this.next(); labels.push(this.parseExpression()); this.expect("group_close"); continue; }
          break;
        }
        row.push(this.cdArrowNode(dir, labels));
        continue;
      }
      const n = this.parseUnary();
      if (n) cell.push(n);
    }
    flushRow();
    this.expect("end", envName);
    return rows;
  }

  private parseArrayRows(envName: string): N.Expression[] {
    const rows: N.Expression[] = [];
    let currentRow: N.Expression = [];
    let currentCell: N.Expression = [];
    const flushCell = () => { currentRow.push({ type: "group", mode: this.mode, body: currentCell }); currentCell = []; };
    const flushRow = () => { flushCell(); rows.push(currentRow); currentRow = []; };
    while (true) {
      const p = this.peek();
      if (p.type === "end") break;
      if (p.type === "eof") break;
      if (p.type === "command" && (p.value === "hline" || p.value === "cline" || p.value === "hdashline" || p.value === "cdashline")) {
        this.next();
        if (p.value === "cline" || p.value === "cdashline") { /* consume optional [range] */ if (this.peek().type === "group_open") { this.next(); this.parseExpression(); this.expect("group_close"); } }
        if (currentCell.length || currentRow.length) { flushCell(); rows.push(currentRow); currentRow = []; }
        rows.push([{ type: "hline", mode: this.mode, dashed: p.value === "hdashline" || p.value === "cdashline" } as any]);
        continue;
      }
      if (p.type === "align") { this.next(); flushCell(); continue; }
      // cr handled via command token below
      if (p.type === "command" && (p.value == "\\" || p.value === "cr" || p.value === "newline")) { this.next(); flushRow(); continue; }
      const n = this.parseUnary();
      if (n) currentCell.push(n);
    }
    if (currentCell.length || currentRow.length) flushRow();
    this.expect("end", envName);
    return rows;
  }

  // The lexer produces begin/end tokens directly. But parseCommand also handles \begin. 
  // Need to handle 'end' token type.
  private parseExpressionUntilEnd(envName: string): N.Expression {
    const nodes: N.ParseNode[] = [];
    while (!(this.peek().type === "end" && this.peek().value === envName)) {
      if (this.peek().type === "eof" || this.peek().type === "end") break;
      const n = this.parseUnary();
      if (n) nodes.push(n);
    }
    this.expect("end", envName);
    return nodes;
  }

  private parseGroupOrAtom(): N.Expression {
    while (this.peek().type === "space") this.next();
    if (this.peek().type === "group_open") {
      this.next();
      const old = this.suppressScripts;
      this.suppressScripts = false;
      const inner = this.parseExpression();
      this.suppressScripts = old;
      this.expect("group_close");
      return inner;
    }
    if (this.isTerminator()) throw new ParseError("Expected an argument", this.peek().loc);
    const old = this.suppressScripts;
    this.suppressScripts = true;
    const n = this.parseUnary();
    this.suppressScripts = old;
    return n ? [n] : [];
  }

  private parseSupSubBody(): N.Expression {
    return this.parseGroupOrAtom();
  }

  private parseSupSub(node: N.ParseNode): N.ParseNode {
    if (this.suppressScripts) return node;
    // handle ^ and _ following
    let sup: N.Expression | undefined;
    let sub: N.Expression | undefined;
    while (true) {
      let spaces = 0;
      if (this.mode === "math") while (this.peek(spaces).type === "space") spaces++;
      const token = this.peek(spaces);
      if (token.type !== "sup" && token.type !== "sub") break;
      this.i += spaces;
      if (this.peek().type === "sup") {
        if (sup) throw new ParseError("Double superscript", this.peek().loc);
        this.next();
        const body = this.parseSupSubBody();
        sup = body;
      } else {
        if (sub) throw new ParseError("Double subscript", this.peek().loc);
        this.next();
        const body = this.parseSupSubBody();
        sub = body;
      }
    }
    if (sup || sub) {
      return { type: "supsub", mode: this.mode, base: node, sup, sub } as N.ParseNode;
    }
    return node;
  }

  private parseDelimiter(): string {
    while (this.peek().type === "space") this.next();
    const t = this.peek();
    if (t.type === "text" || t.type === "command") {
      // command like \lbrace
      if (t.type === "command") {
        // map command to delimiter char
        const name = t.value;
        if (delimiters[name]) { this.next(); return delimiters[name]!; }
        if (name === "lbrace") { this.next(); return "{"; }
        if (name === "rbrace") { this.next(); return "}"; }
        if (name === "lbrack") { this.next(); return "["; }
        if (name === "rbrack") { this.next(); return "]"; }
        if (name === "lparen") { this.next(); return "("; }
        if (name === "rparen") { this.next(); return ")"; }
        this.next();
        return t.value;
      }
      this.next();
      return t.value;
    }
    if (t.type === "group_open") {
      // {. (null delimiter)
      this.next();
      // expect . then close
      if (this.peek().type === "text" && this.peek().value === ".") this.next();
      this.expect("group_close");
      return ".";
    }
    this.next();
    return t.value;
  }

  private expandMacro(body: N.Expression, args: N.Expression[]): N.Expression {
    const expandExpr = (expr: N.Expression): N.Expression => {
      const out: N.Expression = [];
      for (const n of expr) {
        if ((n as any)?.type === "macroparam") {
          const idx = (parseInt(String((n as any).index), 10) || 1) - 1;
          const arg = args[idx] ?? [];
        for (const a of arg) out.push(a);
        } else {
          out.push(this.expandNode(n, args));
        }
      }
      return out;
    };
    return expandExpr(body);
  }

  private expandNode(n: any, args: N.Expression[]): any {
    if (Array.isArray(n)) return this.expandMacro(n, args);
    if (!n || typeof n !== "object") return n;
    const out: any = {};
    for (const k of Object.keys(n)) {
      const v = n[k];
      if (Array.isArray(v)) out[k] = this.expandMacro(v, args);
      else if (v && typeof v === "object") out[k] = this.expandNode(v, args);
      else out[k] = v;
    }
    return out;
  }

  private isTrusted(context: { command: string; url?: string; src?: string; arg?: string }): boolean {
    const trust = this.options.trust;
    if (trust === true) return true;
    if (typeof trust === "function") {
      try { return !!trust(context); } catch { return false; }
    }
    return false;
  }

  private parseDimension(): number {
    // parse a dimension like 1em, 2pt, 3px, or a number
    // skip spaces
    while (this.peek().type === "space") this.next();
    if (this.peek().type === "group_open") {
      this.next();
      const inner = this.parseExpression();
      this.expect("group_close");
      const txt = inner.map(n => (n as any).text ?? "").join("");
      return parseFloat(txt) || 0;
    }
    // read tokens until non-dim
    let numStr = "";
    const t = this.peek();
    if (t.type === "text" || t.type === "command") {
      // could be \quad etc; just consume one token
      this.next();
      // try parse numeric from value
      const m = t.value.match(/-?[\d.]+/);
      return m ? parseFloat(m[0]) : 0;
    }
    return 0;
  }
}


const INFIX_FRACTIONS = new Set([
  "over", "atop", "choose", "brace", "brack", "above",
  "overwithdelims", "atopwithdelims", "abovewithdelims",
]);

function parseGraphicsOpts(opts: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const kv of opts.split(",")) {
    const eq = kv.indexOf("=");
    if (eq === -1) continue;
    const key = kv.slice(0, eq).trim();
    const val = kv.slice(eq + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

// reconstruct approximate LaTeX source from parsed nodes (for \ce re-parsing)
function exprToSource(expr: N.Expression): string {
  let out = "";
  for (const n of expr) {
    const t = (n as any).type;
    if (t === "mathord" || t === "text" || t === "bin" || t === "rel" || t === "ord") out += String((n as any).text ?? "");
    else if (t === "spacing") out += " ";
    else if (t === "group" || t === "macro") out += exprToSource(Array.isArray((n as any).body) ? (n as any).body : []);
    else if (t === "supsub") {
      const base = (n as any).base ? exprToSource([(n as any).base]) : "";
      if ((n as any).sub) out += base + "_" + exprToSource((n as any).sub as N.Expression);
      else if ((n as any).sup) out += base + "^" + exprToSource((n as any).sup as N.Expression);
      else out += base;
    }
    // skip unknown node types
  }
  return out;
}

function countTall(expr: N.Expression): number {
  let n = 0;
  for (const node of expr) {
    const t = (node as any).type;
    if (t === "genfrac" || t === "binom" || t === "sqrt" || t === "leftright" || t === "environment" || t === "array" || t === "matrix" || t === "cases" || t === "aligned") n += 2;
    if (t === "supsub") n += 0.5;
    if ((node as any).body && Array.isArray((node as any).body)) n += countTall((node as any).body);
    if ((node as any).numerator) n += countTall((node as any).numerator);
    if ((node as any).denominator) n += countTall((node as any).denominator);
    if ((node as any).base) { try { n += countTall(Array.isArray((node as any).base) ? (node as any).base : [(node as any).base]); } catch {} }
  }
  return n;
}
