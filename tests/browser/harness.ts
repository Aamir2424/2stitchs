// Browser test harness: the production build served by `next start` on a free local port, with a
// fresh temporary ORDERS_DIR (helpers/orders-dir.ts), driven by Playwright's Chromium. Each browser
// test file starts its own server and store, and stops and deletes them afterwards.
//
// Run with `npm run test:browser`, which builds first. The harness refuses to start without a
// production build.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { createTempOrdersDir, type TempOrdersDir } from "../helpers/orders-dir";

const ROOT = path.resolve(__dirname, "..", "..");
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");

export type Harness = {
  baseURL: string;
  store: TempOrdersDir;
  browser: Browser;
  /** A new browser context (fresh storage and cookies) at the given width. */
  newPage(width?: number): Promise<{ context: BrowserContext; page: Page }>;
  stop(): Promise<void>;
};

export async function startHarness(): Promise<Harness> {
  if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
    throw new Error("No production build. Run `npm run build` first (npm run test:browser does).");
  }
  const store = await createTempOrdersDir();
  const port = await freePort();
  const baseURL = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT,
    // The store is the only setting the order flow reads. The admin settings are left out on
    // purpose: these tests never use /admin.
    env: { ...process.env, ORDERS_DIR: store.dir, NODE_ENV: "production", ADMIN_PASSWORD_HASH: "", ADMIN_SESSION_SECRET: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const log: string[] = [];
  server.stdout?.on("data", (d) => log.push(String(d)));
  server.stderr?.on("data", (d) => log.push(String(d)));

  let browser: Browser | undefined;
  try {
    await waitForServer(baseURL, server, log);
    browser = await chromium.launch();
  } catch (error) {
    await stopServer(server);
    await store.cleanup();
    throw error;
  }
  const launched = browser;

  return {
    baseURL,
    store,
    browser: launched,
    async newPage(width = 1440) {
      const context = await launched.newContext({ baseURL, viewport: { width, height: 900 } });
      const page = await context.newPage();
      return { context, page };
    },
    async stop() {
      await launched.close();
      await stopServer(server);
      await store.cleanup();
    },
  };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function waitForServer(baseURL: string, server: ChildProcess, log: string[]): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`next start exited (${server.exitCode}):\n${log.join("")}`);
    try {
      const response = await fetch(`${baseURL}/design`);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`next start did not answer within 60 s:\n${log.join("")}`);
}

async function stopServer(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  const timer = setTimeout(() => server.kill("SIGKILL"), 5_000);
  await exited;
  clearTimeout(timer);
}
