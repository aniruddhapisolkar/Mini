// MiniTable — Phase 2 module implementation (Cortana)
// Table rendering: sorting, filtering, pagination, virtualization, aggregation.
// Based on TanStack Table (headless, plugin arch) and DataTables (progressive enhancement).

import type { MeasureConstraints, MeasureResult } from "../MiniRender/core/types.js";
import type {
  ModuleDescriptor, SemanticModel, RenderContext, RenderResult, RenderNode,
} from "../MiniRender/core/interfaces.js";
import { register } from "../MiniRender/core/registry.js";
import { createRenderHandle } from "../MiniRender/core/lifecycle.js";
import { flattenHierarchy, pinOffsets, applyPin, appendRows, toCSV, toJSON, fromCSV, fromJSON } from "./features.js";
import type { RowEntry } from "./features.js";

export { appendRows, toCSV, toJSON, fromCSV, fromJSON, flattenHierarchy, pinOffsets, applyPin };
export type { RowEntry };

/** Custom cell renderer: return a DOM node, or an HTML string. */
export type CellRenderer = (value: unknown, row: TableRow, column: TableColumn) => Node | string;

// ---- Table data model ----

interface TableColumn {
  id: string;
  header: string;
  width?: number;
  sortable?: boolean;
  filterable?: boolean;
  /** Keep the column visible while scrolling. */
  pin?: "left" | "right";
}

interface TableRow {
  id: string;
  cells: Record<string, unknown>;
  /** Child rows for hierarchical tables. */
  children?: TableRow[];
}

interface TableModel extends SemanticModel {
  kind: "table";
  columns: TableColumn[];
  rows: TableRow[];
  pageSize: number;
  currentPage: number;
  sortColumn: string | null;
  sortDirection: "asc" | "desc";
  filter: string;
  striped: boolean;
  bordered: boolean;
  virtualized: boolean;
  rowHeight: number;
  viewportHeight: number;
  selectable: boolean;
  selectedRows: Set<string>;
  resizable: boolean;
  showFooter: boolean;
  footerCells: Record<string, string>;
  aggregation: Record<string, "sum" | "avg" | "count" | "min" | "max">;
  highlightFilter: boolean;
  columnVisibility: Record<string, boolean>;
  columnOrder: string[];
  expandable: boolean;
  expandedRows: Set<string>;
  groupBy: string[];
  editable: boolean;
  editingCell: { rowId: string; colId: string } | null;
  /** Render rows as a tree with expand and collapse. */
  hierarchical?: boolean;
  /** Custom cell renderers, keyed by column id. */
  renderers?: Record<string, CellRenderer>;
  /** Arrow-key navigation between cells. Default: true. */
  keyboard?: boolean;
  /** Called after every redraw, for reactive updates. */
  onChange?: (model: TableModel) => void;
}

// ---- Helpers ----

function sortRows(rows: TableRow[], col: string | null, dir: "asc" | "desc"): TableRow[] {
  if (!col) return rows;
  return [...rows].sort((a, b) => {
    const va = a.cells[col];
    const vb = b.cells[col];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    const comparison = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
    return dir === "desc" ? -comparison : comparison;
  });
}

function groupRows(rows: TableRow[], groupBy: string[]): Map<string, { label: string; rows: TableRow[] }> {
  const groups = new Map<string, { label: string; rows: TableRow[] }>();
  for (const row of rows) {
    const values = groupBy.map(col => String(row.cells[col] ?? ""));
    const key = JSON.stringify(values);
    if (!groups.has(key)) groups.set(key, { label: values.join("|"), rows: [] });
    groups.get(key)!.rows.push(row);
  }
  return groups;
}

function filterRows(m: TableModel): TableRow[] {
  if (!m.filter) return m.rows;
  const lower = m.filter.toLowerCase();
  const excluded = new Set(m.columns.filter(col => col.filterable === false).map(col => col.id));
  return m.rows.filter(row =>
    Object.entries(row.cells).some(([key, val]) => !excluded.has(key) && String(val ?? "").toLowerCase().includes(lower))
  );
}

function visibleColumns(m: TableModel): TableColumn[] {
  const remaining = new Map(m.columns.map(col => [col.id, col]));
  const ordered: TableColumn[] = [];
  for (const id of m.columnOrder) {
    const col = remaining.get(id);
    if (col) ordered.push(col);
    remaining.delete(id);
  }
  ordered.push(...remaining.values());
  return ordered.filter(col => m.columnVisibility[col.id] !== false);
}

