// MiniCode — Tokenizer (regex-based, Prism-style) with multi-language grammars

import type { CodeToken, LanguageGrammar, TokenScope } from "./types.js";
import { LANGUAGE_TABLE, LANGUAGE_ALIASES } from "./languages.js";

function makeGrammar(id: string, rules: Array<[TokenScope, RegExp]>, aliases?: string[]): LanguageGrammar {
  const g: LanguageGrammar = { id, rules: rules.map(([scope, pattern]) => ({ scope, pattern })) };
  if (aliases) g.aliases = aliases;
  return g;
}

// Common rule sets
const C_STYLE_COMMENTS: [TokenScope, RegExp][] = [
  ["comment", /\/\/[^\n]*/],
  ["comment", /\/\*[\s\S]*?\*\//],
];
const HASH_COMMENTS: [TokenScope, RegExp][] = [
  ["comment", /#[^\n]*/],
];
const STRINGS_DOUBLE: [TokenScope, RegExp][] = [
  ["string", /"(?:\\.|[^"\\])*"/],
  ["string", /'(?:\\.|[^'\\])*'/],
  ["string", /`(?:\\.|[^`\\])*`/],
];
const NUMBERS: [TokenScope, RegExp][] = [
  ["number", /\b0[xX][0-9a-fA-F]+\b/],
  ["number", /\b0[bB][01]+\b/],
  ["number", /\b0[oO][0-7]+\b/],
  ["number", /\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
];

function keywords(kws: string[]): [TokenScope, RegExp][] {
  return [["keyword", new RegExp(`\\b(?:${kws.join("|")})\\b`)]];
}
function builtins(names: string[]): [TokenScope, RegExp][] {
  return [["function", new RegExp(`\\b(?:${names.join("|")})\\b`)]];
}

const JS_KEYWORDS = ["const","let","var","function","return","if","else","for","while","do","switch","case","break","continue","class","extends","implements","import","export","from","default","new","this","super","true","false","null","undefined","void","typeof","instanceof","in","of","try","catch","finally","throw","async","await","yield","static","get","set","public","private","protected","readonly","interface","type","enum","namespace","abstract","as","is","keyof","infer","never","unknown","any","number","string","boolean","symbol","bigint","object","declare","module","require","export"];
const JS_OPERATORS = /[+\-*/%=<>!&|^~?:]+/;

type GrammarFactory = () => LanguageGrammar;
const grammars: Record<string, LanguageGrammar | GrammarFactory> = Object.create(null);

function reg(g: LanguageGrammar | GrammarFactory) {
  // Accept either a grammar or a factory; store factory for lazy construction.
  const factory: GrammarFactory = typeof g === "function" ? (g as GrammarFactory) : () => g as LanguageGrammar;
  // We need the id to key it; construct once to get id, then store factory.
  const instance = factory();
  grammars[instance.id] = factory;
  for (const a of instance.aliases || []) grammars[a] = factory;
}

// JavaScript / TypeScript
reg(() => makeGrammar("javascript", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ["regexp", /\/(?:\\.|[^\/\\\n])+(?:\/[gimsuy]*)/],
  ...NUMBERS,
  ["keyword", /\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|new|this|super|true|false|null|undefined|void|typeof|instanceof|in|of|try|catch|finally|throw|async|await|yield|static|get|set|import|export|from|default|as)\b/],
  ["function", /\b[a-zA-Z_$][\w$]*(?=\s*\()/],
  ["operator", JS_OPERATORS],
  ["punctuation", /[{}()\[\];,.]/],
], ["js", "jsx"]));

reg(() => makeGrammar("typescript", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ["regexp", /\/(?:\\.|[^\/\\\n])+(?:\/[gimsuy]*)/],
  ...NUMBERS,
  ["keyword", /\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|implements|import|export|from|default|new|this|super|true|false|null|undefined|void|typeof|instanceof|in|of|try|catch|finally|throw|async|await|yield|static|get|set|public|private|protected|readonly|interface|type|enum|namespace|abstract|as|is|keyof|infer|never|unknown|any|number|string|boolean|symbol|bigint|object|declare|module)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_$][\w$]*(?=\s*\()/],
  ["operator", JS_OPERATORS],
  ["punctuation", /[{}()\[\];,.:<>]/],
], ["ts", "tsx"]));

// Python
reg(() => makeGrammar("python", [
  ...HASH_COMMENTS,
  ["string", /"""[\s\S]*?"""/],
  ["string", /'''[\s\S]*?'''/],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:def|class|return|if|elif|else|for|while|import|from|as|try|except|raise|with|yield|lambda|True|False|None|and|or|not|in|is|pass|break|continue|global|nonlocal|assert|del)\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~]+/],
  ["punctuation", /[{}()\[\];,.:]/],
], ["py"]));

// Java
reg(() => makeGrammar("java", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:public|private|protected|static|final|class|interface|extends|implements|import|package|return|if|else|for|while|do|switch|case|break|continue|new|this|super|true|false|null|void|int|long|double|float|boolean|char|byte|short|try|catch|finally|throw|throws|abstract|synchronized|volatile|transient|native|strictfp|enum|record|sealed|permits|var|instanceof|assert)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?:]+/],
  ["punctuation", /[{}()\[\];,.]/],
], []));

// C / C++
reg(() => makeGrammar("c", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:auto|break|case|char|const|continue|default|do|double|else|enum|extern|float|for|goto|if|int|long|register|return|short|signed|sizeof|static|struct|switch|typedef|union|unsigned|void|volatile|while|inline|restrict)\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?:]+/],
  ["punctuation", /[{}()\[\];,.]/],
], []));
reg(() => makeGrammar("cpp", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:auto|break|case|char|const|continue|default|do|double|else|enum|extern|float|for|goto|if|int|long|register|return|short|signed|sizeof|static|struct|switch|typedef|union|unsigned|void|volatile|while|inline|namespace|class|public|private|protected|template|typename|virtual|override|final|new|delete|this|true|false|nullptr|constexpr|noexcept|using|std|bool|string)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?:]+/],
  ["punctuation", /[{}()\[\];,.<>]/],
], ["c++", "cc", "cxx"]));

// Rust
reg(() => makeGrammar("rust", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:fn|let|mut|const|static|struct|enum|trait|impl|pub|mod|use|crate|super|self|match|if|else|for|while|loop|break|continue|return|true|false|Some|None|Ok|Err|as|in|ref|move|async|await|unsafe|extern|trait|where|dyn|type|trait)\b/],
  ["macro", /\b[a-zA-Z_][\w]*!/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?:]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["rs"]));

// Go
reg(() => makeGrammar("go", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ["string", /`[^`]*`/],
  ...NUMBERS,
  ["keyword", /\b(?:func|package|import|var|const|type|struct|interface|map|chan|go|defer|return|if|else|for|range|switch|case|default|break|continue|fallthrough|select|true|false|nil|iota)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /:=|[+\-*/%=<>!&|^~]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["golang"]));

