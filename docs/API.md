# Mini API Reference

Every module follows the same shape: `parse(input, options)` returns a semantic
model, `render(model, ctx)` returns `{ handle, node }`, and the handle offers
`update(input)`, `destroy()` and sometimes `export(format)`.

```ts
import Mini, { htmlBackend, createScope, DefaultDiagnostics, DefaultScheduler, DefaultCache, DefaultResourceManager } from "mini";

const ctx = {
  backend: htmlBackend,
  container: htmlBackend.createTarget(element),
  scope: createScope("app"),
  resources: new DefaultResourceManager(),
  scheduler: new DefaultScheduler(),
  cache: new DefaultCache(),
  diagnostics: new DefaultDiagnostics(),
  mode: "sync" as const,
};
```

## MiniRender (shared)

| Export | Purpose |
| --- | --- |
| `htmlBackend`, `svgBackend`, `canvasBackend`, `webglBackend` | Render targets |
| `isWebGLAvailable()` | Whether a WebGL context can be created |
| `EventBus` | `on`, `once`, `emit`, `clear`; `on` returns an unsubscribe |
| `bindEvents(target, handlers)` | Attach DOM listeners, returns a disposer |
| `Profiler` | `measure(label, fn)`, `measureAsync`, `report()`, `clear()` |
| `serializeNode`, `serializeToJSON`, `deserializeFromJSON` | Render-tree JSON round trip |
| `diffNodes(prev, next)`, `applyPatches(root, patches)` | Incremental updates |
| `applyAria(el, options)`, `announce(message)` | Accessibility helpers |
| `exportRender(source, "svg" \| "json" \| "png")`, `rasterize(svg)` | Export |
| `cspGuidance()` | Recommended Content-Security-Policy directives |
| `sanitizeHtml`, `isSafeUrl`, `TextProcessor`, `Typography` | Text utilities |

## MiniText

| Export | Purpose |
| --- | --- |
| `parseMarkdown(src, opts)`, `parseBlocks`, `parseInlines` | Parsing |
| `renderDocument(doc, opts)`, `renderBlocks` | HTML output |
| `registerCodeHighlighter(fn \| null)` | Highlighter for fenced code (MiniCode provides one) |
| `createTextStream(container, opts)` | Streaming render |
| `encodeUrl(url)` | CommonMark URL percent-encoding |

`ParseOptions`: `gfm`, `footnotes`, `callouts`, `extensions` (all default `true`).
`RenderOptions`: `sanitize` (default `true`), `typography`, `highlight`.

Pure CommonMark mode is `{ gfm: false, footnotes: false, callouts: false, extensions: false }`
with `{ sanitize: false, highlight: false }` when rendering; the conformance
harness in `tests/commonmark-spec.test.ts` passes 652/652 in that mode.

## MiniMath

| Export | Purpose |
| --- | --- |
| `parseLatex(src, opts)` | Parse to an expression |
| `renderToHTML(src, opts)`, `renderToMathML(src, opts)` | Output |
| `resolveReferences(expr, labels?)` | Resolve `\label`, `\ref`, `\eqref` |
| `renderMathInElement(root, opts)` | Auto-render `$…$`, `$$…$$`, custom delimiters, `\(…\)` |
| `enableCopyTex(root)` | Copy LaTeX on click |
| `createIncrementalMath(container, opts)` | Patch changed top-level nodes, returns `changedRanges` |
| `createMathStream(container, opts)` | `push`, `flush`, `update`, `pause`, `resume`, `destroy` |

`AutoRenderOptions` adds `delimiters`, `processEscapes`, `preProcess`,
`ignoredTags` and `copyTex` to `MathOptions`.

## MiniCode

| Export | Purpose |
| --- | --- |
| `tokenize(src, lang, { annotate })` | Tokens with scopes |
| `tokenizeIncremental(src, lang, state?)` | Resume from the last token boundary |
| `computeFoldRanges(src)` | Bracket or indentation based folds |
| `getGrammar(lang)`, `listLanguages()` | 160 grammars plus aliases |
| `highlightCode(code, lang, theme?)` | HTML highlighter for MiniText |
| `createCodeStream(container, opts)` | Append lines as chunks arrive |

Render options: `theme`, `lineNumbers`, `highlightLines`, `diff`, `fold`,
`foldedLines`, `annotations`, `annotate`, `copy`, `onLineClick`, `onTokenClick`.

## MiniDiagram

| Export | Purpose |
| --- | --- |
| `parseDiagram(src)` | Flowchart, sequence, mindmap, pie, gantt, state, ER, class and 18 more |
| `renderSVG(model)`, `layout(model)` | SVG output |
| `attachDiagramInteractions(svg, opts)` | Click, hover, select, drag, wheel zoom, pan; returns a disposer |
| `applyDiagramAria(svg)` | Keyboard-reachable node buttons |
| `registerShape(name, renderer)` | Custom node shapes |
| `routeEdge(from, to, obstacles)` | Obstacle-avoiding edge path |

## MiniChart

| Export | Purpose |
| --- | --- |
| `chartModule` | `parse`, `render`, `measure` |
| `downsample(values, maxPoints)` | Reduce large series |
| `quartiles(values)`, `histogramBins(values, bins)` | Statistics helpers |
| `zoomChart(model, factor, center)`, `panChart(model, delta)` | View window |
| `appendChartPoint(model, label, values)` | Real-time appends |

Types: `line`, `bar`, `bar-horizontal`, `area`, `scatter`, `pie`, `doughnut`,
`radar`, `bubble`, `polarArea`, `mixed`, `candlestick`, `heatmap`, `boxplot`,
`histogram`. Options: `scale: "logarithmic"`, `zoom`, `maxPoints`, `bins`.

## MiniTable

| Export | Purpose |
| --- | --- |
| `tableModule` | `parse`, `render`, `measure` |
| `appendRows(model, rows)` | Streaming rows |
| `toCSV`, `fromCSV`, `toJSON`, `fromJSON` | Import and export |
| `flattenHierarchy(rows, expanded)` | Visible tree rows |
| `pinOffsets(columns)`, `applyPin(el, column, offsets)` | Sticky columns |

Options: `pin` on columns, `hierarchical`, `renderers`, `keyboard`, `onChange`,
plus the existing sorting, filtering, pagination, virtualization, grouping,
selection, editing and aggregation options.

## Composition root

Selective bundles stay independent; the root entry wires the optional
cross-module features:

```ts
import { registerCodeHighlighter } from "mini/text";
import { highlightCode } from "mini/code";
import { registerMathRenderer } from "mini/diagram";
import { renderToHTML } from "mini/math";

registerCodeHighlighter(highlightCode);
registerMathRenderer(latex => renderToHTML(latex, { displayMode: false }));
```
