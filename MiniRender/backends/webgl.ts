// MiniRender — WebGL backend.
// Draws the bounds of each render node as a coloured quad with a minimal
// shader; text is not drawn here, so modules that need text stay on the
// html, svg or canvas backends.

import type { Backend, RenderContext, RenderNode } from "../core/interfaces.js";
import type { BackendId, Capability, FontSpec, RenderTarget, TextMetrics } from "../core/types.js";

const VERT = `attribute vec2 position;
uniform vec2 resolution;
void main() {
  vec2 zeroToOne = position / resolution;
  vec2 clip = zeroToOne * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAG = `precision mediump float;
uniform vec4 color;
void main() { gl_FragColor = color; }`;

interface Program { program: WebGLProgram; position: number; resolution: WebGLUniformLocation | null; color: WebGLUniformLocation | null }

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function buildProgram(gl: WebGLRenderingContext): Program | null {
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  return {
    program,
    position: gl.getAttribLocation(program, "position"),
    resolution: gl.getUniformLocation(program, "resolution"),
    color: gl.getUniformLocation(program, "color"),
  };
}

/** True when a WebGL context can be created in this environment. */
export function isWebGLAvailable(): boolean {
  if (typeof document === "undefined") return false;
  const canvas = document.createElement("canvas");
  return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
}

export const webglBackend: Backend = {
  id: "webgl" as BackendId,
  supports: ["render:webgl", "measure:intrinsic"] as Capability[],
  createTarget(container: unknown): RenderTarget {
    const canvas = typeof document !== "undefined" ? document.createElement("canvas") : ({} as any);
    if (canvas && typeof canvas.getContext === "function") {
      canvas.width = 300;
      canvas.height = 150;
    }
    if (container && typeof (container as any).appendChild === "function") (container as any).appendChild(canvas);
    return { type: "canvas", element: canvas as any } as RenderTarget;
  },
  render(node: RenderNode, ctx: RenderContext): void {
    const canvas = ctx.container.element as HTMLCanvasElement;
    if (!canvas || typeof canvas.getContext !== "function") return;
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return;
    const program = buildProgram(gl);
    if (!program) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program.program);
    gl.uniform2f(program.resolution, canvas.width, canvas.height);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(program.position);
    gl.vertexAttribPointer(program.position, 2, gl.FLOAT, false, 0, 0);
    const quads: Array<{ x: number; y: number; w: number; h: number }> = [];
    const walk = (n: RenderNode): void => {
      if (n.bounds) quads.push({ x: n.bounds.x, y: n.bounds.y, w: n.bounds.width, h: n.bounds.height });
      for (const child of n.children ?? []) walk(child);
    };
    walk(node);
    quads.forEach((q, i) => {
      const shade = 0.2 + (0.6 * (i % 4)) / 4;
      gl.uniform4f(program.color, shade, shade * 1.2, shade * 1.5, 1);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        q.x, q.y, q.x + q.w, q.y, q.x, q.y + q.h,
        q.x, q.y + q.h, q.x + q.w, q.y, q.x + q.w, q.y + q.h,
      ]), gl.STATIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    });
    gl.deleteBuffer(buffer);
  },
  clear(target: RenderTarget): void {
    const canvas = target.element as HTMLCanvasElement;
    const gl = canvas?.getContext?.("webgl2") ?? canvas?.getContext?.("webgl");
    if (gl) gl.clear(gl.COLOR_BUFFER_BIT);
  },
  measureText(text: string, font: FontSpec): TextMetrics {
    const width = text.length * (font.size * 0.6);
    const height = font.size * 1.2;
    return { width, height, ascent: height * 0.8, descent: height * 0.2, lineHeight: height };
  },
  dispose(target: RenderTarget): void {
    const canvas = target.element as HTMLCanvasElement;
    canvas?.parentNode?.removeChild(canvas);
  },
};

export function createWebGLBackend(): Backend {
  return webglBackend;
}