// Ruby
reg(() => makeGrammar("ruby", [
  ...HASH_COMMENTS,
  ["string", /"(?:\\.|[^"\\])*"/],
  ["string", /'(?:\\.|[^'\\])*'/],
  ...NUMBERS,
  ["keyword", /\b(?:def|class|module|end|if|elsif|else|unless|case|when|while|until|for|do|begin|rescue|ensure|raise|return|yield|break|next|redo|retry|in|then|and|or|not|true|false|nil|self|super|require|include|attr_accessor|attr_reader|attr_writer|private|protected|public)\b/],
  ["symbol", /:[a-zA-Z_][\w]*/],
  ["function", /\b[a-zA-Z_][\w]*(?=[?!]?\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["rb"]));

// PHP
reg(() => makeGrammar("php", [
  ...HASH_COMMENTS,
  ["comment", /\/\/[^\n]*/],
  ["comment", /\/\*[\s\S]*?\*\//],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:function|class|interface|trait|extends|implements|public|private|protected|static|final|abstract|return|if|elseif|else|for|foreach|while|do|switch|case|break|continue|new|this|self|parent|true|false|null|echo|print|require|include|use|namespace|try|catch|finally|throw|const|var|global|isset|unset|empty|array|list)\b/],
  ["variable", /\$[a-zA-Z_][\w]*/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?:.]+/],
  ["punctuation", /[{}()\[\];,.]/],
], []));

// SQL
reg(() => makeGrammar("sql", [
  ["comment", /--[^\n]*/],
  ["comment", /\/\*[\s\S]*?\*\//],
  ...STRINGS_SINGLE_QUOTE(),
  ...NUMBERS,
  ["keyword", /\b(?:SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|DROP|ALTER|ADD|COLUMN|INDEX|JOIN|INNER|LEFT|RIGHT|FULL|OUTER|ON|GROUP|BY|ORDER|HAVING|LIMIT|OFFSET|UNION|ALL|DISTINCT|AS|AND|OR|NOT|NULL|IS|IN|LIKE|BETWEEN|EXISTS|CASE|WHEN|THEN|ELSE|END|PRIMARY|KEY|FOREIGN|REFERENCES|CONSTRAINT|DEFAULT|CHECK|UNIQUE|AUTO_INCREMENT|CASCADE|WITH|RECURSIVE|OVER|PARTITION|WINDOW|ROW_NUMBER|RANK|DENSE_RANK|COUNT|SUM|AVG|MIN|MAX)\b/i],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!]+/],
  ["punctuation", /[{}()\[\];,.]/],
], []));

