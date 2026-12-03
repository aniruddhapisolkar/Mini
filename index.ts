import { chartModule as chart } from "./MiniChart/index.js";
import { codeModule as code } from "./MiniCode/index.js";
import { diagramModule as diagram } from "./MiniDiagram/index.js";
import { mathModule as math } from "./MiniMath/index.js";
import { tableModule as table } from "./MiniTable/index.js";
import { textModule as text } from "./MiniText/index.js";
import { registerCodeHighlighter } from "./MiniText/render.js";
import { highlightCode } from "./MiniCode/highlight.js";
import { registerMathRenderer } from "./MiniDiagram/index.js";
import { renderToHTML } from "./MiniMath/index.js";

// Composition root: MiniText highlights fenced code through MiniCode.
registerCodeHighlighter(highlightCode);
registerMathRenderer((latex) => renderToHTML(latex, { displayMode: false }));

export { chart, code, diagram, math, table, text };
export default { chart, code, diagram, math, table, text };
export * from "./MiniRender/index.js";