function canVirtualize(m: TableModel): boolean {
  // Variable-height detail rows, group headings and edit controls don't fit fixed-height spacers.
  return m.virtualized && !m.expandable && !m.groupBy.length && !m.editable && !m.hierarchical;
}

function positiveNumber(value: number | undefined, fallback: number, integer = false): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0 || (integer && !Number.isInteger(value))) {
    throw new RangeError("Table sizes must be positive finite numbers (pageSize must be an integer)");
  }
  return value;
}

function showCell(td: HTMLTableCellElement, value: string, filter: string): void {
  const index = filter ? value.toLowerCase().indexOf(filter.toLowerCase()) : -1;
  if (index < 0) {
    td.textContent = value;
    return;
  }
  const mark = document.createElement("mark");
  mark.textContent = value.slice(index, index + filter.length);
  td.append(value.slice(0, index), mark, value.slice(index + filter.length));
}

// ---- Module ----

export const tableModule: ModuleDescriptor = {
  id: "table",
  name: "MiniTable",
  version: "0.0.0-phase2",
  capabilities: ["render:html", "measure:intrinsic", "perf:virtualize", "a11y:aria", "a11y:screenreader"],
  supportedBackends: ["html"],
  parse(input: unknown, options?: unknown): TableModel {
    const opts = (options ?? {}) as { pageSize?: number; striped?: boolean; bordered?: boolean; virtualized?: boolean; rowHeight?: number; viewportHeight?: number; selectable?: boolean; resizable?: boolean; showFooter?: boolean; footerCells?: Record<string, string>; aggregation?: Record<string, "sum" | "avg" | "count" | "min" | "max">; highlightFilter?: boolean; columnVisibility?: Record<string, boolean>; columnOrder?: string[]; expandable?: boolean; groupBy?: string[]; editable?: boolean; hierarchical?: boolean; renderers?: Record<string, CellRenderer>; keyboard?: boolean; onChange?: (model: TableModel) => void };
    const raw = (input ?? {}) as { columns?: TableColumn[]; rows?: TableRow[] };
    const columns = (raw.columns ?? []).map(col => ({ ...col }));
    const rows = (raw.rows ?? []).map((r, i) => ({
      id: r.id ?? `row-${i}`,
      cells: Object.assign(Object.create(null) as Record<string, unknown>, r.cells),
      ...(r.children ? { children: r.children } : {}),
    }));
    return {
      kind: "table",
      version: 1,
      columns,
      rows,
      pageSize: positiveNumber(opts.pageSize, 25, true),
      currentPage: 0,
      sortColumn: null,
      sortDirection: "asc",
      filter: "",
      striped: opts.striped ?? true,
      bordered: opts.bordered ?? true,
      virtualized: opts.virtualized ?? false,
      rowHeight: positiveNumber(opts.rowHeight, 32),
      viewportHeight: positiveNumber(opts.viewportHeight, 400),
      selectable: opts.selectable ?? false,
      selectedRows: new Set(),
      resizable: opts.resizable ?? false,
      showFooter: opts.showFooter ?? false,
      footerCells: opts.footerCells ?? {},
      aggregation: opts.aggregation ?? {},
      highlightFilter: opts.highlightFilter ?? false,
      columnVisibility: opts.columnVisibility ?? {},
      columnOrder: opts.columnOrder ?? [],
      expandable: opts.expandable ?? false,
      expandedRows: new Set(),
      groupBy: opts.groupBy ?? [],
      editable: opts.editable ?? false,
      editingCell: null,
      ...(opts.hierarchical !== undefined ? { hierarchical: opts.hierarchical } : {}),
      ...(opts.renderers !== undefined ? { renderers: opts.renderers } : {}),
      ...(opts.keyboard !== undefined ? { keyboard: opts.keyboard } : {}),
      ...(opts.onChange !== undefined ? { onChange: opts.onChange } : {}),
    };
  },
  render(model: SemanticModel, ctx: RenderContext): RenderResult {
    let m = model as TableModel;
    const root: RenderNode = { id: "table-root", kind: "table", children: [] };
    let current: ReturnType<typeof drawTable>;
    const redraw = () => {
      const previous = current;
      const filterFocused = document.activeElement === previous.filterInput;
      const selectionStart = previous.filterInput.selectionStart;
      const selectionEnd = previous.filterInput.selectionEnd;
      current = drawTable(m, redraw);
      previous.dispose();
      previous.container.replaceWith(current.container);
      m.onChange?.(m);
      if (filterFocused) {
        current.filterInput.focus();
        current.filterInput.setSelectionRange(selectionStart, selectionEnd);
      } else {
        current.editor?.focus();
      }
    };
    current = drawTable(m, redraw);
    (ctx.container.element as HTMLElement).appendChild(current.container);
    const handle = createRenderHandle("table", root, input => {
      m = tableModule.parse(input, m) as TableModel;
      redraw();
    }, () => {
      current.dispose();
      current.container.remove();
    });
    return { handle, node: root };
  },
  measure(model: SemanticModel, _ctx: RenderContext, _constraints?: MeasureConstraints): MeasureResult {
    const m = model as TableModel;
    const rowH = m.rowHeight;
    const virtualized = canVirtualize(m);
    const rows = virtualized ? m.rows.length : Math.min(m.rows.length, m.pageSize);
    const w = visibleColumns(m).reduce((sum, c) => sum + (c.width ?? 120), 0) + (m.selectable ? 30 : 0) + (m.expandable ? 30 : 0);
    const tableHeight = 36 + rows * rowH + (m.showFooter ? rowH : 0);
    const h = (virtualized ? Math.min(m.viewportHeight, tableHeight) : tableHeight) + 40;
    return { intrinsic: { width: w, height: h }, min: { width: 200, height: 80 }, bbox: { x: 0, y: 0, width: w, height: h } };
  },
};