function STRINGS_SINGLE_QUOTE(): [TokenScope, RegExp][] {
  return [["string", /'(?:\\.|[^'\\])*'/]];
}

// JSON
reg(() => makeGrammar("json", [
  ["string", /"(?:\\.|[^"\\])*"/],
  ...NUMBERS,
  ["keyword", /\b(?:true|false|null)\b/],
  ["punctuation", /[{}()\[\]:,]/],
], []));

// YAML
reg(() => makeGrammar("yaml", [
  ...HASH_COMMENTS,
  ["string", /"(?:\\.|[^"\\])*"/],
  ["string", /'(?:\\.|[^'\\])*'/],
  ...NUMBERS,
  ["keyword", /\b(?:true|false|null|yes|no|on|off)\b/i],
  ["key", /^[ \t]*[a-zA-Z_][\w-]*(?=\s*:)/m],
  ["punctuation", /[:\-]/],
], ["yml"]));

// TOML
reg(() => makeGrammar("toml", [
  ...HASH_COMMENTS,
  ["string", /"(?:\\.|[^"\\])*"/],
  ["string", /'(?:\\.|[^'\\])*'/],
  ...NUMBERS,
  ["keyword", /\b(?:true|false)\b/],
  ["section", /^\[[^\]]*\]/m],
  ["key", /^[a-zA-Z_][\w-]*(?=\s*=)/m],
  ["punctuation", /[=]/],
], []));

// XML / HTML
reg(() => makeGrammar("xml", [
  ["comment", /<!--[\s\S]*?-->/],
  ["string", /"(?:\\.|[^"\\])*"/],
  ["string", /'(?:\\.|[^'\\])*'/],
  ["tag", /<\/?[a-zA-Z][a-zA-Z0-9\-]*/],
  ["attribute", /\b[a-zA-Z_:][\w:.-]*(?=\s*=)/],
  ["punctuation", /[<>/=]/],
], ["html"]));

// CSS
reg(() => makeGrammar("css", [
  ["comment", /\/\*[\s\S]*?\*\//],
  ["string", /"(?:\\.|[^"\\])*"/],
  ["string", /'(?:\\.|[^'\\])*'/],
  ...NUMBERS,
  ["function", /\b[a-zA-Z-]+(?=\()/],
  ["property", /\b[a-zA-Z-]+(?=\s*:)/],
  ["selector", /[.#][a-zA-Z_][\w-]*/],
  ["keyword", /@(?:media|import|keyframes|font-face|supports|charset|namespace|page|viewport)\b/],
  ["punctuation", /[{}():;,]/],
], []));

// Shell
reg(() => makeGrammar("shell", [
  ...HASH_COMMENTS,
  ["string", /"(?:\\.|[^"\\])*"/],
  ["string", /'(?:\\.|[^'\\])*'/],
  ...NUMBERS,
  ["keyword", /\b(?:if|then|else|elif|fi|for|while|do|done|case|esac|in|function|return|export|local|readonly|declare|unset|shift|source|alias|unalias|trap|exit|break|continue|select|until)\b/],
  ["variable", /\$[a-zA-Z_][\w]*|\$\{[^}]*\}/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[|&;<>]+/],
  ["punctuation", /[{}()\[\];]/],
], ["bash", "sh", "zsh"]));

