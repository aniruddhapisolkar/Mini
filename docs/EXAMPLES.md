# Examples

All snippets assume a browser or jsdom environment for the DOM parts.

## Markdown with highlighted code

```ts
import { parseMarkdown, renderDocument, registerCodeHighlighter } from "mini/text";
import { highlightCode } from "mini/code";

registerCodeHighlighter(highlightCode);
const html = renderDocument(parseMarkdown("# Title\n\n```js\nconst x = 1;\n```"));
```

## Auto-rendered math with copy-on-click

```ts
import { renderMathInElement } from "mini/math";

renderMathInElement(document.body, {
  processEscapes: true,
  copyTex: true,
  delimiters: [
    { left: "$$", right: "$$", display: true },
    { left: "$", right: "$", display: false },
  ],
});
```

## Incremental math while typing

```ts
import { createIncrementalMath } from "mini/math";

const math = createIncrementalMath(element);
math.update("x^2 + y^2 = z^2");
const { changedRanges } = math.update("x^2 + y^2 = z^3");
```

## Diagram with interactions

```ts
import { parseDiagram, renderSVG, attachDiagramInteractions, applyDiagramAria } from "mini/diagram";

element.innerHTML = renderSVG(parseDiagram("graph TD\n  A[Start] --> B[End]"));
const svg = element.querySelector("svg")!;
applyDiagramAria(svg);
const dispose = attachDiagramInteractions(svg, {
  onNodeClick: id => console.log("clicked", id),
  onSelect: ids => console.log("selected", ids),
});
```

## Streaming code

```ts
import { createCodeStream } from "mini/code";

const stream = createCodeStream(element, { language: "typescript" });
stream.push("const a = 1;\n");
stream.push("const b = 2;\n");
stream.flush();
```

## Chart with log scale, zoom and streaming points

```ts
import { chartModule, appendChartPoint, zoomChart } from "mini/chart";

const model = chartModule.parse(
  { labels: ["a", "b"], datasets: [{ label: "v", data: [1, 1000] }] },
  { type: "line", scale: "logarithmic", width: 480, height: 320 },
);
const { handle } = chartModule.render(model, ctx);
zoomChart(model, 0.5, 0.5);
handle.update({ columns: undefined, labels: model.labels, datasets: model.datasets });
appendChartPoint(model, "c", [10000]);
```

## Table with pinning, hierarchy and CSV export

```ts
import { tableModule, toCSV } from "mini/table";

const model = tableModule.parse(
  {
    columns: [{ id: "name", header: "Name", pin: "left" }, { id: "qty", header: "Qty" }],
    rows: [{ id: "r1", cells: { name: "Apple", qty: 3 }, children: [{ id: "r1a", cells: { name: "Fuji", qty: 1 } }] }],
  },
  { hierarchical: true, renderers: { qty: value => `<b>${value}</b>` } },
);
tableModule.render(model, ctx);
const csv = toCSV(model.columns, model.rows);
```

## Cross-module composition

```ts
import { textModule, codeModule, mathModule } from "mini";

const ctx = { /* see docs/API.md */ };
const text = textModule.render(textModule.parse("Inline $x^2$ math"), ctx).handle;
const code = codeModule.render(codeModule.parse("const x = 1;", { language: "javascript" }), ctx).handle;
```

`examples/composition.ts` and `examples/text-code-composition.ts` show the same
composition against a plain container element.
