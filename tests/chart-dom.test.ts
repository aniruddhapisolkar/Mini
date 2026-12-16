import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import { chartModule, downsample, quartiles, histogramBins, zoomChart, panChart, appendChartPoint } from "../MiniChart/index.js";

beforeAll(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.Node = dom.window.Node;
  Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
});

function render(input: unknown, options: Record<string, unknown> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const model = chartModule.parse(input, options);
  chartModule.render(model, { container: { element: container } } as any);
  return { container, model };
}

describe("MiniChart additional chart types", () => {
  it("renders candlesticks from OHLC rows", () => {
    const { container } = render({ labels: ["a", "b"], datasets: [{ label: "p", data: [], ohlc: [[1, 3, 0, 2], [2, 4, 1, 3]] }] }, { type: "candlestick" });
    const rects = container.querySelectorAll("rect[data-value]");
    expect(rects.length).toBe(2);
    expect(container.innerHTML).not.toContain("NaN");
  });

  it("renders a heatmap grid", () => {
    const { container } = render({ labels: ["x", "y"], datasets: [{ label: "r1", data: [1, 2] }, { label: "r2", data: [3, 4] }] }, { type: "heatmap" });
    expect(container.querySelectorAll("rect[data-value]").length).toBe(4);
  });

  it("renders box plots from samples", () => {
    const { container } = render({ labels: ["a"], datasets: [{ label: "s", data: [], samples: [[1, 2, 3, 4, 5]] }] }, { type: "boxplot" });
    expect(container.querySelectorAll("rect[data-value]").length).toBe(1);
    expect(container.innerHTML).not.toContain("NaN");
  });

  it("renders a histogram from raw values", () => {
    const { container } = render({ datasets: [{ label: "h", data: [1, 2, 2, 3, 4, 5, 5, 5] }] }, { type: "histogram", bins: 4 });
    expect(container.querySelectorAll("rect[data-value]").length).toBe(4);
  });

  it("uses all sample groups for an unlabeled box plot", () => {
    const { container } = render({ datasets: [{ data: [], samples: [[1, 2], [3, 4], [5, 6]] }] }, { type: "boxplot" });
    expect(container.querySelectorAll("rect[data-value]")).toHaveLength(3);
  });

  it("counts all observations in a histogram, including large inputs", () => {
    const data = Array.from({ length: 200_000 }, (_, i) => i % 4);
    const { container } = render({ datasets: [{ data }] }, { type: "histogram", bins: 2 });
    const counts = Array.from(container.querySelectorAll("rect[data-value]"), rect => Number(rect.getAttribute("data-value")));
    expect(counts).toEqual([100_000, 100_000]);
    expect(histogramBins(data, 2).map(bin => bin.count)).toEqual(counts);
  });

  it("supports a logarithmic y scale", () => {
    const { container } = render({ labels: ["a", "b"], datasets: [{ label: "d", data: [1, 1000] }] }, { type: "line", scale: "logarithmic" });
    expect(container.innerHTML).not.toContain("NaN");
    expect(container.textContent).toContain("1000");
  });

  it("applies the zoom window and wheel interaction", () => {
    const labels = Array.from({ length: 10 }, (_, i) => `l${i}`);
    const { container, model } = render({ labels, datasets: [{ label: "d", data: labels.map((_, i) => i) }] }, { type: "bar" });
    expect(container.querySelectorAll("rect[data-value]").length).toBe(10);
    zoomChart(model as any, 0.5, 0.5);
    const zoomed = document.createElement("div");
    document.body.appendChild(zoomed);
    chartModule.render(model, { container: { element: zoomed } } as any);
    expect(zoomed.querySelectorAll("rect[data-value]").length).toBeLessThan(10);
    panChart(model as any, 0.5);
    expect((model as any).zoom.start).toBeGreaterThan(0);
  });

  it("applies exactly one zoom step per wheel event after a redraw", () => {
    const labels = Array.from({ length: 100 }, (_, i) => `l${i}`);
    const { container, model } = render({ labels, datasets: [{ label: "d", data: labels.map((_, i) => i) }] });
    const chart = container.querySelector(".mini-chart")!;
    for (let i = 1; i <= 3; i++) {
      chart.dispatchEvent(new window.WheelEvent("wheel", { deltaY: -1, cancelable: true }));
      const { start, end } = (model as any).zoom;
      expect(end - start).toBeCloseTo(0.8 ** i);
    }
  });

  it("downsamples large datasets", () => {
    const values = Array.from({ length: 5000 }, (_, i) => Math.sin(i / 10));
    expect(downsample(values, 100).length).toBe(100);
    expect(downsample(values, 10000)).toBe(values);
    const { container } = render({ labels: [], datasets: [{ label: "d", data: values }] }, { type: "line", maxPoints: 50 });
    expect(container.innerHTML).not.toContain("NaN");
  });

  it("computes quartiles, bins and appended points", () => {
    expect(quartiles([1, 2, 3, 4, 5])).toEqual([1, 2, 3, 4, 5]);
    expect(histogramBins([0, 1, 2, 3], 2).map(b => b.count)).toEqual([2, 2]);
    const model = chartModule.parse({ labels: ["a"], datasets: [{ label: "d", data: [1] }] }, { type: "line" }) as any;
    appendChartPoint(model, "b", [2]);
    expect(model.labels).toEqual(["a", "b"]);
    expect(model.datasets[0].data).toEqual([1, 2]);
  });
});