// Markdown (delegates-ish)
reg(() => makeGrammar("markdown", [
  ["comment", /^#{1,6}\s.*$/m],
  ["string", /`[^`]*`/],
  ["keyword", /\*\*[^*]+\*\*/],
  ["punctuation", /[*_~`#]/],
], ["md"]));

// Dockerfile
reg(() => makeGrammar("dockerfile", [
  ...HASH_COMMENTS,
  ["keyword", /^(?:FROM|RUN|CMD|LABEL|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|ONBUILD|STOPSIGNAL|HEALTHCHECK|SHELL)\b/m],
  ["string", /"(?:\\.|[^"\\])*"/],
  ["variable", /\$\{?[a-zA-Z_][\w]*\}?/],
], ["docker"]));

// Kotlin
reg(() => makeGrammar("kotlin", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:fun|val|var|class|object|interface|package|import|return|if|else|for|while|do|when|try|catch|finally|throw|true|false|null|is|as|in|out|this|super|constructor|init|companion|data|sealed|enum|annotation|override|open|final|abstract|private|protected|public|internal|lateinit|lazy|suspend|tailrec|inline|reified|crossinline|noinline|operator|infix|external|expect|actual|where|by|get|set|field|property|receiver|param|setparam|delegate)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?:]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["kt", "kts"]));

// Swift
reg(() => makeGrammar("swift", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:func|var|let|class|struct|enum|protocol|extension|import|return|if|else|for|while|repeat|switch|case|default|break|continue|fallthrough|guard|defer|do|try|catch|throw|throws|rethrows|true|false|nil|self|super|init|deinit|mutating|nonmutating|static|final|override|public|private|internal|fileprivate|open|weak|unowned|lazy|inout|where|as|is|in|associatedtype|typealias|indirect|convenience|required|optional|some|any)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["swift"]));

// Scala
reg(() => makeGrammar("scala", [
  ...C_STYLE_COMMENTS,
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:def|val|var|class|object|trait|extends|with|import|package|return|if|else|for|while|do|match|case|try|catch|finally|throw|new|this|super|true|false|null|sealed|abstract|final|override|private|protected|implicit|lazy|override|type|yield|forSome|macro)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~?:]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["scala"]));

