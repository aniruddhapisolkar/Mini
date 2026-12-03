# Mini

Minimal Size. Maximum Capability. Extreme Performance.

Unified rendering library: one engine (MiniRender), six modules (MiniDiagram, MiniText, MiniMath, MiniCode, MiniChart, MiniTable).

## Install

Build the current development version from this repository:

```bash
npm ci
npm run build:prod
```

## Usage

```ts
import Mini, {
  htmlBackend, createScope, DefaultDiagnostics, DefaultScheduler,
  DefaultCache, DefaultResourceManager,
} from "mini";

const ctx = {
  backend: htmlBackend,
  container: htmlBackend.createTarget(container),
  scope: createScope("example"),
  resources: new DefaultResourceManager(),
  scheduler: new DefaultScheduler(),
  cache: new DefaultCache(),
  diagnostics: new DefaultDiagnostics(),
  mode: "sync" as const,
};

const model = Mini.text.parse(markdown);
const { handle } = Mini.text.render(model, ctx);
handle.update("Updated **Markdown**");
handle.destroy();
```

## Selective imports

```ts
import { textModule } from "mini/text";
import { codeModule } from "mini/code";
```

## Standalone HTML

`npm run build:bundle` produces self-contained, minified ES module bundles in `dist-bundle/`.
See `next-steps.md` for the current limitations and remaining compatibility work.

## Development

```bash
npm run typecheck
npm test
npm run bench
```

## License

MIT
