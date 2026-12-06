/**
 * Fake drizzle `db` for server-action tests. Every query builder chain is a thenable that resolves to the
 * next queued result for its top-level op (select/update/insert); unqueued ops resolve to []. Each op is
 * logged with its table and the `.set(...)` payload so tests can assert on writes. transaction(cb) runs cb(db).
 */
type Op = { op: "select" | "update" | "insert"; table?: unknown; set?: Record<string, unknown> };

export const queue: Record<Op["op"], unknown[][]> = { select: [], update: [], insert: [] };
export const ops: Op[] = [];

export function resetFakeDb() {
  queue.select.length = 0; queue.update.length = 0; queue.insert.length = 0; ops.length = 0;
}

function chain(result: unknown, log: Op): unknown {
  const p: unknown = new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then") return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
      return (...a: unknown[]) => {
        if (k === "set") log.set = a[0] as Record<string, unknown>;
        if (k === "from") log.table = a[0];
        return p;
      };
    },
  });
  return p;
}

function start(op: Op["op"], table?: unknown) {
  const log: Op = { op, table };
  ops.push(log);
  return chain(queue[op].shift() ?? [], log);
}

type FakeDb = {
  select: () => unknown; update: (t: unknown) => unknown; insert: (t: unknown) => unknown;
  transaction: <T>(cb: (tx: FakeDb) => Promise<T>) => Promise<T>;
};
export const fakeDb: FakeDb = {
  select: () => start("select"),
  update: (t) => start("update", t),
  insert: (t) => start("insert", t),
  transaction: async (cb) => cb(fakeDb),
};