// Haskell
reg(() => makeGrammar("haskell", [
  ...HASH_COMMENTS,
  ["comment", /\{-[\s\S]*?-\}/],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:module|import|qualified|as|hiding|data|type|newtype|class|instance|deriving|where|let|in|do|if|then|else|case|of|forall|mdo|rec|proc)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_']*\b/],
  ["function", /\b[a-z][a-zA-Z0-9_']*\b/],
  ["operator", /[+\-*/%=<>!&|^~:.]+/],
  ["punctuation", /[{}()\[\];,]/],
], ["hs"]));

// Lua
reg(() => makeGrammar("lua", [
  ...HASH_COMMENTS,
  ["comment", /--\[\[[\s\S]*?\]\]/],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:local|function|return|if|then|elseif|else|for|while|do|repeat|until|break|in|end|and|or|not|true|false|nil)\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>~#]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["lua"]));

// Perl
reg(() => makeGrammar("perl", [
  ["comment", /#[^\n]*/],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:my|our|use|package|sub|return|if|elsif|else|for|foreach|while|until|do|last|next|redo|goto|print|say|open|close|new|bless|package|require|import)\b/],
  ["variable", /[$@%][a-zA-Z_][\w]*/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["pl", "pm"]));

// Elixir
reg(() => makeGrammar("elixir", [
  ["comment", /#[^\n]*/],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:def|defp|defmodule|defmacro|defstruct|defimpl|defprotocol|do|end|if|else|unless|case|cond|for|with|fn|->|when|try|rescue|catch|after|raise|import|alias|require|use|true|false|nil|and|or|not|in)\b/],
  ["atom", /:[a-zA-Z_][\w]*/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["ex", "exs"]));

// Julia
reg(() => makeGrammar("julia", [
  ["comment", /#[^\n]*/],
  ["comment", /#=([\s\S]*?)=#/],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:function|return|if|elseif|else|for|while|break|continue|try|catch|finally|throw|struct|mutable|abstract|primitive|type|module|import|using|export|const|local|global|macro|quote|let|do|begin|end|true|false|nothing)\b/],
  ["type", /\b[A-Z][a-zA-Z0-9_]*\b/],
  ["function", /\b[a-zA-Z_][\w]*(?=\s*\()/],
  ["operator", /[+\-*/%=<>!&|^~]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["jl"]));

// R
reg(() => makeGrammar("r", [
  ["comment", /#[^\n]*/],
  ...STRINGS_DOUBLE,
  ...NUMBERS,
  ["keyword", /\b(?:function|if|else|for|while|repeat|break|next|return|in|TRUE|FALSE|NULL|NA|Inf|NaN|library|require)\b/],
  ["function", /\b[a-zA-Z_.][\w.]*\s*(?=\()/],
  ["operator", /<-|<<-|->|->>|%[a-zA-Z]+%|[+\-*/%=<>!&|^~]+/],
  ["punctuation", /[{}()\[\];,.]/],
], ["r"]));

// Default fallback
reg(() => makeGrammar("text", [], ["plain", "txt"]));

// Table-driven grammars: ids and aliases are known without building any regex.
for (const lang of LANGUAGE_TABLE) {
  grammars[lang.id] = lang.build;
}
for (const [id, aliases] of Object.entries(LANGUAGE_ALIASES)) {
  const factory = grammars[id];
  if (!factory) continue;
  for (const alias of aliases) grammars[alias] = factory;
}

const grammarInstanceCache = new Map<string, LanguageGrammar>();

export function getGrammar(language: string): LanguageGrammar {
  const key = language.toLowerCase();
  const registeredKey = grammars[key] ? key : "text";
  if (grammarInstanceCache.has(registeredKey)) return grammarInstanceCache.get(registeredKey)!;
  const entry = grammars[registeredKey]!;
  const instance = typeof entry === "function" ? (entry as GrammarFactory)() : entry;
  grammarInstanceCache.set(instance.id, instance);
  for (const alias of instance.aliases ?? []) grammarInstanceCache.set(alias, instance);
  return instance;
}

export function listLanguages(): string[] {
  return Object.keys(grammars);
}

// Cache combined regex per grammar to avoid recompilation on every tokenize call.
const combinedRegexCache = new Map<string, RegExp | null>();

function getCombinedRegex(grammar: LanguageGrammar): RegExp | null {
  if (combinedRegexCache.has(grammar.id)) return combinedRegexCache.get(grammar.id)!;
  const parts = grammar.rules.map((r, idx) => `(?<g${idx}>${r.pattern.source})`);
  // Existing case-insensitive rules occur in languages whose other patterns
  // are likewise case-insensitive (SQL/YAML). Preserve their flags and
  // multiline anchors when combining rules.
  const flags = new Set(["g", "m", ...grammar.rules.flatMap(r => [...r.pattern.flags])]);
  const combined = parts.length ? new RegExp(parts.join("|"), [...flags].join("")) : null;
  combinedRegexCache.set(grammar.id, combined);
  return combined;
}

export function tokenize(source: string, language: string): CodeToken[] {
  const grammar = getGrammar(language);
  const tokens: CodeToken[] = [];
  const combined = getCombinedRegex(grammar);
  let line = 0, column = 0;
  // Match across the source so multi-line grammar rules actually work, then
  // split tokens at newline boundaries for the renderer and source positions.
  const emit = (text: string, scope: TokenScope) => {
    let start = 0;
    for (let end = text.indexOf("\n"); end !== -1; end = text.indexOf("\n", start)) {
      if (end > start) tokens.push({ text: text.slice(start, end), scope, line, column });
      column += end - start;
      tokens.push({ text: "\n", scope: "plain", line, column });
      line++;
      column = 0;
      start = end + 1;
    }
    if (start < text.length) {
      tokens.push({ text: text.slice(start), scope, line, column });
      column += text.length - start;
    }
  };
  if (!combined) {
    emit(source, "plain");
    return tokens;
  }
  combined.lastIndex = 0;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = combined.exec(source)) !== null) {
    emit(source.slice(last, m.index), "plain");
    last = m.index;
    if (m[0].length === 0) { combined.lastIndex++; continue; }
    let scope: TokenScope = "plain";
    for (let idx = 0; idx < grammar.rules.length; idx++) {
      if (m.groups?.[`g${idx}`] !== undefined) {
        scope = grammar.rules[idx]!.scope;
        break;
      }
    }
    emit(m[0], scope);
    last += m[0].length;
  }
  emit(source.slice(last), "plain");
  return tokens;
}
