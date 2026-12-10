#!/usr/bin/env node
/**
 * End-to-end check against a *deployed* instance.
 *
 *   node scripts/verify-deployed.mjs https://mailpet-xxx.vercel.app
 *   # behind a proxy: HTTPS_PROXY=http://127.0.0.1:7890 NODE_USE_ENV_PROXY=1 node scripts/...
 *
 * It answers the only question that matters after deploying: can Outlook actually
 * load this, and can the analysis endpoint produce verified evidence?
 */
const base = (process.argv[2] ?? "http://127.0.0.1:4173").replace(/\/+$/, "");
const { selectionHash, bodyVersion } = await import("../api/_lib/shared/hash.ts");
const { parseMailBody } = await import("../src/lib/mail.ts");

const paragraphs = parseMailBody(
  [
    "各位同学：",
    "请在 12 月 10 日之前把小组分工表发给我确认。",
    "祝好",
    "王敏",
  ].join("\n\n"),
).paragraphs.map((entry) => entry.paragraph);

let failed = false;
const ok = (label, detail) => console.log(`  ✓ ${label.padEnd(10)} ${detail}`);
const bad = (label, detail) => {
  failed = true;
  console.log(`  ✗ ${label.padEnd(10)} ${detail}`);
};

async function get(path) {
  const response = await fetch(`${base}${path}`, { redirect: "follow" });
  return { response, text: await response.text() };
}

console.log(`\n验证 ${base}\n`);

// 1. The pane itself
try {
  const { response, text } = await get("/");
  if (response.status === 200 && /MailPet/.test(text)) ok("页面", `200 · ${(text.length / 1024).toFixed(1)} KB · 含 MailPet`);
  else bad("页面", `${response.status} · 内容里没有 MailPet（是不是被 Deployment Protection 拦住了？）`);
} catch (error) {
  bad("页面", `无法访问：${error.message}`);
}

// 2. Manifest — the file Outlook consumes
try {
  const { response, text } = await get("/manifest.xml");
  const host = text.match(/<SourceLocation DefaultValue="(https?:\/\/[^/"]+)/)?.[1] ?? null;
  if (response.status !== 200) bad("manifest", `HTTP ${response.status}`);
  else if (!text.includes("<OfficeApp")) bad("manifest", "返回的不是加载项清单");
  else if (!host) bad("manifest", "找不到 SourceLocation 的绝对地址");
  else if (host !== base) bad("manifest", `清单里的地址是 ${host}，与你访问的 ${base} 不一致（重新部署或改 PUBLIC_HOST）`);
  else ok("manifest", `200 · text/xml · 指向 ${host}`);
} catch (error) {
  bad("manifest", `无法访问：${error.message}`);
}

// 3. Health: does it have a key?
let mode = null;
try {
  const { response, text } = await get("/api/health");
  const health = JSON.parse(text);
  mode = health.mode;
  if (response.status === 200 && health.ok) {
    ok("health", `mode=${health.mode} model=${health.model} key=${health.keyFormat ?? "?"}`);
    if (health.mode !== "live") {
      console.log("    ⚠ 当前不是真实模型：在 Vercel 环境变量里配置 DEEPSEEK_API_KEY 后重新部署");
    }
    if (health.keyFormat === "suspicious" || health.keyFormat === "untrimmed") {
      console.log("    ⚠ key 形态可疑（可能多了空格/引号，或不是 sk- 开头），请重新粘贴后重新部署");
    }
  } else bad("health", `${response.status} ${text.slice(0, 120)}`);
} catch (error) {
  bad("health", `无法访问：${error.message}`);
}

// 4. One real analysis round-trip
try {
  const request = {
    requestId: crypto.randomUUID(),
    bodyVersion: await bodyVersion(paragraphs.map((p) => p.text).join("\n")),
    selectionHash: await selectionHash(paragraphs),
    paragraphs,
    locale: "zh-CN",
    timeZone: "Asia/Shanghai",
    sentAt: "2026-12-02T01:15:00.000Z",
  };
  const response = await fetch(`${base}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json();
  if (response.status !== 200) {
    bad("analyze", `${response.status} ${payload.code ?? ""} ${payload.retryable ? "(可重试)" : ""}${payload.detail ? ` · ${payload.detail}` : ""}`);
  } else {
    const actions = payload.actions ?? [];
    let located = 0;
    let slicesOk = 0;
    for (const action of actions) {
      for (const field of [action.action, action.owner, action.dueRaw]) {
        if (field.check === "located" && field.evidence) {
          located += 1;
          const paragraph = paragraphs.find((p) => p.id === field.evidence.paragraphId);
          if (paragraph && paragraph.text.slice(field.evidence.start, field.evidence.end) === field.evidence.quote) slicesOk += 1;
        }
      }
    }
    const fields = actions.length * 3;
    if (actions.length === 0) bad("analyze", "200 但没提取到事项（检查选段或模型）");
    else if (slicesOk !== located) bad("analyze", `偏移对不上：${slicesOk}/${located} 段切片与引文一致`);
    else ok("analyze", `200 · ${actions.length} 件事 · ${located}/${fields} 个字段已定位 · 偏移全部正确`);
  }
} catch (error) {
  bad("analyze", `请求失败：${error.message}`);
}

console.log(failed ? "\n有项目未通过，按上面的提示修。\n" : `\n全部通过。下一步：把 ${base}/manifest.xml 旁加载进 Outlook。\n`);
process.exitCode = failed ? 1 : 0;
