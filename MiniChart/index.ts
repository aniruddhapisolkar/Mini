// MiniChart — Phase 2 module implementation (Cortana)
// Chart rendering: cartesian (line, bar, area, scatter), polar (pie, doughnut, radar), mixed.
// Based on Chart.js (Canvas, plugin arch) and Recharts (SVG, composable, D3 scales).

import type { MeasureConstraints, MeasureResult } from "../MiniRender/core/types.js";
import type {
  ModuleDescriptor, SemanticModel, RenderContext, RenderResult, RenderNode,
} from "../MiniRender/core/interfaces.js";
import { register } from "../MiniRender/core/registry.js";
import { createRenderHandle } from "../MiniRender/core/lifecycle.js";

// ---- Chart data model ----

type ChartType = "line" | "bar" | "bar-horizontal" | "area" | "scatter" | "pie" | "doughnut" | "radar" | "bubble" | "polarArea" | "mixed"
  | "candlestick" | "heatmap" | "boxplot" | "histogram";

const CHART_TYPES: ChartType[] = ["line", "bar", "bar-horizontal", "area", "scatter", "pie", "doughnut", "radar", "bubble", "polarArea", "mixed", "candlestick", "heatmap", "boxplot", "histogram"];

interface ChartDataset {
  label: string;
  data: number[];
  color?: string;
  type?: ChartType;
  /** [open, high, low, close] rows for candlestick charts. */
  ohlc?: Array<[number, number, number, number]>;
  /** Raw samples per category for box plots; the whole series for histograms. */
  samples?: number[][];
}

interface ChartModel extends SemanticModel {
  kind: "chart";
  type: ChartType;
  labels: string[];
  datasets: ChartDataset[];
  title?: string;
  xAxisLabel?: string;
  yAxisLabel?: string;
  donutRatio?: number;
  legendPosition?: "top" | "bottom" | "left" | "right";
  stacked?: boolean;
  responsive?: boolean;
  /** Y-axis scale. Default: linear. */
  scale?: "linear" | "logarithmic";
  /** Visible fraction of the category axis, for zooming and panning. */
  zoom?: { start: number; end: number };
  /** Downsample datasets longer than this. Default: 2000 points. */
  maxPoints?: number;
  /** Number of histogram bins. Default: 10. */
  bins?: number;
  width: number;
  height: number;
}

// ---- Helpers ----

function resolveColor(i: number): string {
  const palette = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7"];
  return palette[i % palette.length] ?? "#999";
}

/**
 * Largest-triangle-three-buckets style reduction: keeps the first and last
 * points and picks the most representative point of each bucket.
 */
export function downsample(values: number[], maxPoints: number): number[] {
  if (maxPoints < 3 || values.length <= maxPoints) return values;
  const out: number[] = [values[0]!];
  const bucketSize = (values.length - 2) / (maxPoints - 2);
  for (let i = 0; i < maxPoints - 2; i++) {
    const start = Math.floor(i * bucketSize) + 1;
    const end = Math.min(values.length - 1, Math.floor((i + 1) * bucketSize) + 1);
    let best = start;
    let bestDelta = -1;
    const prev = out[out.length - 1]!;
    for (let j = start; j < end; j++) {
      const delta = Math.abs(values[j]! - prev);
      if (delta > bestDelta) { bestDelta = delta; best = j; }
    }
    out.push(values[best]!);
  }
  out.push(values[values.length - 1]!);
  return out;
}

/** Quartiles [min, q1, median, q3, max] of a sample. */
export function quartiles(values: number[]): [number, number, number, number, number] {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return [0, 0, 0, 0, 0];
  const at = (p: number): number => {
    const pos = (sorted.length - 1) * p;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
  };
  return [sorted[0]!, at(0.25), at(0.5), at(0.75), sorted[sorted.length - 1]!];
}

/** Bin `values` into `bins` equal-width buckets. */
export function histogramBins(values: number[], bins = 10): Array<{ from: number; to: number; count: number }> {
  if (!values.length || bins < 1) return [];
  let min = values[0]!;
  let max = min;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const width = (max - min) / bins || 1;
  const out = Array.from({ length: bins }, (_, i) => ({ from: min + i * width, to: min + (i + 1) * width, count: 0 }));
  for (const v of values) out[Math.min(bins - 1, Math.floor((v - min) / width))]!.count++;
  return out;
}

