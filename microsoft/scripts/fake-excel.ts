// A small stand-in for Excel's API, for tests: one sheet, and values that can be read only after load() and sync().
export type Cell = string | number;
type Options = { selected: [row: number, count: number, col?: number][]; hidden?: number[]; formats?: Record<string, string>; isProtected?: boolean; readOnly?: boolean; id?: string };

export function fakeExcel(data: Cell[][], options: Options) {
  const links: Record<string, string> = {};
  let queue: (() => void)[] = [];
  const sync = async () => {
    const now = queue;
    queue = [];
    now.forEach((run) => run());
  };
  const loadable = (read: Record<string, () => unknown>, extra: object = {}) => {
    const ready: Record<string, unknown> = {};
    const o: any = { context: { sync }, ...extra };
    for (const key of Object.keys(read)) {
      Object.defineProperty(o, key, { configurable: true, enumerable: true, get() {
        if (!(key in ready)) throw new Error(key + " was read before load and sync");
        return ready[key];
      } });
    }
    o.load = (names: string) => queue.push(() => {
      for (const name of new Set(names.split(",").map((n) => n.split("/")[0]!))) {
        if (!read[name]) throw new Error("no such property: " + name);
        ready[name] = read[name]();
      }
    });
    return o;
  };
  const grid = <T>(r: number, c: number, nr: number, nc: number, cell: (r: number, c: number) => T) =>
    Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r + i, c + j)));
  const value = (r: number, c: number) => data[r]?.[c] ?? "";
  const range = (r: number, c: number, nr: number, nc: number) => {
    const o = loadable({
      values: () => grid(r, c, nr, nc, value),
      text: () => grid(r, c, nr, nc, (i, j) => String(value(i, j))),
      numberFormat: () => grid(r, c, nr, nc, (i, j) => options.formats?.[i + 1 + ":" + (j + 1)] ?? "General"),
    }, {
      format: { font: {} },
      getRowProperties() {
        const result: { value?: { rowHidden: boolean }[] } = {};
        queue.push(() => (result.value = Array.from({ length: nr }, (_, i) => ({ rowHidden: !!options.hidden?.includes(r + i + 1) }))));
        return result;
      },
    });
    const values = Object.getOwnPropertyDescriptor(o, "values")!;
    Object.defineProperty(o, "values", { ...values, set: (v: Cell[][]) => queue.push(() => (data[r]![c] = v[0]![0]!)) });
    Object.defineProperty(o, "hyperlink", { set: (h: { address: string; textToDisplay: string }) => queue.push(() => {
      data[r]![c] = h.textToDisplay;
      links[r + 1 + ":" + (c + 1)] = h.address;
    }) });
    return o;
  };
  const width = () => Math.max(0, ...data.map((r) => r.length));
  const sheet = loadable({ id: () => options.id ?? "{00000000-0001-0000-0000-000000000000}", name: () => "Pay" }, {
    protection: loadable({ protected: () => !!options.isProtected }),
    getRangeByIndexes: range,
    getUsedRangeOrNullObject: () => Object.assign(loadable({ rowIndex: () => 0, columnIndex: () => 0, rowCount: () => data.length, columnCount: width }), { isNullObject: !data.length }),
  });
  const areas = () => loadable({ items: () => options.selected.map(([row, count, col = 1]) => ({ rowIndex: row - 1, rowCount: count, columnIndex: col - 1 })) });
  const context = {
    sync,
    workbook: {
      worksheets: Object.assign(loadable({ items: () => [Object.assign(sheet, { id: options.id ?? "{00000000-0001-0000-0000-000000000000}" })] }), { getActiveWorksheet: () => sheet }),
      getSelectedRanges: () => ({ areas: areas() }),
    },
  };
  Object.defineProperty(sheet, "id", { value: options.id ?? "{00000000-0001-0000-0000-000000000000}", writable: true });
  Object.assign(globalThis, {
    Excel: { run: (_: object, work: (c: typeof context) => unknown) => work(context) },
    Office: {
      onReady: async () => ({ host: "Excel" }), HostType: { Excel: "Excel" }, DocumentMode: { ReadOnly: "readOnly" },
      context: { partitionKey: "p|", document: { mode: options.readOnly ? "readOnly" : "readWrite" }, requirements: { isSetSupported: () => true } },
    },
  });
  return { data, links };
}
