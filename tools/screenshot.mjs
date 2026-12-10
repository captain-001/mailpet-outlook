#!/usr/bin/env node
/**
 * Deterministic screenshots of the running app, straight from Edge's DevTools
 * protocol — no Playwright, no browser download.
 *
 * Why this exists: `--screenshot` captures as soon as the virtual clock is
 * exhausted, which is before IndexedDB or the API respond, so the shot is a
 * blank boot screen. Here we wait for a real condition instead.
 *
 * Usage:
 *   node tools/screenshot.mjs --url http://127.0.0.1:4173/ --out .tmp/mail.png \
 *     [--wait 1200] [--width 460] [--height 1000] [--click "text=让咪咪看看"] [--after 1500]
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};

const url = arg("url", "http://127.0.0.1:4173/");
const out = path.resolve(arg("out", ".tmp/shot.png"));
const wait = Number(arg("wait", "1200"));
const after = Number(arg("after", "1500"));
const width = Number(arg("width", "460"));
const height = Number(arg("height", "1000"));
const clickText = arg("click", null);
const allClicks = args.reduce((acc, value, index) => {
  if (value === "--click" && args[index + 1]) acc.push(args[index + 1]);
  return acc;
}, []);
// Prefer a file for non-trivial scripts: passing quotes through a shell is a
// reliable way to waste an hour.
const evalFile = arg("eval-file", null);
const evalJs = evalFile ? readFileSync(path.resolve(evalFile), "utf8") : arg("eval", null);
const port = Number(arg("port", "9333"));

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

const browser = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
if (!browser) {
  console.error("找不到 Edge/Chrome，可执行文件都不存在。");
  process.exit(1);
}

mkdirSync(path.dirname(out), { recursive: true });
// Always keep the browser profile out of the output directory: screenshots live
// in docs/, the throwaway profile lives in .tmp/.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const profile = path.join(root, ".tmp", "profile-shot");
mkdirSync(profile, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const child = spawn(
  browser,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function waitForDevtools() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(150);
  }
  throw new Error("DevTools 端口没有就绪");
}

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.id = 0;
    this.pending = new Map();
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function main() {
  await waitForDevtools();
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent("about:blank")}`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  const cdp = new Cdp(socket);

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
  await cdp.send("Page.navigate", { url });
  await sleep(wait);

  if (evalJs) {
    const evaluated = await cdp.send("Runtime.evaluate", { expression: evalJs, awaitPromise: true, returnByValue: true });
    if (evaluated?.result?.value !== undefined) {
      console.log(`[shot] eval: ${JSON.stringify(evaluated.result.value).slice(0, 500)}`);
    }
    await sleep(after);
  }

  if (clickText) {
    for (const text of allClicks) {
      const expression = `(() => {
        const wanted = ${JSON.stringify(text)};
        const nodes = [...document.querySelectorAll('button, a, [role="tab"], label')];
        const hit = nodes.find((node) => (node.textContent || '').trim().includes(wanted));
        if (!hit) return 'not-found:' + nodes.map((n) => (n.textContent || '').trim()).join('|').slice(0, 300);
        hit.click();
        return 'clicked';
      })()`;
      const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true });
      console.log(`[shot] click ${text}: ${result.result.value}`);
      await sleep(after);
    }
  }

  // Out-of-process iframes (e.g. the app embedded in a host page) are not
  // composited into beyond-viewport captures, so allow a viewport-only shot.
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: !args.includes("--viewport-only"),
  });
  writeFileSync(out, Buffer.from(shot.data, "base64"));
  console.log(`[shot] ${out}`);
  socket.close();
}

main()
  .catch((error) => {
    console.error(`[shot] 失败：${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    child.kill();
    await sleep(200);
  });