/** Narrow or widen the visible category window (factor < 1 zooms in). */
export function zoomChart(m: ChartModel, factor: number, center = 0.5): ChartModel {
  const z = m.zoom ?? { start: 0, end: 1 };
  const current = Math.max(0.02, z.end - z.start);
  const span = Math.min(1, Math.max(0.02, current * factor));
  let start = center - (center - z.start) * (span / current);
  start = Math.min(Math.max(0, start), 1 - span);
  m.zoom = { start, end: start + span };
  return m;
}

/** Shift the visible window by a fraction of its current width. */
export function panChart(m: ChartModel, delta: number): ChartModel {
  const z = m.zoom ?? { start: 0, end: 1 };
  const span = z.end - z.start;
  const start = Math.min(Math.max(0, z.start + delta * span), 1 - span);
  m.zoom = { start, end: start + span };
  return m;
}

/** Append one point to every dataset, for real-time updates. */
export function appendChartPoint(m: ChartModel, label: string, values: number[]): ChartModel {
  m.labels.push(label);
  m.datasets.forEach((ds, i) => { ds.data.push(values[i] ?? 0); });
  return m;
}

function maxAbs(values: number[]): number {
  return values.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
}

function positiveDimension(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0) throw new RangeError("Chart dimensions must be positive finite numbers");
  return value;
}

function chartPath(cx: number, cy: number, outer: number, inner: number, start: number, angle: number): string {
  const point = (r: number, theta: number) => `${cx + r * Math.cos(theta)} ${cy + r * Math.sin(theta)}`;
  const end = start + angle;
  // SVG cannot draw a full circle using a single arc whose endpoints coincide.
  const full = angle >= 2 * Math.PI - 1e-10;
  const arc = (r: number, from: number, to: number, sweep: number) => full
    ? `A ${r} ${r} 0 0 ${sweep} ${point(r, (from + to) / 2)} A ${r} ${r} 0 0 ${sweep} ${point(r, to)}`
    : `A ${r} ${r} 0 ${angle > Math.PI ? 1 : 0} ${sweep} ${point(r, to)}`;
  return `M ${point(outer, start)} ${arc(outer, start, end, 1)} L ${point(inner, end)}${inner > 0 ? " " + arc(inner, end, start, 0) : ""} Z`;
}

// ---- Module ----