function drawTable(m: TableModel, redraw: () => void) {
  const container = document.createElement("div");
  container.className = "mini-table";
  container.style.position = "relative";
  container.style.background = "var(--mini-bg, #fff)";
  container.style.color = "var(--mini-text, #333)";
  container.style.setProperty("--mini-table-border", "var(--mini-border, #ccc)");

  const visibleCols = visibleColumns(m);
  const colSpan = Math.max(1, visibleCols.length + Number(m.selectable) + Number(m.expandable));
  const border = "1px solid var(--mini-table-border)";
  const filtered = filterRows(m);
  const sorted = sortRows(filtered, m.sortColumn, m.sortDirection);
  const entries: RowEntry[] = m.hierarchical
    ? flattenHierarchy(sorted, m.expandedRows)
    : sorted.map(row => ({ row, depth: 0, hasChildren: false }));
  const pins = pinOffsets(visibleCols);
  const totalPages = Math.max(1, Math.ceil(entries.length / m.pageSize));
  m.currentPage = Math.max(0, Math.min(m.currentPage, totalPages - 1));
  const virtualized = canVirtualize(m);
  const cleanup: Array<() => void> = [];
  let editor: HTMLInputElement | undefined;

  const filterInput = document.createElement("input");
  filterInput.type = "text";
  filterInput.placeholder = "Filter...";
  filterInput.setAttribute("aria-label", "Filter table");
  filterInput.className = "mini-table-filter";
  filterInput.value = m.filter;
  filterInput.addEventListener("input", () => {
    m.filter = filterInput.value;
    m.currentPage = 0;
    redraw();
  });
  container.appendChild(filterInput);

  const table = document.createElement("table");
  table.className = "mini-table-element";
  if (m.bordered) table.style.border = border;
  table.style.borderCollapse = "collapse";
  table.style.width = "100%";
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");
  let selectAll: HTMLInputElement | undefined;
  const updateSelectAll = () => {
    if (!selectAll) return;
    const count = sorted.reduce((n, row) => n + Number(m.selectedRows.has(row.id)), 0);
    selectAll.checked = sorted.length > 0 && count === sorted.length;
    selectAll.indeterminate = count > 0 && count < sorted.length;
    selectAll.disabled = sorted.length === 0;
  };
  if (m.expandable) headerRow.appendChild(document.createElement("th"));
  if (m.selectable) {
    const th = document.createElement("th");
    th.style.width = "30px";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.setAttribute("aria-label", "Select all filtered rows");
    selectAll = cb;
    updateSelectAll();
    cb.addEventListener("change", () => {
      for (const row of sorted) {
        if (cb.checked) m.selectedRows.add(row.id);
        else m.selectedRows.delete(row.id);
      }
      redraw();
    });
    th.appendChild(cb);
    headerRow.appendChild(th);
  }

  visibleCols.forEach(col => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = col.header;
    th.style.padding = "8px";
    th.style.textAlign = "left";
    if (m.bordered) th.style.borderBottom = "2px solid var(--mini-table-border)";
    if (col.width !== undefined) th.style.width = `${col.width}px`;
    applyPin(th, col, pins);
    th.style.zIndex = "2";
    if (col.sortable !== false) {
      th.style.cursor = "pointer";
      th.tabIndex = 0;
      th.setAttribute("aria-sort", m.sortColumn === col.id ? (m.sortDirection === "asc" ? "ascending" : "descending") : "none");
      const sort = () => {
        if (m.sortColumn === col.id) m.sortDirection = m.sortDirection === "asc" ? "desc" : "asc";
        else {
          m.sortColumn = col.id;
          m.sortDirection = "asc";
        }
        m.currentPage = 0;
        redraw();
      };
      th.addEventListener("click", sort);
      th.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          sort();
        }
      });
    }
    if (m.resizable) {
      const handle = document.createElement("div");
      handle.style.position = "absolute";
      handle.style.right = "0";
      handle.style.top = "0";
      handle.style.width = "4px";
      handle.style.height = "100%";
      handle.style.cursor = "col-resize";
      handle.style.userSelect = "none";
      th.style.position = "relative";
      let stopResize = () => {};
      handle.addEventListener("click", e => e.stopPropagation());
      handle.addEventListener("mousedown", e => {
        e.preventDefault();
        e.stopPropagation();
        stopResize();
        const startX = e.clientX;
        const startWidth = th.offsetWidth;
        const onMove = (ev: MouseEvent) => {
          const newWidth = Math.max(30, startWidth + ev.clientX - startX);
          th.style.width = `${newWidth}px`;
          col.width = newWidth;
        };
        const onUp = () => stopResize();
        stopResize = () => {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });
      cleanup.push(() => stopResize());
      th.appendChild(handle);
    }
    if (m.sortColumn === col.id) {
      const indicator = document.createElement("span");
      indicator.textContent = m.sortDirection === "asc" ? " ▲" : " ▼";
      indicator.style.fontSize = "10px";
      indicator.setAttribute("aria-hidden", "true");
      th.appendChild(indicator);
    }
    headerRow.appendChild(th);
  });
  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  table.appendChild(tbody);
  if (m.keyboard !== false) {
    table.addEventListener("keydown", (ev) => {
      const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];
      if (!keys.includes(ev.key)) return;
      const target = ev.target as HTMLElement;
      if (target.tagName !== "TD" || !target.dataset.cell) return;
      const cells = Array.from(tbody.querySelectorAll<HTMLTableCellElement>("td[data-cell]"));
      const index = cells.indexOf(target as HTMLTableCellElement);
      if (index < 0) return;
      const perRow = Math.max(1, visibleCols.length);
      let next = index;
      if (ev.key === "ArrowRight") next = Math.min(cells.length - 1, index + 1);
      else if (ev.key === "ArrowLeft") next = Math.max(0, index - 1);
      else if (ev.key === "ArrowDown") next = Math.min(cells.length - 1, index + perRow);
      else if (ev.key === "ArrowUp") next = Math.max(0, index - perRow);
      else if (ev.key === "Home") next = 0;
      else next = cells.length - 1;
      ev.preventDefault();
      cells[next]?.focus();
    });
  }
  const appendRow = (entry: RowEntry, index: number) => {
    const row = entry.row;
    const tr = document.createElement("tr");
    if (virtualized) tr.style.height = `${m.rowHeight}px`;
    if (m.striped && index % 2 === 1) tr.style.backgroundColor = "var(--mini-stripe, rgba(128,128,128,0.08))";
    if (m.expandable) {
      const td = document.createElement("td");
      td.style.width = "30px";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = m.expandedRows.has(row.id) ? "−" : "+";
      btn.setAttribute("aria-expanded", String(m.expandedRows.has(row.id)));
      btn.setAttribute("aria-label", `Expand or collapse row ${row.id}`);
      btn.addEventListener("click", () => {
        if (m.expandedRows.has(row.id)) m.expandedRows.delete(row.id);
        else m.expandedRows.add(row.id);
        redraw();
      });
      td.appendChild(btn);
      tr.appendChild(td);
    }
    if (m.selectable) {
      const td = document.createElement("td");
      td.style.width = "30px";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.setAttribute("aria-label", `Select row ${row.id}`);
      cb.checked = m.selectedRows.has(row.id);
      cb.addEventListener("change", () => {
        if (cb.checked) m.selectedRows.add(row.id);
        else m.selectedRows.delete(row.id);
        updateSelectAll();
      });
      td.appendChild(cb);
      tr.appendChild(td);
    }
    visibleCols.forEach((col, ci) => {
      const td = document.createElement("td");
      const raw = row.cells[col.id];
      const val = String(raw ?? "");
      td.dataset.cell = `${row.id}:${col.id}`;
      td.dataset.row = row.id;
      td.dataset.col = col.id;
      if (m.keyboard !== false) td.tabIndex = -1;
      applyPin(td, col, pins);
      if (entry.depth > 0 && ci === 0) td.style.paddingLeft = `${8 + entry.depth * 16}px`;
      let toggle: HTMLButtonElement | undefined;
      if (entry.hasChildren && ci === 0) {
        toggle = document.createElement("button");
        toggle.type = "button";
        toggle.textContent = m.expandedRows.has(row.id) ? "▾" : "▸";
        toggle.setAttribute("aria-expanded", String(m.expandedRows.has(row.id)));
        toggle.setAttribute("aria-label", `Toggle children of ${row.id}`);
        toggle.style.marginRight = "4px";
        toggle.addEventListener("click", () => {
          if (m.expandedRows.has(row.id)) m.expandedRows.delete(row.id);
          else m.expandedRows.add(row.id);
          redraw();
        });
      }
      td.style.padding = virtualized ? "0 8px" : "8px";
      if (virtualized) td.style.whiteSpace = "nowrap";
      if (m.bordered) td.style.borderBottom = border;
      if (m.editable) {
        td.style.cursor = "pointer";
        td.addEventListener("dblclick", () => {
          if (m.editingCell?.rowId === row.id && m.editingCell.colId === col.id) return;
          m.editingCell = { rowId: row.id, colId: col.id };
          redraw();
        });
      }
      if (m.editable && m.editingCell?.rowId === row.id && m.editingCell.colId === col.id) {
        const input = document.createElement("input");
        input.type = "text";
        input.value = val;
        input.style.width = "100%";
        editor = input;
        const finish = (save: boolean) => {
          if (m.editingCell?.rowId !== row.id || m.editingCell.colId !== col.id) return;
          if (save) row.cells[col.id] = input.value;
          m.editingCell = null;
          redraw();
        };
        input.addEventListener("blur", () => finish(true));
        input.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            finish(e.key === "Enter");
          }
        });
        td.appendChild(input);
      } else {
        const renderer = m.renderers?.[col.id];
        if (renderer) {
          const rendered = renderer(raw, row, col);
          if (typeof rendered === "string") td.insertAdjacentHTML("beforeend", rendered);
          else td.appendChild(rendered);
        } else {
          showCell(td, val, m.highlightFilter && col.filterable !== false ? m.filter : "");
        }
      }
      // the toggle goes in front of the cell content, which may replace children
      if (toggle) td.insertBefore(toggle, td.firstChild);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
    if (m.expandable && m.expandedRows.has(row.id)) {
      const expRow = document.createElement("tr");
      const expTd = document.createElement("td");
      expTd.colSpan = colSpan;
      expTd.style.padding = "8px";
      expTd.style.backgroundColor = "var(--mini-stripe, rgba(128,128,128,0.08))";
      expTd.textContent = `Expanded: ${row.id}`;
      expRow.appendChild(expTd);
      tbody.appendChild(expRow);
    }
  };

  const info = document.createElement("span");
  const setInfo = (start: number, end: number) => {
    info.textContent = `Showing ${entries.length ? start + 1 : 0}-${end} of ${entries.length}`;
  };
  if (virtualized) {
    const viewport = document.createElement("div");
    viewport.style.maxHeight = `${m.viewportHeight}px`;
    viewport.style.overflow = "auto";
    viewport.appendChild(table);
    container.appendChild(viewport);
    const visibleCount = Math.ceil(m.viewportHeight / m.rowHeight) + 2;
    let previousStart = -1;
    const spacer = (height: number) => {
      if (height <= 0) return;
      const tr = document.createElement("tr");
      tr.setAttribute("aria-hidden", "true");
      const td = document.createElement("td");
      td.style.height = `${height}px`;
      td.style.padding = "0";
      td.colSpan = colSpan;
      tr.appendChild(td);
      tbody.appendChild(tr);
    };
    const renderWindow = () => {
      const start = Math.max(0, Math.min(entries.length - 1, Math.floor((viewport.scrollTop - thead.offsetHeight) / m.rowHeight)));
      if (start === previousStart) return;
      previousStart = start;
      const end = Math.min(start + visibleCount, entries.length);
      tbody.replaceChildren();
      spacer(start * m.rowHeight);
      for (let i = start; i < end; i++) {
        const entry = entries[i];
        if (entry) appendRow(entry, i);
      }
      spacer((entries.length - end) * m.rowHeight);
      setInfo(start, end);
    };
    let frame: number | undefined;
    viewport.addEventListener("scroll", () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = undefined;
        renderWindow();
      });
    });
    cleanup.push(() => { if (frame !== undefined) cancelAnimationFrame(frame); });
    renderWindow();
  } else {
    const start = m.currentPage * m.pageSize;
    const pageRows = entries.slice(start, start + m.pageSize).map(e => e.row);
    const groups = groupRows(pageRows, m.groupBy);
    const byId = new Map(entries.map(e => [e.row.id, e]));
    groups.forEach(({ label, rows }) => {
      if (m.groupBy.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = colSpan;
        td.style.padding = "8px";
        td.style.fontWeight = "bold";
        td.textContent = label;
        tr.style.backgroundColor = "var(--mini-stripe, rgba(128,128,128,0.08))";
        tr.appendChild(td);
        tbody.appendChild(tr);
      }
      rows.forEach((row, i) => appendRow(byId.get(row.id) ?? { row, depth: 0, hasChildren: false }, i));
    });
    setInfo(start, Math.min(start + m.pageSize, entries.length));
    container.appendChild(table);
  }

  if (m.showFooter) {
    const tfoot = document.createElement("tfoot");
    const footerRow = document.createElement("tr");
    if (m.expandable) footerRow.appendChild(document.createElement("td"));
    if (m.selectable) footerRow.appendChild(document.createElement("td"));
    visibleCols.forEach(col => {
      const td = document.createElement("td");
      let text = m.footerCells[col.id] ?? "";
      const agg = m.aggregation[col.id];
      if (agg === "count") text = String(sorted.length);
      else if (agg) {
        let sum = 0, min = Infinity, max = -Infinity, count = 0;
        for (const row of sorted) {
          const value = row.cells[col.id];
          if (typeof value !== "number" || !Number.isFinite(value)) continue;
          sum += value;
          min = Math.min(min, value);
          max = Math.max(max, value);
          count++;
        }
        if (agg === "sum") text = String(sum);
        else if (agg === "avg") text = count ? (sum / count).toFixed(1) : "0";
        else if (agg === "min") text = count ? String(min) : "";
        else if (agg === "max") text = count ? String(max) : "";
      }
      td.textContent = text;
      td.style.padding = "8px";
      td.style.fontWeight = "bold";
      if (m.bordered) td.style.borderTop = "2px solid var(--mini-table-border)";
      footerRow.appendChild(td);
    });
    tfoot.appendChild(footerRow);
    table.appendChild(tfoot);
  }

  const pagination = document.createElement("div");
  pagination.className = "mini-table-pagination";
  pagination.style.display = "flex";
  pagination.style.justifyContent = "space-between";
  pagination.style.marginTop = "8px";
  pagination.style.fontSize = "12px";
  pagination.appendChild(info);
  if (!virtualized) {
    const nav = document.createElement("div");
    const prev = document.createElement("button");
    prev.type = "button";
    prev.textContent = "Prev";
    prev.disabled = m.currentPage === 0;
    prev.addEventListener("click", () => { if (!prev.disabled) { m.currentPage--; redraw(); } });
    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "Next";
    next.disabled = m.currentPage >= totalPages - 1;
    next.addEventListener("click", () => { if (!next.disabled) { m.currentPage++; redraw(); } });
    nav.append(prev, next);
    pagination.appendChild(nav);
  }
  container.appendChild(pagination);
  return { container, filterInput, editor, dispose: () => cleanup.forEach(fn => fn()) };
}

register(tableModule);
export default tableModule;
