import assert from "node:assert/strict";
import test from "node:test";
import {
  downloadBlob,
  downloadText,
  sanitizeFilename,
  uint8ToBase64,
  type DownloadDeps,
} from "./nativeDownload";
import { isNativePlatform } from "./isNative";
import { initNativeLifecycle } from "./nativeLifecycle";
import {
  BACK_PRIORITY,
  __resetBackStack,
  getBackStackDepth,
  handleBack,
  registerBackEntry,
  subscribeBackStack,
} from "./backStack";

function makeDeps(isNative: boolean, opts: { failWrite?: boolean } = {}) {
  const calls: string[] = [];
  const deps: DownloadDeps = {
    isNative: () => isNative,
    webDownload: (_b, name) => void calls.push(`web:${name}`),
    native: {
      writeFile: async (_b, name) => {
        if (opts.failWrite) throw new Error("disk full");
        calls.push(`write:${name}`);
        return "file:///cache/x";
      },
      share: async (uri, name) => void calls.push(`share:${uri}:${name}`),
    },
    notify: (m) => void calls.push(`notify:${m}`),
  };
  return { deps, calls };
}

test("downloadBlob uses web download in browsers", async () => {
  const { deps, calls } = makeDeps(false);
  await downloadBlob(new Blob(["hi"]), "a.png", deps);
  assert.deepEqual(calls, ["web:a.png"]);
});

test("downloadBlob uses Filesystem + Share on native", async () => {
  const { deps, calls } = makeDeps(true);
  await downloadBlob(new Blob(["hi"]), "a.png", deps);
  assert.deepEqual(calls, [
    "write:a.png",
    "share:file:///cache/x:a.png",
    "notify:Saved a.png",
  ]);
});

test("downloadText on native shares a text file", async () => {
  const { deps, calls } = makeDeps(true);
  await downloadText("key", "k.txt", undefined, deps);
  assert.equal(calls[0], "write:k.txt");
});

test("native failure notifies and rethrows", async () => {
  const { deps, calls } = makeDeps(true, { failWrite: true });
  await assert.rejects(downloadBlob(new Blob(["x"]), "a.mp4", deps));
  assert.deepEqual(calls, ["notify:Could not save a.mp4"]);
});

test("base64 and filename helpers", () => {
  assert.equal(uint8ToBase64(new Uint8Array([104, 105])), "aGk=");
  const big = new Uint8Array(0x8000 * 2 + 5).fill(65);
  assert.equal(atob(uint8ToBase64(big)).length, big.length);
  assert.equal(sanitizeFilename("a/b:c.png"), "a_b_c.png");
});

test("platform guards are safe in a plain (web) runtime", async () => {
  assert.equal(isNativePlatform(), false);
  await assert.doesNotReject(initNativeLifecycle());
});

test("back stack: priority order popover > sheet > drawer > sub-view > tab", () => {
  __resetBackStack();
  const log: string[] = [];
  const reg = (name: string, priority: number) =>
    registerBackEntry({
      id: name,
      priority,
      viaHistory: false,
      close: () => void log.push(name),
    });
  reg("tab", BACK_PRIORITY.tab);
  reg("popover", BACK_PRIORITY.popover);
  reg("drawer", BACK_PRIORITY.drawer);
  reg("sheet", BACK_PRIORITY.sheet);
  reg("view", BACK_PRIORITY.subView);
  while (handleBack("native")) {
    /* drain */
  }
  assert.deepEqual(log, ["popover", "sheet", "drawer", "view", "tab"]);
  assert.equal(handleBack("native"), false);
});

test("back stack: same priority is LIFO, history source ignores non-history entries", () => {
  __resetBackStack();
  const log: string[] = [];
  registerBackEntry({ id: "a", priority: 20, viaHistory: true, close: () => void log.push("a") });
  registerBackEntry({ id: "b", priority: 20, viaHistory: true, close: () => void log.push("b") });
  registerBackEntry({ id: "tab", priority: 60, viaHistory: false, close: () => void log.push("tab") });
  handleBack("history");
  handleBack("history");
  assert.deepEqual(log, ["b", "a"]);
  assert.equal(getBackStackDepth(), 1);
});

test("back stack: depth changes notify subscribers and unregister works", () => {
  __resetBackStack();
  const depths: number[] = [];
  subscribeBackStack((d) => void depths.push(d));
  const off = registerBackEntry({ id: "x", priority: 10, viaHistory: false, close: () => undefined });
  off();
  assert.deepEqual(depths, [1, 0]);
});
