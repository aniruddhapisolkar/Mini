// Example: cross-module composition (Phase 1 reference)
// Demonstrates embedding a math expression inside a diagram node.

import { htmlBackend, createScope } from "../MiniRender/index.js";
import diagramModule from "../MiniDiagram/index.js";
import { DefaultDiagnostics, DefaultScheduler, DefaultCache, DefaultResourceManager } from "../MiniRender/index.js";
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

const diagramModel = diagramModule.parse("A: Circle area [math: \\pi r^2]\nB: Volume [math: \\frac{4}{3}\\pi r^3]");
const result = diagramModule.render(diagramModel, ctx);
console.log("rendered", result.handle.id);
