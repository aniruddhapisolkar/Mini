import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import { tableModule, appendRows, toCSV, toJSON, fromCSV, fromJSON, flattenHierarchy } from "../MiniTable/index.js";

beforeAll(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.Node = dom.window.Node;
  Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
});

const data = {
  columns: [{ id: "name", header: "Name" }, { id: "qty", header: "Qty" }],
  rows: [
    { id: "r1", cells: { name: "Apple", qty: 3 }, children: [{ id: "r1a", cells: { name: "Fuji", qty: 1 } }] },
    { id: "r2", cells: { name: "Pear", qty: 5 } },
  ],
};

function render(input: unknown, options: Record<string, unknown> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const model = tableModule.parse(input, options);
  const result = tableModule.render(model, { container: { element: container } } as any);
  return { container, model, handle: result.handle };
}

describe("MiniTable features", () => {
  it("renders hierarchical rows and toggles children", () => {
    const { container, model } = render(data, { hierarchical: true });
    expect(container.querySelectorAll("tbody tr").length).toBe(2);
    (model as any).expandedRows.add("r1");
    const again = render(data, { hierarchical: true });
    (again.model as any).expandedRows.add("r1");
    const toggle = again.container.querySelector("tbody button") as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(flattenHierarchy((again.model as any).rows, new Set(["r1"])).length).toBe(3);
  });

  it("pins columns with sticky positioning", () => {
    const { container } = render({ ...data, columns: [{ id: "name", header: "Name", pin: "left", width: 100 }, { id: "qty", header: "Qty" }] });
    const th = container.querySelector("th") as HTMLElement;
    expect(th.style.position).toBe("sticky");
    expect(th.style.left).toBe("0px");
  });

  it("uses custom cell renderers", () => {
    const { container } = render(data, { renderers: { qty: (v: unknown) => `<b>${v}</b>` } });
    expect(container.querySelector("tbody b")?.textContent).toBe("3");
  });

  it("supports keyboard navigation between cells", () => {
    const { container } = render(data);
    const cells = container.querySelectorAll<HTMLTableCellElement>("td[data-cell]");
    expect(cells.length).toBe(4);
    cells[0]!.focus();
    cells[0]!.dispatchEvent(new (globalThis as any).window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect((document.activeElement as HTMLElement).dataset.cell).toBe("r1:qty");
  });

  it("streams rows and reports changes", () => {
    let changes = 0;
    const { model, handle } = render(data, { onChange: () => { changes++; } });
    appendRows(model as any, [{ id: "r3", cells: { name: "Fig", qty: 2 } }]);
    handle.update({ columns: (model as any).columns, rows: (model as any).rows });
    expect(changes).toBeGreaterThan(0);
    expect((model as any).rows.length).toBe(3);
  });

  it("round-trips quoted CSV cells containing newlines, commas and quotes", () => {
    const columns = [{ id: "note", header: "Name,\nNote" }];
    const notes = ['first\r\n\r\nsecond, "quoted"', 'a\rb', ''];
    const rows = notes.map((note, i) => ({ id: String(i), cells: { note } }));
    const csv = toCSV(columns, rows);
    expect(fromCSV(csv, columns).rows.map(row => row.cells.note)).toEqual(notes);
    const imported = fromCSV(csv);
    expect(imported.columns[0]?.header).toBe(columns[0]!.header);
    expect(imported.rows.map(row => row.cells[columns[0]!.header])).toEqual(notes);
  });

  it("imports and exports CSV and JSON", () => {
    const { model } = render(data);
    const csv = toCSV((model as any).columns, (model as any).rows);
    expect(csv.split("\n")[0]).toBe("Name,Qty");
    expect(fromCSV(csv, (model as any).columns).rows[0]!.cells.name).toBe("Apple");
    expect(fromCSV(csv).rows[0]!.cells.Name).toBe("Apple");
    const json = toJSON((model as any).columns, (model as any).rows);
    expect(fromJSON(json).rows.length).toBe(2);
  });
});
