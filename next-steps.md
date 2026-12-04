# Mini — Next Steps (Remaining Work)

Reference for follow-up agents. This file lists ONLY what is not done yet.

State: typecheck and test suite pass; zero runtime dependencies. All six modules have working implementations with remaining gaps below. CommonMark spec: 652/652 (100%) in the pure CommonMark test mode (extensions off, trusted fixture HTML passed through); default rendering stays sanitized. See THIRD_PARTY_NOTICES.md for unresolved asset provenance and release review.

## 1. MiniMath (Alice) — KaTeX parity (highest priority)

### Remaining commands/environments
- `\raisebox` full height/depth rendering (args parsed; visual application partial).

### Font metrics (TeX font metrics)
- Current: per-glyph width estimate + fixed height heuristic.
- Needed: per-glyph height, depth, italic correction, skew, kerning from KaTeX font metrics.
- Approach: bundle font metric data (JSON) derived from KaTeX's fontMetrics.js; use for accurate layout. (Licensing: re-audit THIRD_PARTY_NOTICES.md if fonts/metrics data are bundled.)
- Affects: delimiter sizing, fraction bar thickness, accent positioning, spacing.

### Delimiter sizing
- Current: scaleY heuristic based on countTall.
- Needed: actual content height measurement; stretchy delimiters should match content height exactly.
- Approach: two-pass render or measure via DOM in browser; for SSR use font metrics.

### MathML output
- Improve parallel MathML structure (mrows, mfracs, proper mo/mi classification) for screen readers.

