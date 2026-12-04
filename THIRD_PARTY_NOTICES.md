# Third-Party Notices

This file documents third-party libraries, assets, and dependencies used by Mini, their licenses, and redistribution requirements.

## Primary Reference Libraries

All primary reference libraries are MIT licensed. Mini does not bundle them as runtime dependencies (zero external runtime dependencies), but derives algorithms, data structures, and compatibility tests from them.

| Library | Version | License | Usage |
|---------|---------|---------|-------|
| KaTeX | v0.19.1 | MIT | MiniMath typesetting reference (functional parity target) |
| Pele | (obsidianmd/pele) | MIT | MiniDiagram rendering approach reference |
| Mermaid | 12.1.0 | MIT | MiniDiagram syntax reference |
| Chart.js | (latest) | MIT | MiniChart reference |
| Recharts | (latest) | MIT | MiniChart reference |
| TanStack Table | v8 | MIT | MiniTable reference |
| DataTables | 2.x | MIT | MiniTable reference |
| CommonMark | 0.31.2 | CC BY-SA 4.0 (spec) | MiniText syntax specification |
| GitHub Flavored Markdown | 0.29-gfm | CC BY-SA 4.0 (spec) | MiniText syntax specification |
| Shiki | (latest) | MIT | MiniCode syntax highlighting reference |
| Prism | (latest) | MIT | MiniCode syntax highlighting reference |

## Per-Asset Licensing (Verified 2026-12-02, from repository audit)

Audit method: searched the repository for bundled third-party assets (fonts, WASM, images, grammar data) and runtime dependencies.

### Bundled assets
- **Result**: no bundled font files, WASM binaries, or images were found. MiniMath implements layout with CSS spans (no KaTeX font metrics data bundled); MiniCode ships original regex grammars written for this project.
- `tests/spec.json` is the CommonMark 0.31.2 specification example corpus, redistributed under the spec's CC BY-SA 4.0 licence with attribution to the CommonMark project. It is a test fixture and is not part of the published package (`files` contains only `dist`).
- `MiniText/entities.ts` holds 2125 HTML5 named character references in semicolon form, matching the WHATWG HTML Standard entity list (the WHATWG standard is published under CC BY 4.0). The table is data, not code, and is redistributed with attribution to the WHATWG HTML Standard. The exact upstream revision and the original generation script are not recorded in this repository; record them before a release.
- Re-audit if fonts, WASM, or vendored grammars are added. Do not treat the absence of runtime dependencies as proof that all redistributed data has been reviewed.

### KaTeX Fonts
- **Status**: Not applicable — no font files are bundled in this repository. If/when KaTeX fonts are bundled, the KaTeX MIT license applies to the fonts as shipped in the KaTeX repository (KaTeX is MIT-licensed; fonts derive from Computer Modern, which is in the public domain). Update this file before adding them.

### Oniguruma (Shiki regex engine)
- **Status**: Resolved — not used. MiniCode implements its own regex-based tokenizer (Prism-style) with original grammars; no Oniguruma, no WASM, no vendored TextMate grammar data. The WASM concern no longer applies to the current implementation. If Shiki/oniguruma-wasm is ever adopted, revisit Option D (JavaScript RegExp engine) as documented above.

### D3 Submodules (used by Recharts)
- **Status**: Not applicable — D3/Recharts are references only, not dependencies and not bundled. D3 is BSD-3-Clause; record attribution only if its code is ever copied.

### jQuery (used by DataTables)
- **Status**: Not applicable — not a dependency and not bundled.

### Zero runtime dependencies
- **Verified**: package.json declares no `dependencies` and no `peerDependencies`.

## Reference Implementations (BSD-2-Clause)

| Library | License | Usage |
|---------|---------|-------|
| cmark (CommonMark C impl) | BSD-2-Clause | Parsing strategy reference |
| commonmark.js | BSD-2-Clause | Parsing strategy reference |

## Development Dependencies

| Dependency | License | Usage |
|------------|---------|-------|
| TypeScript | Apache-2.0 | Build tooling |
| Vitest | MIT | Testing |
| esbuild | MIT | Bundling (`npm run build:bundle`) |
| jsdom | MIT | DOM tests only; not shipped |

## Notes

- Mini targets zero external runtime dependencies. Development dependencies are acceptable when justified.
- All derived code must maintain attribution and license notices.
- MiniCode grammars are original regex grammars written for this project; no TextMate grammar data, Oniguruma or WASM is bundled.
- MiniDiagram, MiniChart and MiniTable render with SVG, Canvas and DOM primitives; no third-party rendering code is bundled.
- Re-audit required if fonts, WASM binaries or vendored grammars are added.
