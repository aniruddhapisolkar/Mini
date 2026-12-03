// Example: cross-module composition — code inside a table cell (Phase 1 reference, Jimbo)
// Demonstrates MiniCode and MiniText rendering in a shared context.

import { htmlBackend, createScope, DefaultDiagnostics, DefaultScheduler, DefaultCache, DefaultResourceManager } from "../MiniRender/index.js";
import codeModule from "../MiniCode/index.js";
import { textModule } from "../MiniText/index.js";
import type { RenderContext } from "../MiniRender/index.js";

const container = document.getElementById("app") as HTMLElement;

const ctx: RenderContext = {
  backend: htmlBackend,
  container: htmlBackend.createTarget(container),
  scope: createScope("example"),
  resources: new DefaultResourceManager(),
  scheduler: new DefaultScheduler(),
  cache: new DefaultCache(),
  diagnostics: new DefaultDiagnostics(),
  mode: "sync" as const,
};

// Render a code block
const codeModel = codeModule.parse("const x = 42;\nconsole.log(x);", { language: "typescript" });
const codeResult = codeModule.render(codeModel, ctx);
console.log("code rendered:", codeResult.handle.id);

// Render a text block with embedded code
const textModel = textModule.parse("# Hello\n\nSome text with a code block:\n\n```typescript\nconst y = 10;\n```");
const textResult = textModule.render(textModel, ctx);
console.log("text rendered:", textResult.handle.id);