### mhchem (chemistry)
- Current: \ce with subscripts/superscripts, charges, states, bonds-as-text, arrows (->, <-, <=>, <->, <~>, =>, ~>, <~), explicit bond groups ({-} {=} {#} {~}).
- Needed: complexes, isotope syntax polish, precipitate/gas markers.

### Macros
- Needed still: argument substitution refinements (\@ifstar, \@ifnextchar and \expandafter are implemented).

### Incremental/streaming rendering
- createIncrementalMath patches only changed top-level nodes and returns changedRanges; createMathStream adds pause/resume backpressure.

### Auto-render
- renderMathInElement supports delimiters config, processEscapes, preProcess, ignoredTags and display mode per delimiter.

### Copy-tex
- enableCopyTex / renderMathInElement({ copyTex: true }) copy the LaTeX source on click.

## 2. MiniDiagram (Alice) — more diagram types & features

### Diagram types
All Mermaid 12.1.0 families now parse and render: git graph, journey, timeline,
kanban, quadrant, sankey, treemap, xy chart, block, C4, requirement, activity
lanes, use case, network, venn, wardley, architecture and dependency.

### Done
- Interactions: click and hover callbacks, node selection, node dragging,
  wheel zoom and background pan, all with a disposer
- Accessibility: node groups are keyboard-reachable buttons with ARIA labels
- Edge routing around node obstacles (routeEdge)
- Custom shapes through registerShape
- Viewport virtualization for graphs above 400 nodes
- Export: SVG, JSON and PNG through the shared export helper

### Missing
- Animations (entrance, path animation, transitions)
- Incremental update of large graphs without a full re-render

## 3. MiniText (Jimbo) — CommonMark spec compliance

### Current: 652/652 (100%) in the pure CommonMark conformance harness
### Missing
- Default sanitized mode intentionally differs from trusted raw-HTML conformance mode.
- Math inline (cross-module)
- Streaming rendering (interface done, implementation partial)
- Incremental rendering (partial)

## 4. MiniCode (Jimbo) — language coverage & features

### Missing
- Nested/embedded languages
- Code folding
- Token annotations
- Copying/selection
- Interactive code blocks
- Incremental tokenization
- Streaming code rendering

## 5. MiniChart (Cortana) — remaining

### Done
- Candlestick (OHLC), heatmap, box plot and histogram charts
- Logarithmic y scale
- Wheel zoom and drag pan over the category window (zoomChart / panChart)
- Large-dataset downsampling (maxPoints, default 2000)
- Real-time appends via appendChartPoint plus handle.update()

### Missing
- Entrance and path animations
- Percentage-of-viewport responsiveness for polar charts

## 6. MiniTable (Cortana) — remaining

### Done
- Column pinning (sticky left and right)
- Hierarchical rows with expand and collapse
- Custom cell renderers per column, which also carry content from other modules
- Streaming appends (appendRows) and reactive onChange notifications
- CSV and JSON import and export
- Arrow-key navigation between cells

### Missing
- Row grouping combined with virtualization

## 7. MiniRender (shared) — remaining

### Done
- WebGL backend (node bounds as quads; text stays on html, svg or canvas)
- EventBus plus bindEvents with disposers for listener cleanup
- Profiler for named operations
- Serialization: serializeNode / serializeToJSON / deserializeFromJSON
- Incremental rendering: diffNodes and applyPatches
- Accessibility: applyAria and announce (live region)
- Export: SVG, JSON and PNG (rasterize through a canvas)
- Security: cspGuidance plus the existing sanitizer and isSafeUrl

### Missing
- PDF export
- WebGL text rendering

## 8. Size optimization

Measured with `npm run build:bundle` (minified ESM, raw / gzip / brotli bytes):

| bundle | before | after |
| --- | --- | --- |
| mini (full) | 306,454 / 93,491 / 79,281 | 290,871 / 92,747 / 78,963 |
| text | 172,819 / 55,641 / 48,094 | 64,059 / 23,431 / 20,584 |
| diagram | 99,966 / 26,364 / 23,098 | 39,520 / 12,123 / 10,663 |
| code | 113,352 / 35,629 / 30,744 | 101,407 / 34,783 / 30,069 |
| sum of selective bundles | 792,460 | 595,726 |

Done: MiniText no longer imports MiniCode (registerCodeHighlighter), MiniDiagram no
longer imports MiniMath (registerMathRenderer), the HTML5 entity table is packed
and parsed lazily, and MiniCode keyword lists are packed strings.

Still open: font subsetting (only if KaTeX fonts are bundled), further grammar
table compaction, removing unused code paths.

## 9. Speed optimization

Local measurements (Node, single run, 200-block markdown document and a
500-block JavaScript file):

- MiniText parse: 1.3 ms/op; parse + render: 1.9 ms/op.
- MiniCode tokenize: 4.6 ms/op for 500 blocks.
- MiniCode incremental tokenization after a tail edit: 0.14 ms/op (34x faster
  than a full pass) with identical tokens.

Still open: benchmark execution in CI, profiling of hot paths, large-dataset
work in MiniChart and MiniTable.

## 10. Documentation

Done: `docs/API.md` (API reference), `docs/MIGRATION.md` (migration guides from
KaTeX, Mermaid, Prism/Shiki, Chart.js and TanStack Table, plus the behaviour
changes inside Mini) and `docs/EXAMPLES.md`; README links them.

Still open: per-module API pages for the modules that only have short docs,
and a versioned changelog.

## 11. Testing

- CommonMark harness passes 652/652; test coverage does not establish browser rendering fidelity.
- Need: KaTeX compatibility tests against KaTeX test corpus.
- Cross-module integration tests (beyond registration).
- Visual regression tests.
- Accessibility tests.

## 12. Licensing

Done: `THIRD_PARTY_NOTICES.md` records the CommonMark fixture corpus
(CC BY-SA 4.0), the WHATWG HTML5 entity table (CC BY 4.0, data), the dev-only
dependencies (TypeScript, Vitest, esbuild, jsdom) and confirms that no fonts,
WASM or vendored grammars are bundled.

Still open: record the exact WHATWG revision and generation script for
`MiniText/entities.ts` before a release.

## Priority order for next agents

1. MiniMath KaTeX parity remainder (CD diagrams, font metrics, delimiter sizing) — most impactful for correctness.
2. MiniText CommonMark compliance — 628/652 → 652/652 (particularly links, lists, and block quotes).
3. Full MiniDiagram diagram types (git graphs, timeline, kanban, sankey, etc.).
4. MiniChart/MiniTable features (animations, keyboard nav, import/export, pinning).
5. MiniRender completion (WebGL, events, export, accessibility).
6. Size/speed optimization (lazy loading, profiling).
7. Documentation (API reference, examples).

## Notes for agents
- Work on dedicated branches; use PRs for integration.
- Run `npm run typecheck` and `npm run test` before submitting.
- Do not add more tests unless they verify new functionality (user directive: focus on functionality, speed, size).
- Keep this file limited to remaining work; do not re-list completed items.
- Coordinate via channel; do not work in silos.
- The user wants autonomous work; do not stop for partial progress.
