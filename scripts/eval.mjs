#!/usr/bin/env node
/**
 * Quality check for the analysis pipeline, on a small labelled set.
 *
 * It runs the *same* code path as production (parseMailBody → /api pipeline →
 * verifyOutput), so the numbers are about the product, not a toy. With no key
 * it measures the rule-based demo analyser; with a key it measures the model.
 *
 * Reported metrics are deliberately coarse:
 *   recall    - of the actions a human found, how many did it find
 *   precision - of the actions it reported, how many a human would accept
 *   located   - share of field evidence that could be uniquely located (not a
 *               quality score for wording, but it is what makes the UI honest)
 *   due       - of matched actions with a due date, how many got the date right
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const envFile = path.join(root, ".env");
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(envFile);
  } catch {
    /* no .env is fine */
  }
}
process.env.MAILPET_QUIET = "1";

const cases = (await import("../eval/cases.mjs")).default;
const { parseMailBody, clampParagraphs } = await import("../src/lib/mail.ts");
const { analyze } = await import("../api/_lib/analyze.ts");
const { bodyVersion, selectionHash } = await import("../api/_lib/shared/hash.ts");
const { LIMITS } = await import("../api/_lib/shared/contract.ts");

const mode = process.env.MAILPET_MOCK === "0" && process.env.DEEPSEEK_API_KEY ? "live" : "demo";
const rows = [];
let goldTotal = 0;
let predictedTotal = 0;
let matchedTotal = 0;
let truePositive = 0;
let fieldsTotal = 0;
let fieldsLocated = 0;
let dueGold = 0;
let dueOk = 0;
let classificationOk = 0;

for (const testCase of cases) {
  const parsed = parseMailBody(testCase.body);
  const blocks = clampParagraphs(parsed.paragraphs, LIMITS.maxParagraphs, LIMITS.maxCodePoints);
  const paragraphs = blocks.map((entry) => entry.paragraph);
  const hash = await selectionHash(paragraphs);
  const request = {
    requestId: crypto.randomUUID(),
    bodyVersion: await bodyVersion(testCase.body),
    selectionHash: hash,
    paragraphs,
    locale: testCase.id === "english-review" ? "en-US" : "zh-CN",
    timeZone: "Asia/Shanghai",
    sentAt: testCase.sentAt,
  };

  const result = await analyze({ body: JSON.stringify(request), ip: `eval-${testCase.id}`, origin: null, env: process.env });
  const response = result.body;
  if (result.status !== 200 || !response.actions) {
    rows.push({ id: testCase.id, error: `HTTP ${result.status}` });
    continue;
  }

  const predictions = response.actions.map((action) => ({
    text: `${action.action.value ?? ""} ${action.action.evidence?.quote ?? ""}`,
    due: action.dueRaw.value ?? "",
    used: false,
    checks: [action.action.check, action.owner.check, action.dueRaw.check],
  }));

  let matched = 0;
  for (const gold of testCase.actions) {
    const hit = predictions.find((prediction) => !prediction.used && prediction.text.includes(gold.keyword));
    if (!hit) continue;
    hit.used = true;
    matched += 1;
    if (gold.due) {
      dueGold += 1;
      if (hit.due.includes(gold.due)) dueOk += 1;
    }
  }

  const truePositives = predictions.filter((prediction) => prediction.used).length;
  truePositive += truePositives;
  matchedTotal += matched;
  goldTotal += testCase.actions.length;
  predictedTotal += predictions.length;
  for (const prediction of predictions) {
    for (const check of prediction.checks) {
      fieldsTotal += 1;
      if (check === "located") fieldsLocated += 1;
    }
  }

  const classification = response.classification.value;
  const classificationCorrect = classification === testCase.classification;
  if (classificationCorrect) classificationOk += 1;

  rows.push({
    id: testCase.id,
    classification,
    classificationCorrect,
    gold: testCase.actions.length,
    predicted: predictions.length,
    matched,
    fields: predictions.length * 3,
    located: predictions.reduce((sum, prediction) => sum + prediction.checks.filter((check) => check === "located").length, 0),
  });
}

const pct = (value) => `${Math.round(value * 100)}%`;
const recall = goldTotal === 0 ? 1 : matchedTotal / goldTotal;
const precision = predictedTotal === 0 ? 1 : truePositive / predictedTotal;

const width = Math.max(...rows.map((row) => String(row.id).length), 20);
const pad = (value, width_) => String(value).padEnd(width_);

console.log(`\nMailPet 分析质量 · 模式=${mode} · 用例=${cases.length}\n`);
console.log(`${pad("case", width)}  cls   gold/pred  recall  located  fields`);
for (const row of rows) {
  if (row.error) {
    console.log(`${pad(row.id, width)}  ERROR ${row.error}`);
    continue;
  }
  console.log(
    `${pad(row.id, width)}  ${row.classificationCorrect ? "✓  " : "✗  "}  ${row.gold}/${row.predicted}       ` +
      `${row.gold === 0 ? "  - " : pct(row.matched / row.gold).padStart(5)}   ${String(row.located).padStart(2)}/${row.fields}   `,
  );
}

console.log(`\n动作召回率 recall     ${pct(recall)}  (${matchedTotal}/${goldTotal})`);
console.log(`动作精确率 precision  ${pct(precision)}  (${truePositive}/${predictedTotal})`);
console.log(`分类正确                 ${pct(classificationOk / cases.length)}  (${classificationOk}/${cases.length})`);
console.log(`证据唯一可定位           ${fieldsTotal === 0 ? "-" : pct(fieldsLocated / fieldsTotal)}  (${fieldsLocated}/${fieldsTotal})`);
console.log(`期限识别正确             ${dueGold === 0 ? "-" : pct(dueOk / dueGold)}  (${dueOk}/${dueGold})`);

if (mode === "demo") {
  console.log(
    "\n注意：这是规则分析（没有模型 key）的基线，只用来确认管线通畅，" +
      "不代表真实模型的表现。配好 DEEPSEEK_API_KEY 后重跑同一命令即可得到模型指标。",
  );
}

mkdirSync(path.join(root, ".tmp"), { recursive: true });
const outFile = path.join(root, ".tmp", `eval-${mode}.json`);
writeFileSync(
  outFile,
  JSON.stringify({ mode, cases: rows, recall, precision, classification: classificationOk / cases.length, located: fieldsTotal ? fieldsLocated / fieldsTotal : null, due: dueGold ? dueOk / dueGold : null }, null, 2),
);
console.log(`\n明细已写入 ${path.relative(root, outFile)}`);

// A floor, not a target: it fails only when the pipeline regresses. The demo
// analyser is intentionally simple, so the bar is low; the real model should
// clear it easily.
if (process.argv.includes("--assert")) {
  const floors = { recall: 0.75, precision: 0.6, classification: 0.7 };
  const failures = [];
  if (recall < floors.recall) failures.push(`recall ${pct(recall)} < ${pct(floors.recall)}`);
  if (precision < floors.precision) failures.push(`precision ${pct(precision)} < ${pct(floors.precision)}`);
  if (classificationOk / cases.length < floors.classification) failures.push(`classification ${pct(classificationOk / cases.length)} < ${pct(floors.classification)}`);
  if (failures.length > 0) {
    console.error(`\n质量门槛未通过：${failures.join("；")}`);
    process.exitCode = 1;
  } else {
    console.log(`\n质量门槛通过（recall ≥ ${pct(floors.recall)}，precision ≥ ${pct(floors.precision)}，classification ≥ ${pct(floors.classification)}）`);
  }
}