export const chartModule: ModuleDescriptor = {
  id: "chart",
  name: "MiniChart",
  version: "0.0.0-phase2",
  capabilities: ["render:html", "measure:intrinsic", "a11y:aria", "a11y:screenreader"],
  supportedBackends: ["html"],
  parse(input: unknown, options?: unknown): ChartModel {
    const opts = (options ?? {}) as { type?: ChartType; width?: number; height?: number; title?: string; xAxisLabel?: string; yAxisLabel?: string; donutRatio?: number; legendPosition?: "top" | "bottom" | "left" | "right"; stacked?: boolean; responsive?: boolean; scale?: "linear" | "logarithmic"; zoom?: { start: number; end: number }; maxPoints?: number; bins?: number };
    const raw = (input ?? {}) as { labels?: string[]; datasets?: ChartDataset[] };
    const type = opts.type ?? "bar";
    if (!CHART_TYPES.includes(type)) {
      throw new TypeError(`Unknown chart type: ${type}`);
    }
    const labels = [...(raw.labels ?? [])];
    const datasets = (raw.datasets ?? []).map((d, i) => ({
      label: d.label ?? `Dataset ${i + 1}`,
      data: [...(d.data ?? [])],
      color: d.color ?? resolveColor(i),
      type: d.type ?? (type === "mixed" ? "bar" : type),
      ...(d.ohlc ? { ohlc: d.ohlc.map(r => [...r] as [number, number, number, number]) } : {}),
      ...(d.samples ? { samples: d.samples.map(s => [...s]) } : {}),
    }));
    if (datasets.some(ds => ds.data.some(value => !Number.isFinite(value)))) {
      throw new TypeError("Chart datasets must contain only finite numbers");
    }
    if (type === "mixed" && datasets.some(ds => !["bar", "line", "area"].includes(ds.type))) {
      throw new TypeError("Mixed charts support bar, line and area datasets");
    }
    if (["pie", "doughnut", "polarArea"].includes(type) && datasets.some(ds => ds.data.some(value => value < 0))) {
      throw new RangeError("Pie, doughnut and polar-area values must be non-negative");
    }
    if (opts.donutRatio !== undefined && (!Number.isFinite(opts.donutRatio) || opts.donutRatio < 0 || opts.donutRatio > 1)) {
      throw new RangeError("donutRatio must be between 0 and 1");
    }
    return {
      kind: "chart",
      version: 1,
      type,
      labels,
      datasets,
      ...(opts.title !== undefined ? { title: opts.title } : {}),
      ...(opts.xAxisLabel !== undefined ? { xAxisLabel: opts.xAxisLabel } : {}),
      ...(opts.yAxisLabel !== undefined ? { yAxisLabel: opts.yAxisLabel } : {}),
      ...(opts.donutRatio !== undefined ? { donutRatio: opts.donutRatio } : {}),
      ...(opts.legendPosition !== undefined ? { legendPosition: opts.legendPosition } : {}),
      ...(opts.stacked !== undefined ? { stacked: opts.stacked } : {}),
      ...(opts.responsive !== undefined ? { responsive: opts.responsive } : {}),
      ...(opts.scale !== undefined ? { scale: opts.scale } : {}),
      ...(opts.zoom !== undefined ? { zoom: { ...opts.zoom } } : {}),
      ...(opts.maxPoints !== undefined ? { maxPoints: opts.maxPoints } : {}),
      ...(opts.bins !== undefined ? { bins: opts.bins } : {}),
      width: positiveDimension(opts.width, 400),
      height: positiveDimension(opts.height, 300),
    };
  },
  render(model: SemanticModel, ctx: RenderContext): RenderResult {
    let m = model as ChartModel;
    const root: RenderNode = { id: "chart-root", kind: "chart", children: [] };
    let container = drawChart(m);
    (ctx.container.element as HTMLElement).appendChild(container);
    const handle = createRenderHandle("chart", root, input => {
      const newModel = chartModule.parse(input, m) as ChartModel;
      const replacement = drawChart(newModel);
      container.replaceWith(replacement);
      container = replacement;
      m = newModel;
    }, () => container.remove());
    return { handle, node: root };
  },
  measure(model: SemanticModel, _ctx: RenderContext, _constraints?: MeasureConstraints): MeasureResult {
    const { width, height } = model as ChartModel;
    return { intrinsic: { width, height }, min: { width: 100, height: 80 }, bbox: { x: 0, y: 0, width, height } };
  },
};

/** Apply the zoom window and downsampling to produce the rendered view. */
function viewModel(source: ChartModel): ChartModel {
  if (source.type === "histogram") return source; // Bin every observation, not a downsampled series.
  const maxPoints = source.maxPoints ?? 2000;
  const zoom = source.zoom ?? { start: 0, end: 1 };
  const count = source.datasets.reduce((n, d) => Math.max(n, d.data.length, d.ohlc?.length ?? 0, d.samples?.length ?? 0), Math.max(source.labels.length, 1));
  const from = Math.max(0, Math.floor(zoom.start * count));
  const to = Math.min(count, Math.max(from + 1, Math.ceil(zoom.end * count)));
  const datasets = source.datasets.map(ds => {
    const data = ds.data.slice(from, to);
    return {
      ...ds,
      data: data.length > maxPoints ? downsample(data, maxPoints) : data,
      ...(ds.ohlc ? { ohlc: ds.ohlc.slice(from, to) } : {}),
      ...(ds.samples ? { samples: ds.samples.slice(from, to) } : {}),
    };
  });
  return { ...source, labels: source.labels.slice(from, to), datasets };
}

