// MiniCode — Type definitions (Phase 2)

export type TokenScope =
  | "comment"
  | "string"
  | "keyword"
  | "number"
  | "operator"
  | "punctuation"
  | "function"
  | "class"
  | "variable"
  | "property"
  | "type"
  | "constant"
  | "tag"
  | "attribute"
  | "regexp"
  | "escape"
  | "meta"
  | "macro"
  | "atom"
  | "symbol"
  | "key"
  | "section"
  | "selector"
  | "plain";

export interface CodeToken {
  text: string;
  scope: TokenScope;
  line: number;
  column: number;
  /** Optional note attached by a caller-supplied annotator. */
  annotation?: string;
}

export interface CodeModel {
  kind: "code";
  version: number;
  metadata?: Record<string, unknown>;
  source: string;
  language: string;
  tokens: CodeToken[];
  lines: string[];
}

export interface LanguageGrammar {
  id: string;
  aliases?: string[];
  rules: Array<{ scope: TokenScope; pattern: RegExp }>;
}

export interface Theme {
  id: string;
  name: string;
  type: "light" | "dark";
  colors: Partial<Record<TokenScope, string>>;
  background: string;
  foreground: string;
}

export interface TokenizeCheckpoint {
  offset: number;
  line: number;
  column: number;
  tokenCount: number;
}

export interface IncrementalState {
  language: string;
  source: string;
  tokens: CodeToken[];
  checkpoints: Map<number, TokenizeCheckpoint>;
}

export interface FoldRange {
  /** 1-based first line of the foldable block. */
  start: number;
  /** 1-based last line of the foldable block. */
  end: number;
}
