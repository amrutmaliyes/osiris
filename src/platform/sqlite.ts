// expo-sqlite-shaped facade over the Rust bridge (src-tauri/src/bridge.rs), so
// the ported mobile data layer (utils/database.ts) runs unchanged.
import { invoke } from "@tauri-apps/api/core";

type Params = unknown[];
const flat = (params: unknown[]): Params =>
  params.length === 1 && Array.isArray(params[0]) ? (params[0] as Params) : params;

const raw = {
  execAsync: (sql: string) => invoke<void>("db_exec", { sql }),
  runAsync: (sql: string, ...params: unknown[]) =>
    invoke<{ changes: number; lastInsertRowId: number }>("db_run", { sql, params: flat(params) }),
  getAllAsync: <T>(sql: string, ...params: unknown[]) =>
    invoke<T[]>("db_select", { sql, params: flat(params) }),
  getFirstAsync: async <T>(sql: string, ...params: unknown[]) =>
    (await invoke<T[]>("db_select", { sql, params: flat(params) }))[0] ?? null,
};

// One shared connection: serialize calls so a transaction's statements are never
// interleaved with unrelated work.
let queue: Promise<unknown> = Promise.resolve();
const locked = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
};

export type SQLiteDatabase = typeof raw & {
  withTransactionAsync: (cb: () => Promise<void>) => Promise<void>;
  withExclusiveTransactionAsync: (cb: (txn: SQLiteDatabase) => Promise<void>) => Promise<void>;
  closeAsync: () => Promise<void>;
};

const transaction = (cb: () => Promise<void>) =>
  locked(async () => {
    await raw.execAsync("BEGIN");
    try {
      await cb();
      await raw.execAsync("COMMIT");
    } catch (e) {
      await raw.execAsync("ROLLBACK").catch(() => undefined);
      throw e;
    }
  });

const txnDb: SQLiteDatabase = {
  ...raw,
  withTransactionAsync: (cb) => cb(),
  withExclusiveTransactionAsync: (cb) => cb(txnDb),
  closeAsync: async () => undefined,
};

const db: SQLiteDatabase = {
  execAsync: (sql) => locked(() => raw.execAsync(sql)),
  runAsync: (sql, ...p) => locked(() => raw.runAsync(sql, ...p)),
  getAllAsync: (sql, ...p) => locked(() => raw.getAllAsync(sql, ...p)),
  getFirstAsync: (sql, ...p) => locked(() => raw.getFirstAsync(sql, ...p)),
  withTransactionAsync: (cb) => transaction(cb),
  withExclusiveTransactionAsync: (cb) => transaction(() => cb(txnDb)),
  closeAsync: async () => undefined,
};

export const openDatabaseAsync = async (_name: string): Promise<SQLiteDatabase> => db;