function drawChart(source: ChartModel, into?: HTMLDivElement): HTMLDivElement {
    const m = viewModel(source);
    const container = into ?? document.createElement("div");
    container.innerHTML = "";
    container.className = "mini-chart";
    if (m.responsive) {
      container.style.width = "100%";
      container.style.height = "auto";
      container.style.maxWidth = `${m.width}px`;
    } else {
      container.style.width = `${m.width}px`;
    }
    container.style.position = "relative";
    // Dark mode support via CSS variables
    container.style.setProperty("--mini-chart-bg", "var(--mini-bg, #fff)");
    container.style.setProperty("--mini-chart-text", "var(--mini-text, #333)");
    container.style.setProperty("--mini-chart-grid", "var(--mini-grid, #eee)");

    // Title
    if (m.title) {
      const titleEl = document.createElement("div");
      titleEl.className = "mini-chart-title";
      titleEl.textContent = m.title;
      titleEl.style.textAlign = "center";
      titleEl.style.fontWeight = "bold";
      container.appendChild(titleEl);
    }

    // SVG canvas for chart rendering
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", String(m.width));
    svg.setAttribute("height", String(m.height));
    svg.setAttribute("viewBox", `0 0 ${m.width} ${m.height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", m.title ?? "Chart");
    if (m.responsive) {
      svg.style.width = "100%";
      svg.style.height = "auto";
    }
    svg.style.color = "var(--mini-chart-text)";
    svg.style.display = "block";
    svg.style.background = "var(--mini-chart-bg)";

    const scaleX = Math.min(1, m.width / 100);
    const scaleY = Math.min(1, m.height / 80);
    const padding = { top: 20 * scaleY, right: 20 * scaleX, bottom: 40 * scaleY, left: 50 * scaleX };
    const plotW = m.width - padding.left - padding.right;
    const plotH = m.height - padding.top - padding.bottom;

    // Determine data range
    const categoryCount = m.datasets.reduce((count, ds) => Math.max(count, ds.data.length), m.labels.length) || 1;
    let minVal = 0;
    let maxVal = 0;
    for (const ds of m.datasets) {
      for (const value of ds.data) {
        minVal = Math.min(minVal, value);
        maxVal = Math.max(maxVal, value);
      }
    }
    const magnitude = Math.max(Math.abs(minVal), maxVal) || 1;
    const logScale = m.scale === "logarithmic";
    const toScale = (value: number): number => (logScale ? Math.log10(Math.max(value, 1e-9)) : value / magnitude);
    // Normalize before summing or subtracting to avoid overflow with large finite values.
    let min = toScale(minVal);
    let max = toScale(maxVal);
    if (m.stacked && (m.type === "bar" || m.type === "bar-horizontal")) {
      for (let i = 0; i < categoryCount; i++) {
        let negative = 0, positive = 0;
        for (const ds of m.datasets) {
          const value = toScale(ds.data[i] ?? 0);
          if (value < 0) negative += value;
          else positive += value;
        }
        min = Math.min(min, negative);
        max = Math.max(max, positive);
      }
    }
    if (min === max) max = 1;
    const fraction = (value: number) => (value - min) / (max - min);
    const yFor = (value: number) => padding.top + (1 - fraction(value)) * plotH;
    const xFor = (value: number) => padding.left + fraction(value) * plotW;

    if (["candlestick", "heatmap", "boxplot", "histogram"].includes(m.type)) {
      drawSpecialChart(m, svg, padding, plotW, plotH);
    } else if (["bar", "bar-horizontal", "line", "area", "mixed", "scatter", "bubble"].includes(m.type)) {
      const horizontal = m.type === "bar-horizontal";
      const groupSize = (horizontal ? plotH : plotW) / categoryCount;
      const center = (i: number) => (horizontal ? padding.top : padding.left) + groupSize * (i + 0.5);
      const barDatasets = m.datasets.filter(ds => m.type === "mixed" ? ds.type === "bar" : m.type === "bar" || horizontal);
      const barGroupSize = groupSize * 0.6;
      const stacked = !!m.stacked && m.type !== "mixed";
      const barSize = stacked ? barGroupSize : barGroupSize / Math.max(1, barDatasets.length);

      const line = (x1: number, y1: number, x2: number, y2: number, stroke: string) => {
        const el = document.createElementNS("http://www.w3.org/2000/svg", "line");
        el.setAttribute("x1", String(x1));
        el.setAttribute("y1", String(y1));
        el.setAttribute("x2", String(x2));
        el.setAttribute("y2", String(y2));
        el.setAttribute("stroke", stroke);
        svg.appendChild(el);
      };
      const label = (value: string, x: number, y: number, anchor: string, size: number) => {
        const el = document.createElementNS("http://www.w3.org/2000/svg", "text");
        el.setAttribute("x", String(x));
        el.setAttribute("y", String(y));
        el.setAttribute("font-size", String(size));
        el.setAttribute("fill", "currentColor");
        el.setAttribute("text-anchor", anchor);
        el.textContent = value;
        svg.appendChild(el);
        return el;
      };

      // Numeric axis ticks; horizontal charts put categories on the vertical axis.
      const ticks = 5;
      for (let i = 0; i <= ticks; i++) {
        const value = min + (max - min) * i / ticks;
        const position = horizontal ? xFor(value) : yFor(value);
        const tick = logScale ? Math.pow(10, value) : value * magnitude;
        const tickLabel = Number.isFinite(tick) ? Number(tick.toPrecision(4)).toString() : `${value.toPrecision(3)} × ${magnitude.toExponential(2)}`;
        if (horizontal) {
          line(position, padding.top, position, padding.top + plotH, "var(--mini-chart-grid)");
          label(tickLabel, position, padding.top + plotH + 12, "middle", 9);
        } else {
          line(padding.left, position, padding.left + plotW, position, "var(--mini-chart-grid)");
          label(tickLabel, padding.left - 5, position + 4, "end", 9);
        }
      }
      line(padding.left, padding.top, padding.left, padding.top + plotH, "currentColor");
      line(padding.left, padding.top + plotH, padding.left + plotW, padding.top + plotH, "currentColor");
      // Show zero explicitly for signed bars, lines and areas.
      if (!logScale) {
        if (horizontal) line(xFor(0), padding.top, xFor(0), padding.top + plotH, "currentColor");
        else line(padding.left, yFor(0), padding.left + plotW, yFor(0), "currentColor");
      }

      if (m.xAxisLabel) label(m.xAxisLabel, padding.left + plotW / 2, m.height - 5, "middle", 11);
      if (m.yAxisLabel) {
        const y = padding.top + plotH / 2;
        label(m.yAxisLabel, 12, y, "middle", 11).setAttribute("transform", `rotate(-90, 12, ${y})`);
      }
      m.labels.forEach((text, i) => {
        if (horizontal) label(text, padding.left - 5, center(i) + 4, "end", 10);
        else label(text, center(i), padding.top + plotH + 15, "middle", 10);
      });

      const positiveTotals = new Array<number>(categoryCount).fill(0);
      const negativeTotals = new Array<number>(categoryCount).fill(0);
      // Render the bars behind lines and areas so both remain visible in mixed charts.
      barDatasets.forEach((ds, di) => {
        ds.data.forEach((val, i) => {
          const value = toScale(val);
          const totals = value < 0 ? negativeTotals : positiveTotals;
          const start = stacked ? (totals[i] ?? 0) : 0;
          const end = start + value;
          if (stacked) totals[i] = end;
          const categoryStart = center(i) - barGroupSize / 2 + (stacked ? 0 : di * barSize);
          const a = horizontal ? xFor(start) : yFor(start);
          const b = horizontal ? xFor(end) : yFor(end);
          const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          rect.setAttribute("x", String(horizontal ? Math.min(a, b) : categoryStart));
          rect.setAttribute("y", String(horizontal ? categoryStart : Math.min(a, b)));
          rect.setAttribute("width", String(horizontal ? Math.abs(b - a) : barSize));
          rect.setAttribute("height", String(horizontal ? barSize : Math.abs(b - a)));
          rect.setAttribute("fill", ds.color ?? resolveColor(di));
          rect.setAttribute("data-value", String(val));
          svg.appendChild(rect);
        });
      });

      m.datasets.forEach((ds, di) => {
        const kind = m.type === "mixed" ? ds.type : m.type;
        if (kind === "line" || kind === "area") {
          if (!ds.data.length) return;
          const points = ds.data.map((val, i) => `${center(i)},${yFor(toScale(val))}`).join(" ");
          if (kind === "area") {
            const area = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
            area.setAttribute("points", `${center(0)},${yFor(0)} ${points} ${center(ds.data.length - 1)},${yFor(0)}`);
            area.setAttribute("fill", ds.color ?? resolveColor(di));
            area.setAttribute("fill-opacity", "0.2");
            svg.appendChild(area);
          }
          const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
          polyline.setAttribute("points", points);
          polyline.setAttribute("fill", "none");
          polyline.setAttribute("stroke", ds.color ?? resolveColor(di));
          polyline.setAttribute("stroke-width", "2");
          svg.appendChild(polyline);
          if (ds.data.length === 1) {
            const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            dot.setAttribute("cx", String(center(0)));
            dot.setAttribute("cy", String(yFor(toScale(ds.data[0]!))));
            dot.setAttribute("r", "3");
            dot.setAttribute("fill", ds.color ?? resolveColor(di));
            svg.appendChild(dot);
          }
        } else if (kind === "scatter" || kind === "bubble") {
          ds.data.forEach((val, i) => {
            const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            circle.setAttribute("cx", String(center(i)));
            circle.setAttribute("cy", String(yFor(toScale(val))));
            // Bound bubble radii to the available plot rather than exceeding the SVG.
            const r = kind === "bubble" ? Math.min(4 + Math.abs(val) * 2, Math.min(plotH, groupSize) / 2) : 4;
            circle.setAttribute("r", String(r));
            circle.setAttribute("fill", ds.color ?? resolveColor(di));
            if (kind === "bubble") {
              circle.setAttribute("fill-opacity", "0.4");
              circle.setAttribute("stroke", ds.color ?? resolveColor(di));
              circle.setAttribute("stroke-width", "1");
            }
            svg.appendChild(circle);
          });
        }
      });
    } else if (m.type === "radar") {
      // Radar chart
      const cx = m.width / 2;
      const cy = m.height / 2;
      const r = Math.min(plotW, plotH) / 2;
      const n = categoryCount;
      // Draw axes
      m.labels.forEach((label, i) => {
        const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
        const x = cx + r * Math.cos(angle);
        const y = cy + r * Math.sin(angle);
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(cx));
        line.setAttribute("y1", String(cy));
        line.setAttribute("x2", String(x));
        line.setAttribute("y2", String(y));
        line.setAttribute("stroke", "#ccc");
        svg.appendChild(line);
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(x + 5));
        text.setAttribute("y", String(y));
        text.setAttribute("font-size", "10");
        text.setAttribute("fill", "currentColor");
        text.textContent = label;
        svg.appendChild(text);
      });
      // Draw data polygon
      m.datasets.forEach((ds, di) => {
        const points = ds.data.map((val, i) => {
          const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
          const rr = fraction(toScale(val)) * r;
          return `${cx + rr * Math.cos(angle)},${cy + rr * Math.sin(angle)}`;
        }).join(" ");
        const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        polygon.setAttribute("points", points);
        polygon.setAttribute("fill", ds.color ?? resolveColor(di));
        polygon.setAttribute("fill-opacity", "0.2");
        polygon.setAttribute("stroke", ds.color ?? resolveColor(di));
        polygon.setAttribute("stroke-width", "2");
        svg.appendChild(polygon);
      });
    } else if (m.type === "polarArea" || m.type === "pie" || m.type === "doughnut") {
      const cx = m.width / 2;
      const cy = m.height / 2;
      const r = Math.min(plotW, plotH) / 2;
      const innerR = m.type === "doughnut" ? r * (m.donutRatio ?? 0.5) : 0;
      const values = m.datasets[0]?.data ?? [];
      const peak = maxAbs(values) || 1;
      const total = values.reduce((sum, val) => sum + val / peak, 0);
      let startAngle = -Math.PI / 2;
      values.forEach((val, i) => {
        const polar = m.type === "polarArea";
        const angle = polar ? 2 * Math.PI / values.length : total ? (val / peak) / total * 2 * Math.PI : 0;
        // Polar-area slices have equal angles; their areas, not radii, encode values.
        const sliceR = polar ? Math.sqrt(val / peak) * r : r;
        if (angle > 0 && sliceR > innerR && val > 0) {
          const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", chartPath(cx, cy, sliceR, innerR, startAngle, angle));
          path.setAttribute("fill", resolveColor(i));
          path.setAttribute("stroke", "#fff");
          path.setAttribute("stroke-width", "1");
          if (polar) path.setAttribute("opacity", "0.7");
          svg.appendChild(path);

          if (!polar && m.labels[i]) {
            const mid = startAngle + angle / 2;
            const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
            const labelR = (sliceR + innerR) / 2;
            text.setAttribute("x", String(cx + labelR * Math.cos(mid)));
            text.setAttribute("y", String(cy + labelR * Math.sin(mid)));
            text.setAttribute("text-anchor", "middle");
            text.setAttribute("font-size", "10");
            text.setAttribute("fill", "#fff");
            text.textContent = m.labels[i] + " " + Math.round((val / peak) / total * 100) + "%";
            svg.appendChild(text);
          }
        }
        startAngle += angle;
      });
    }

    // Legend for multi-dataset charts
    if (m.datasets.length > 1) {
      const pos = m.legendPosition ?? "bottom";
      let legendX = padding.left;
      let legendY = m.height - 12;

      if (pos === "top") {
        legendY = 12;
      } else if (pos === "left") {
        legendX = 5;
        legendY = padding.top;
      } else if (pos === "right") {
        legendX = m.width - 80;
        legendY = padding.top;
      }

      m.datasets.forEach((ds, i) => {
        const x = pos === "left" || pos === "right" ? legendX : legendX + i * 90;
        const y = pos === "left" || pos === "right" ? legendY + i * 16 : legendY;
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", String(x));
        rect.setAttribute("y", String(y - 8));
        rect.setAttribute("width", "12");
        rect.setAttribute("height", "8");
        rect.setAttribute("fill", ds.color ?? resolveColor(i));
        svg.appendChild(rect);
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(x + 16));
        text.setAttribute("y", String(y));
        text.setAttribute("font-size", "10");
        text.setAttribute("fill", "currentColor");
        text.textContent = ds.label;
        svg.appendChild(text);
      });
    }

    // Tooltip element
    const tooltip = document.createElement("div");
    tooltip.className = "mini-chart-tooltip";
    tooltip.style.position = "absolute";
    tooltip.style.display = "none";
    tooltip.style.background = "rgba(0,0,0,0.8)";
    tooltip.style.color = "#fff";
    tooltip.style.padding = "4px 8px";
    tooltip.style.borderRadius = "4px";
    tooltip.style.fontSize = "12px";
    tooltip.style.pointerEvents = "none";
    container.appendChild(tooltip);

    // Add hover handlers to bars for tooltip
    const bars = svg.querySelectorAll("rect[data-value]");
    bars.forEach(bar => {
      bar.addEventListener("mouseenter", (e) => {
        const val = (e.target as SVGRectElement).getAttribute("data-value");
        if (val) {
          tooltip.textContent = val;
          const barBounds = bar.getBoundingClientRect();
          const chartBounds = container.getBoundingClientRect();
          tooltip.style.left = `${barBounds.left - chartBounds.left}px`;
          tooltip.style.top = `${barBounds.top - chartBounds.top}px`;
          tooltip.style.display = "block";
        }
      });
      bar.addEventListener("mouseleave", () => {
        tooltip.style.display = "none";
      });
    });

    container.appendChild(svg);

    // The container survives interaction redraws, so bind its handlers only once.
    if (!into && ["bar", "bar-horizontal", "line", "area", "mixed", "scatter", "bubble", "candlestick", "boxplot"].includes(m.type)) {
      container.addEventListener("wheel", (ev) => {
        ev.preventDefault();
        const rect = container.querySelector("svg")!.getBoundingClientRect();
        const rel = (ev.clientX - rect.left - padding.left) / Math.max(1, plotW);
        zoomChart(source, ev.deltaY < 0 ? 0.8 : 1.25, Math.min(1, Math.max(0, rel)));
        drawChart(source, container);
      }, { passive: false });
      let dragX: number | null = null;
      container.addEventListener("pointerdown", (ev) => { dragX = ev.clientX; });
      container.addEventListener("pointerup", () => { dragX = null; });
      container.addEventListener("pointermove", (ev) => {
        if (dragX === null) return;
        const delta = (dragX - ev.clientX) / Math.max(1, plotW);
        if (Math.abs(delta) < 0.001) return;
        dragX = ev.clientX;
        panChart(source, delta);
        drawChart(source, container);
      });
    }
    return container;
}

/** Candlestick, heatmap, box plot and histogram renderers. */
function drawSpecialChart(m: ChartModel, svg: SVGSVGElement, padding: { top: number; right: number; bottom: number; left: number }, plotW: number, plotH: number): void {
  const el = (name: string, attrs: Record<string, string>, text?: string): void => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    svg.appendChild(node);
  };
  const categories = Math.max(m.labels.length, ...m.datasets.map(d => Math.max(d.data.length, d.ohlc?.length ?? 0, d.samples?.length ?? 0)), 1);
  const groupW = plotW / categories;

  if (m.type === "candlestick") {
    const rows = m.datasets[0]?.ohlc ?? [];
    const min = Math.min(...rows.map(r => r[2]!), 0);
    const max = Math.max(...rows.map(r => r[1]!), 1);
    const yFor = (v: number) => padding.top + (1 - (v - min) / (max - min || 1)) * plotH;
    rows.forEach(([open, high, low, close], i) => {
      const cx = padding.left + groupW * (i + 0.5);
      const w = Math.max(2, groupW * 0.5);
      el("line", { x1: String(cx), y1: String(yFor(high)), x2: String(cx), y2: String(yFor(low)), stroke: "currentColor", "stroke-width": "1" });
      el("rect", {
        x: String(cx - w / 2), y: String(Math.min(yFor(open), yFor(close))),
        width: String(w), height: String(Math.max(1, Math.abs(yFor(close) - yFor(open)))),
        fill: close >= open ? "#59a14f" : "#e15759", "data-value": `${open}/${high}/${low}/${close}`,
      });
      if (m.labels[i]) el("text", { x: String(cx), y: String(padding.top + plotH + 15), "text-anchor": "middle", "font-size": "10", fill: "currentColor" }, m.labels[i]);
    });
    return;
  }

  if (m.type === "heatmap") {
    const values = m.datasets.flatMap(d => d.data);
    const min = Math.min(...values, 0);
    const max = Math.max(...values, 1);
    const rowH = plotH / Math.max(1, m.datasets.length);
    m.datasets.forEach((ds, ri) => {
      ds.data.forEach((v, ci) => {
        const t = (v - min) / (max - min || 1);
        el("rect", {
          x: String(padding.left + groupW * ci), y: String(padding.top + rowH * ri),
          width: String(groupW), height: String(rowH),
          fill: ds.color ?? resolveColor(0), "fill-opacity": (0.15 + 0.85 * t).toFixed(3),
          "data-value": String(v),
        });
      });
      el("text", { x: String(padding.left - 5), y: String(padding.top + rowH * (ri + 0.5) + 4), "text-anchor": "end", "font-size": "10", fill: "currentColor" }, ds.label);
    });
    m.labels.forEach((text, i) => el("text", { x: String(padding.left + groupW * (i + 0.5)), y: String(padding.top + plotH + 15), "text-anchor": "middle", "font-size": "10", fill: "currentColor" }, text));
    return;
  }

  if (m.type === "boxplot") {
    const groups = m.datasets[0]?.samples ?? m.datasets.map(d => d.data);
    const stats = groups.map(g => quartiles(g));
    const min = Math.min(...stats.map(s => s[0]), 0);
    const max = Math.max(...stats.map(s => s[4]), 1);
    const yFor = (v: number) => padding.top + (1 - (v - min) / (max - min || 1)) * plotH;
    stats.forEach(([lo, q1, med, q3, hi], i) => {
      const cx = padding.left + groupW * (i + 0.5);
      const w = Math.max(4, groupW * 0.5);
      el("line", { x1: String(cx), y1: String(yFor(hi)), x2: String(cx), y2: String(yFor(lo)), stroke: "currentColor", "stroke-width": "1" });
      el("line", { x1: String(cx - w / 4), y1: String(yFor(hi)), x2: String(cx + w / 4), y2: String(yFor(hi)), stroke: "currentColor", "stroke-width": "1" });
      el("line", { x1: String(cx - w / 4), y1: String(yFor(lo)), x2: String(cx + w / 4), y2: String(yFor(lo)), stroke: "currentColor", "stroke-width": "1" });
      el("rect", { x: String(cx - w / 2), y: String(yFor(q3)), width: String(w), height: String(Math.max(1, yFor(q1) - yFor(q3))), fill: "none", stroke: "currentColor", "stroke-width": "1.5", "data-value": `${lo}/${q1}/${med}/${q3}/${hi}` });
      el("line", { x1: String(cx - w / 2), y1: String(yFor(med)), x2: String(cx + w / 2), y2: String(yFor(med)), stroke: "currentColor", "stroke-width": "2" });
      if (m.labels[i]) el("text", { x: String(cx), y: String(padding.top + plotH + 15), "text-anchor": "middle", "font-size": "10", fill: "currentColor" }, m.labels[i]);
    });
    return;
  }

  // histogram
  const values = m.datasets[0]?.samples?.[0] ?? m.datasets[0]?.data ?? [];
  const bins = histogramBins(values, m.bins ?? 10);
  const maxCount = Math.max(1, ...bins.map(b => b.count));
  bins.forEach((bin, i) => {
    const w = plotW / Math.max(1, bins.length);
    const h = (bin.count / maxCount) * plotH;
    el("rect", {
      x: String(padding.left + w * i + 1), y: String(padding.top + plotH - h),
      width: String(Math.max(1, w - 2)), height: String(h),
      fill: m.datasets[0]?.color ?? resolveColor(0), "data-value": String(bin.count),
    });
    el("text", { x: String(padding.left + w * (i + 0.5)), y: String(padding.top + plotH + 15), "text-anchor": "middle", "font-size": "9", fill: "currentColor" }, bin.from.toPrecision(2));
  });
}

register(chartModule);
export default chartModule;
