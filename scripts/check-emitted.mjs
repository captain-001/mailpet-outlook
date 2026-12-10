#!/usr/bin/env node
/**
 * Guards the Vercel Node runtime contract.
 *
 * `@vercel/node` does not bundle: it compiles each file and keeps import
 * specifiers as written, so a relative import must say "./x.js" or the module
 * fails to load with FUNCTION_INVOCATION_FAILED before any request is handled.
 *
 * This compiles api/ per file with tsc and then imports the *compiled* entry
 * with no bundler and no loader hooks — the same shape Vercel produces.
 *
 *   npx tsc api/analyze.ts api/health.ts --outDir .tmp/emit --module nodenext \
 *     --moduleResolution nodenext --target es2022 --strict --skipLibCheck
 *   node scripts/check-emitted.mjs
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { Readable } from "node:stream";

const entry = new URL("../.tmp/emit/analyze.js", import.meta.url);
if (!existsSync(entry)) {
  console.error("找不到 .tmp/emit/analyze.js，请先运行 tsc（见文件头注释）");
  process.exit(1);
}

const { default: handler } = await import(entry.href);

const paragraphs = [{ id: "P1", text: "请在本周五 17:00 前把修改稿发回。" }];
const hash = createHash("sha256").update(JSON.stringify(paragraphs.map((p) => [p.id, p.text])), "utf8").digest("hex");
const body = JSON.stringify({
  requestId: crypto.randomUUID(),
  bodyVersion: hash,
  selectionHash: hash,
  paragraphs,
  locale: "zh-CN",
  timeZone: "Asia/Shanghai",
  sentAt: "2026-12-02T01:15:00.000Z",
});

function request(method, payload) {
  const stream = Readable.from(payload ? [Buffer.from(payload, "utf8")] : []);
  stream.method = method;
  stream.headers = { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" };
  stream.socket = { remoteAddress: "203.0.113.7" };
  return stream;
}

function response() {
  return {
    status: 0,
    headers: {},
    body: "",
    writeHead(status, headers) {
      this.status = status;
      Object.assign(this.headers, headers ?? {});
    },
    end(chunk) {
      this.body += chunk ?? "";
    },
  };
}

const failures = [];

const ok = response();
await handler(request("POST", body), ok);
if (ok.status !== 200) failures.push(`POST 返回 ${ok.status}：${ok.body.slice(0, 200)}`);
else console.log(`  ✓ POST    ${ok.status} · ${JSON.parse(ok.body).actions?.length ?? 0} actions`);

const bad = response();
await handler(request("POST", "{not json"), bad);
if (bad.status !== 400) failures.push(`坏 JSON 返回 ${bad.status}`);
else console.log(`  ✓ 坏 JSON  ${bad.status}`);

const preflight = response();
await handler(request("OPTIONS", ""), preflight);
if (preflight.status !== 204) failures.push(`OPTIONS 返回 ${preflight.status}`);
else console.log(`  ✓ OPTIONS ${preflight.status}`);

if (failures.length > 0) {
  console.error(`\n逐文件编译产物无法在原生 ESM 下运行：\n- ${failures.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log("\n编译产物在原生 ESM 下可加载（与 Vercel Node 运行时一致）。");
}
