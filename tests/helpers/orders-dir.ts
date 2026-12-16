// A disposable ORDERS_DIR for tests that store or read orders. Every such test runs against a fresh,
// empty folder created under the system temp directory, and the folder is deleted afterwards. The
// helper refuses to run if the folder it is about to use is not a new, empty temp folder, so a test
// can never write to or delete real order data (Task 10.0a, acceptance criterion 4).

import { mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const PREFIX = "suit-site-orders-test-";

export type TempOrdersDir = {
  dir: string;
  /** The stored order files (*.json), by name. */
  files(): Promise<string[]>;
  /** Every entry in the folder, including hidden temp files. */
  entries(): Promise<string[]>;
  read(id: string): Promise<unknown>;
  /** Restores ORDERS_DIR and deletes the folder. */
  cleanup(): Promise<void>;
};

export async function createTempOrdersDir(): Promise<TempOrdersDir> {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(path.join(base, PREFIX));
  assertDisposable(dir, base);
  if ((await readdir(dir)).length !== 0) throw new Error(`Refusing to use a non-empty orders folder: ${dir}`);

  const previous = process.env.ORDERS_DIR;
  process.env.ORDERS_DIR = dir;

  return {
    dir,
    files: async () => (await readdir(dir)).filter((f) => f.endsWith(".json")).sort(),
    entries: async () => (await readdir(dir)).sort(),
    read: async (id) => JSON.parse(await readFile(path.join(dir, `${id}.json`), "utf8")),
    async cleanup() {
      if (previous === undefined) delete process.env.ORDERS_DIR;
      else process.env.ORDERS_DIR = previous;
      assertDisposable(dir, base);
      await rm(dir, { recursive: true, force: true });
    },
  };
}

function assertDisposable(dir: string, base: string): void {
  const inTemp = path.dirname(dir) === base && path.basename(dir).startsWith(PREFIX);
  if (!inTemp) throw new Error(`Refusing to use an orders folder outside the system temp directory: ${dir}`);
}
