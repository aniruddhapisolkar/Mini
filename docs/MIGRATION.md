# Migration Guide

## From other libraries

### KaTeX → MiniMath

```ts
import katex from "katex";
const html = katex.renderToString(tex, { displayMode, throwOnError: false });

import { renderToHTML } from "mini/math";
const html = renderToHTML(tex, { displayMode, throwOnError: false });
```

Differences: MiniMath renders with CSS spans and no bundled fonts, so glyph
metrics are estimated. `\label`, `\ref` and `\eqref` resolve within one render
call, or through the `labels` option for external references. Chemistry uses
`\ce{…}` with mhchem-style bonds and arrows.

### Mermaid → MiniDiagram

```ts
import mermaid from "mermaid";
await mermaid.render("id", source);

import { parseDiagram, renderSVG } from "mini/diagram";
const svg = renderSVG(parseDiagram(source));
```

Differences: MiniDiagram returns an SVG string and exposes interactions through
`attachDiagramInteractions(svg, options)`. Custom node shapes go through
`registerShape`. Mermaid configuration objects and themes are not supported;
colors follow `currentColor`.

### Prism / Shiki → MiniCode

```ts
import Prism from "prismjs";
const html = Prism.highlight(code, Prism.languages.js, "js");

import { highlightCode } from "mini/code";
const html = highlightCode(code, "javascript");
```

Differences: grammars are original regex grammars (160 languages), not TextMate
grammars. Streaming and incremental tokenization are available through
`createCodeStream` and `tokenizeIncremental`.

### Chart.js → MiniChart

```ts
new Chart(canvas, { type: "bar", data: { labels, datasets } });

import { chartModule } from "mini/chart";
const model = chartModule.parse({ labels, datasets }, { type: "bar", width, height });
chartModule.render(model, ctx);
```

Differences: output is SVG in a container element; zoom, pan and downsampling
are options and helpers rather than plugins. Candlestick charts take `ohlc`
rows, box plots take `samples`, heatmaps use one dataset per row.

### TanStack Table → MiniTable

```ts
const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() });

import { tableModule } from "mini/table";
const model = tableModule.parse({ columns, rows }, { pageSize: 25 });
tableModule.render(model, ctx);
```

Differences: MiniTable renders DOM directly and is framework-agnostic. Custom
cell content uses `renderers` (DOM nodes or HTML strings) instead of cell
components. Hierarchical rows use `children` on a row with `hierarchical: true`.

## Behaviour changes inside Mini

These changes came with the size work and are worth knowing when upgrading.

1. **MiniText fenced-code highlighting is registered, not imported.**
   `mini/text` no longer imports MiniCode. Call
   `registerCodeHighlighter(highlightCode)` (the root `mini` entry does this) or
   fenced code renders as plain escaped text. This keeps the selective text
   bundle at 64 KB instead of 173 KB.
2. **MiniDiagram math labels are registered, not imported.** Call
   `registerMathRenderer(fn)` (the root entry does this) or `$…$` labels render
   as plain text.
3. **The HTML5 entity table is packed and parsed on first use.** `HTML5_ENTITIES`
   is still exported as a lazy view; prefer `html5Entities()`.
4. **The CommonMark conformance harness runs in pure mode**: extensions off and
   raw HTML passed through. Default rendering stays sanitized.
5. **MiniCode has 160 grammars**; unknown languages still fall back to plain text.
