// MiniTable — data features that sit on top of the renderer: hierarchy,
// streaming appends, import/export and column pinning helpers.

export interface TableColumnLike {
  id: string;
  header: string;
  width?: number;
  pin?: "left" | "right";
}

export interface TableRowLike {
  id: string;
  cells: Record<string, unknown>;
  children?: TableRowLike[];
}

export interface RowEntry {
  row: TableRowLike;
  depth: number;
  hasChildren: boolean;
}

/** Depth-first list of visible rows; collapsed parents hide their children. */
export function flattenHierarchy(rows: TableRowLike[], expanded: Set<string>): RowEntry[] {
  const out: RowEntry[] = [];
  const walk = (list: TableRowLike[], depth: number): void => {
    for (const row of list) {
      const hasChildren = !!row.children?.length;
      out.push({ row, depth, hasChildren });
      if (hasChildren && expanded.has(row.id)) walk(row.children!, depth + 1);
    }
  };
  walk(rows, 0);
  return out;
}

function cellText(value: unknown): string {
  return value == null ? "" : String(value);
}

function csvEscape(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Export the visible columns and all rows as CSV. */
export function toCSV(columns: TableColumnLike[], rows: TableRowLike[]): string {
  const record = (values: string[]) => values.length === 1 && values[0] === "" ? '""' : values.map(csvEscape).join(",");
  const header = record(columns.map(c => c.header));
  const body = rows.map(row => record(columns.map(c => cellText(row.cells[c.id]))));
  return [header, ...body].join("\n");
}

/** Export columns and rows as JSON (hierarchy included). */
export function toJSON(columns: TableColumnLike[], rows: TableRowLike[]): string {
  return JSON.stringify({ columns, rows }, null, 2);
}

function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let quoted = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; }
        else quoted = false;
      } else cur += c;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(cur);
      cur = "";
    } else if (c === "\r" || c === "\n") {
      if (i > start) records.push([...row, cur]);
      if (c === "\r" && text[i + 1] === "\n") i++;
      start = i + 1;
      row = [];
      cur = "";
    } else cur += c;
  }
  if (start < text.length) records.push([...row, cur]);
  return records;
}

/** Import CSV text; the first record is the header unless `columns` is given. */
export function fromCSV(text: string, columns?: TableColumnLike[]): { columns: TableColumnLike[]; rows: TableRowLike[] } {
  const records = parseCsvRecords(text);
  const first = records[0] ?? [];
  const header = columns ?? first.map(h => ({ id: h, header: h }));
  // With explicit columns, drop the first record when it repeats those headers.
  const hasHeader = !columns || (first.length === columns.length && first.every((v, i) => v === columns[i]!.header));
  const rows = (hasHeader ? records.slice(1) : records).map((values, i) => {
    const cells: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    header.forEach((col, ci) => { cells[col.id] = values[ci] ?? ""; });
    return { id: `row-${i}`, cells };
  });
  return { columns: header, rows };
}

/** Import the JSON produced by toJSON. */
export function fromJSON(text: string): { columns: TableColumnLike[]; rows: TableRowLike[] } {
  const parsed = JSON.parse(text) as { columns?: TableColumnLike[]; rows?: TableRowLike[] };
  return { columns: parsed.columns ?? [], rows: parsed.rows ?? [] };
}

/** Append streamed rows to a model and return it, for handle.update(). */
export function appendRows<T extends { rows: TableRowLike[] }>(model: T, rows: TableRowLike[]): T {
  for (const row of rows) {
    model.rows.push({
      id: row.id ?? `row-${model.rows.length}`,
      cells: Object.assign(Object.create(null) as Record<string, unknown>, row.cells),
      ...(row.children ? { children: row.children } : {}),
    });
  }
  return model;
}

/** Sticky offsets for pinned columns, in column order. */
export function pinOffsets(columns: TableColumnLike[]): Map<string, { side: "left" | "right"; offset: number }> {
  const out = new Map<string, { side: "left" | "right"; offset: number }>();
  let left = 0;
  for (const col of columns) {
    if (col.pin !== "left") continue;
    out.set(col.id, { side: "left", offset: left });
    left += col.width ?? 120;
  }
  let right = 0;
  for (let i = columns.length - 1; i >= 0; i--) {
    const col = columns[i]!;
    if (col.pin !== "right") continue;
    out.set(col.id, { side: "right", offset: right });
    right += col.width ?? 120;
  }
  return out;
}

/** Apply sticky positioning for a pinned column to a header or body cell. */
export function applyPin(el: HTMLElement, col: TableColumnLike, offsets: Map<string, { side: "left" | "right"; offset: number }>): void {
  const pin = offsets.get(col.id);
  if (!pin) return;
  el.style.position = "sticky";
  el.style[pin.side] = `${pin.offset}px`;
  el.style.zIndex = "1";
  el.style.background = "inherit";
  el.style.boxShadow = pin.side === "left" ? "1px 0 0 var(--mini-table-border, #ccc)" : "-1px 0 0 var(--mini-table-border, #ccc)";
}
