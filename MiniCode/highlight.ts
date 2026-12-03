// MiniCode — HTML highlighter used by MiniText fenced code blocks.
// Kept separate so MiniText does not import the grammar table; the composition
// root registers it with MiniText.

import { tokenize } from "./tokenizer.js";
import { getTheme } from "./themes.js";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Highlight `code` as `language`, returning HTML with inline colours. */
export function highlightCode(code: string, language: string, themeId = "github-light"): string {
  const theme = getTheme(themeId);
  let out = "";
  try {
    for (const t of tokenize(code, language)) {
      if (t.text === "\n") { out += "\n"; continue; }
      const color = theme.colors[t.scope] || theme.foreground;
      out += `<span style="color:${color}">${escapeHtml(t.text)}</span>`;
    }
  } catch {
    return escapeHtml(code);
  }
  return out;
}
