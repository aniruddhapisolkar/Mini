# Mini — Next Steps (Remaining Work)

Reference for follow-up agents. This file lists ONLY what is not done yet.

State after the quality audit: typecheck and test suite pass; zero runtime dependencies. All six modules have working implementations with remaining gaps below. CommonMark spec: 628/652 (96.3%) in the normalized, pure CommonMark test mode (extensions off, trusted fixture HTML passed through). See THIRD_PARTY_NOTICES.md for unresolved asset provenance and release review.

## 1. MiniMath (Alice) — KaTeX parity (highest priority)

### Remaining commands/environments
- `\begin{CD}` commutative diagrams (KaTeX cd environment): @>>> / @<<< / @VVV / @AAA / @. arrows, grid layout.
- `\begin{subarray}` rendering polish (currently treated as array).
- `\sideset` with proper left/right sub/sup placement (currently basic).
- `\raisebox` full height/depth rendering (args parsed; visual application partial).
- `\label`, `\ref`, `\eqref` real cross-references (currently parsed and discarded).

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
- Current: \ce with subscripts/superscripts, charges, states, bonds-as-text, arrows (->, <-, <=>, <->, <~>, =>).
- Needed: `~>`/`<~` bonds, `{-}` explicit bonds, complexes, isotope syntax polish.
- Consider vendoring KaTeX's mhchem extension or reimplementing fully.

### Macros
- Needed still: argument substitution refinements, \@ifstar, \@ifnextchar, \expandafter.

### Incremental/streaming rendering
- Current: createMathStream (basic), update() (full re-render).
- Needed: IncrementalUpdate with changedRanges; patch DOM instead of rebuild; StreamController backpressure.

### Auto-render
- Current: renderMathInElement (basic).
- Needed: displayMode detection, processEscapes, delimiters config, preProcess.

### Copy-tex
- Needed: click-to-copy handler (optional, browser-side).

## 2. MiniDiagram (Alice) — more diagram types & features

### Missing diagram types (Mermaid 12.1.0)
- Git graphs
- Journey (user journey)
- Timeline
- Kanban
- Quadrant charts
- Sankey diagrams
- Treemaps
- XY charts
- Block diagrams
- C4 diagrams
- Requirement diagrams
- Activity/swimlane diagrams
- Use case diagrams
- Network diagrams
- Venn diagrams
- Wardley maps
- Architecture diagrams
- Dependency graphs

### Missing features
- Interactive diagrams (click, hover, drag, select, zoom/pan)
- Animations (entrance, path animation, transitions)
- Edge routing (obstacle avoidance)
- Custom shapes
- Accessibility (ARIA, keyboard nav, reduced motion)
- Export (PNG via shared export infra)
- Virtualization for large graphs
- Incremental update on small changes

## 3. MiniText (Jimbo) — CommonMark spec compliance

### Current: 628/652 (96.3%) in the pure CommonMark conformance harness
### Missing
- Links: 81/90 (destination and title edge cases).
- List items: 43/48 (content indentation and lazy continuation).
- Lists: 21/26 (loose/tight nesting).
- Block quotes: 23/25; autolinks: 18/19; setext headings: 26/27; HTML blocks: 43/44.
- Default sanitized mode intentionally differs from trusted raw-HTML conformance mode.
- Math inline (cross-module)
- Streaming rendering (interface done, implementation partial)
- Incremental rendering (partial)

## 4. MiniCode (Jimbo) — language coverage & features

### Missing
- More languages (currently 30 grammars; target 100+)
- Nested/embedded languages
- Code folding
- Token annotations
- Copying/selection
- Interactive code blocks
- Incremental tokenization
- Streaming code rendering

## 5. MiniChart (Cortana) — remaining

### Missing
- Animations (partial: CSS transitions added; needs entrance/path animation)
- Zooming/panning
- Real-time data updates
- Large dataset optimization
- Financial charts (candlestick, OHLC)
- Heatmaps
- Box plots
- Histograms
- Logarithmic scales

## 6. MiniTable (Cortana) — remaining

### Missing
- Column pinning
- Hierarchical rows
- Custom cell renderers
- Streaming data
- Reactive updates
- Data import/export
- Keyboard navigation
- Embedded content from other Mini modules

## 7. MiniRender (shared) — remaining

### Missing
- WebGL backend
- Event handling (full)
- Export (PNG, PDF, SVG, JSON) — partial
- Accessibility (ARIA, keyboard, screen reader)
- Security (CSP guidance; sanitization exists in MiniRender/text)
- Profiling/diagnostics
- Incremental rendering
- Serialization

## 8. Size optimization

- Current: approximately 185 KB for the full minified ESM bundle; selective bundles are measured separately by `npm run build:bundle`.
- Target: reduce further via lazy loading of diagram types, language grammars, chart types.
- Lazy diagram type registration for MiniDiagram.
- Font subsetting for MiniMath (only if KaTeX fonts are bundled).
- Remove unused code paths.

## 9. Speed optimization

- Benchmarks exist (npm run bench) but not executed in CI.
- Latest local benchmark run completed; establish controlled before/after and upstream comparisons before drawing performance conclusions.
- Need: benchmark execution in CI, profiling, optimization of hot paths.

## 10. Documentation

- Need: API reference, examples, migration guides (per-module docs/READMEs exist).

## 11. Testing

- CommonMark harness still has 24 failing examples; test coverage does not establish complete compatibility or browser rendering fidelity.
- Need: KaTeX compatibility tests against KaTeX test corpus.
- Cross-module integration tests (beyond registration).
- Visual regression tests.
- Accessibility tests.

## 12. Licensing

- Verify provenance of the HTML entity table and review redistribution notices for the CommonMark fixture corpus before release. See THIRD_PARTY_NOTICES.md.
- Re-audit required if fonts, WASM binaries, or vendored grammars are ever added.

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
