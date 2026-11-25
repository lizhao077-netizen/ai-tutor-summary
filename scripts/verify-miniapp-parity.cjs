/**
 * Deterministic mini-program parity + static validation script.
 *
 * Run: node scripts/verify-miniapp-parity.cjs
 *
 * Covers:
 *   1. JSON parse of every *.json under ai-tutor-miniapp.
 *   2. Non-declaration TypeScript transpilation (syntax check) of every *.ts (excluding *.d.ts).
 *   3. WXML safety: no `.trim(` in expressions, no multi-line start tags / quoted-attribute newlines,
 *      and no visible "AI" text in WXML.
 *   4. Parity with the Web single-source-of-truth modules (lib/writing-styles.ts, lib/performance.ts,
 *      lib/feedback-format.ts): exact style ids/labels/approxLength/full, performance groups + selection
 *      semantics, and heading normalization.
 *
 * The mini modules under ai-tutor-miniapp/utils are self-contained (no wx imports), so they can be
 * transpiled and loaded with the same technique as scripts/verify-template-behavior.cjs.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const miniappRoot = path.join(root, "ai-tutor-miniapp");

let failures = 0;
function ok(cond, msg) {
  if (cond) {
    console.log(`  PASS  ${msg}`);
  } else {
    failures += 1;
    console.error(`  FAIL  ${msg}`);
  }
}

function loadTypeScriptModule(relativePath) {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(output, filename);
  return loaded.exports;
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// ── 1. JSON parse ──
console.log("1. JSON parse (all *.json under ai-tutor-miniapp)");
for (const file of walk(miniappRoot).filter((f) => f.endsWith(".json"))) {
  try {
    JSON.parse(fs.readFileSync(file, "utf8"));
    ok(true, `${path.relative(root, file)} parses`);
  } catch (e) {
    ok(false, `${path.relative(root, file)} parses — ${e.message}`);
  }
}

// ── 2. Non-declaration TypeScript transpilation ──
console.log("\n2. TS transpilation (all *.ts except *.d.ts)");
for (const file of walk(miniappRoot).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"))) {
  const source = fs.readFileSync(file, "utf8");
  const result = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      reportDiagnostics: true,
    },
    reportDiagnostics: true,
    fileName: file,
  });
  const errors = (result.diagnostics || []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  ok(errors.length === 0, `${path.relative(root, file)} transpiles without syntax errors${errors.length ? " (" + errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")).join("; ") + ")" : ""}`);
}

// ── 3. WXML safety ──
console.log("\n3. WXML newline / start-tag / visible-AI safety");
for (const file of walk(miniappRoot).filter((f) => f.endsWith(".wxml"))) {
  const rel = path.relative(root, file);
  const source = fs.readFileSync(file, "utf8");
  ok(!source.includes(".trim("), `${rel} has no .trim() in expressions`);
  let badLine = -1;
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lastLt = line.lastIndexOf("<");
    const lastGt = line.lastIndexOf(">");
    // A `<` with no matching `>` later on the same line means a start tag (or quoted attr) spans lines.
    if (lastLt !== -1 && lastLt > lastGt) {
      badLine = i + 1;
      break;
    }
  }
  ok(badLine === -1, `${rel} has no multi-line start tag / quoted-attr newline${badLine !== -1 ? " (line " + badLine + ")" : ""}`);
  ok(!source.includes("AI"), `${rel} has no visible "AI" text`);
}

// ── 4. Parity with Web source of truth ──
console.log("\n4. Parity with Web single source of truth");

const webStyles = loadTypeScriptModule("lib/writing-styles.ts");
const miniStyles = loadTypeScriptModule("ai-tutor-miniapp/utils/writing-styles.ts");
const webPerf = loadTypeScriptModule("lib/performance.ts");
const miniPerf = loadTypeScriptModule("ai-tutor-miniapp/utils/performance.ts");
const webFmt = loadTypeScriptModule("lib/feedback-format.ts");
const miniFmt = loadTypeScriptModule("ai-tutor-miniapp/utils/feedback-format.ts");
const webDate = loadTypeScriptModule("lib/feedback-date.ts");
const miniDate = loadTypeScriptModule("ai-tutor-miniapp/utils/feedback-date.ts");

ok(miniStyles.WRITING_STYLES.length === 4, "mini has exactly four writing styles");
ok(
  JSON.stringify(miniStyles.WRITING_STYLES.map((s) => s.id)) === JSON.stringify(webStyles.WRITING_STYLES.map((s) => s.id)),
  "mini style ids match Web (concise/detailed/natural/structured)",
);
for (let i = 0; i < webStyles.WRITING_STYLES.length; i++) {
  const w = webStyles.WRITING_STYLES[i];
  const m = miniStyles.WRITING_STYLES[i];
  ok(m.label === w.label, `mini label[${i}] "${m.label}" === Web "${w.label}"`);
  ok(m.approxLength === w.approxLength, `mini approxLength[${i}] "${m.approxLength}" === Web`);
  ok(m.full === w.full, `mini full[${i}] identical to Web`);
  ok(m.full.length > 100, `mini full[${i}] is a complete example (${m.full.length} chars)`);
}

ok(
  JSON.stringify(miniPerf.PERFORMANCE_GROUPS) === JSON.stringify(webPerf.PERFORMANCE_GROUPS),
  "mini PERFORMANCE_GROUPS identical to Web (5 groups + options + soft expressions)",
);
ok(miniPerf.PERFORMANCE_COMMON_GROUP_COUNT === webPerf.PERFORMANCE_COMMON_GROUP_COUNT, "common-group count matches Web");

// Selection semantics (same-group replace, cross-group combine, cancel).
let sel = miniPerf.updatePerformanceSelection({}, "state", "上课认真");
sel = miniPerf.updatePerformanceSelection(sel, "interaction", "主动提问");
ok(JSON.stringify(sel) === JSON.stringify({ state: "上课认真", interaction: "主动提问" }), "cross-group selection combines");
sel = miniPerf.updatePerformanceSelection(sel, "state", "偶尔走神");
ok(JSON.stringify(sel) === JSON.stringify({ state: "偶尔走神", interaction: "主动提问" }), "same-group reselect replaces");
sel = miniPerf.updatePerformanceSelection(sel, "state", null);
ok(JSON.stringify(sel) === JSON.stringify({ interaction: "主动提问" }), "cancel removes only current group");

// Unified classroom-performance resolution: confirmed note + custom + selected; empty omitted.
const selectedOnly = miniPerf.resolvePerformance({ modelNote: "模型理解内容", modelTags: ["模型标签"], selections: { state: "上课认真", interaction: "主动提问" }, custom: "" });
ok(selectedOnly.note === "模型理解内容；上课认真；能够主动提问", "confirmed note and selected options merge");
ok(selectedOnly.tags.length === 0, "selected options clear model tags");
const customAndSelected = miniPerf.resolvePerformance({ modelNote: "模型理解内容", modelTags: ["模型标签"], selections: { state: "上课认真" }, custom: "今天愿意自己讲解思路" });
ok(customAndSelected.note === "模型理解内容；今天愿意自己讲解思路；上课认真", "confirmed note, custom text and selected options merge");
ok(customAndSelected.note.includes("模型理解内容"), "unified classroom-performance field preserves confirmed note");
const empty = miniPerf.resolvePerformance({ modelNote: null, modelTags: [], selections: {}, custom: "" });
ok(empty.note === null, "empty performance resolves to null (omitted)");

const miniConfigSource = fs.readFileSync(path.join(root, "ai-tutor-miniapp/utils/config.ts"), "utf8");
const miniInputSource = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/input-area/input-area.ts"), "utf8");
ok(miniConfigSource.includes("MAX_INPUT_LENGTH: 50000"), "mini config input limit is 50000");
ok(miniInputSource.includes("value: CONFIG.MAX_INPUT_LENGTH"), "mini input component uses the shared input limit");
const miniUnderstandingSource = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/understanding-view/understanding-view.wxml"), "utf8");
ok(miniUnderstandingSource.includes('showPerformance="{{false}}"'), "mini State B hides duplicate performance field");
ok(miniUnderstandingSource.includes("这份反馈写给"), "mini State B shows the audience selector");
ok(miniUnderstandingSource.includes('data-value="individual"'), "mini audience selector includes individual tutoring");
ok(miniUnderstandingSource.includes('data-value="group"'), "mini audience selector includes group class");
const miniUnderstandingFieldsSource = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/understanding-fields/understanding-fields.wxml"), "utf8");
ok(miniUnderstandingFieldsSource.includes('wx:if="{{understanding.homework}}"'), "mini hides homework when it was not mentioned");
ok(miniUnderstandingFieldsSource.includes('wx:if="{{understanding.nextClass}}"'), "mini hides next class when it was not mentioned");
ok(!miniUnderstandingFieldsSource.includes('placeholder="未提及"'), "mini does not render unmentioned placeholders");
const miniDraftWxml = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/draft-view/draft-view.wxml"), "utf8");
const miniDraftWxss = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/draft-view/draft-view.wxss"), "utf8");
ok(miniDraftWxml.includes("<swiper"), "mini result modules use a horizontal swiper");
ok(miniDraftWxml.includes('next-margin="64rpx"'), "mini swiper reveals the next card as a swipe affordance");
ok(miniDraftWxml.includes("editingIndex === index"), "mini result cards are read-only until edit is selected");
ok(miniDraftWxml.includes("onEditSection"), "mini each result card provides an edit action");
ok(miniDraftWxml.includes(">复制</text>"), "mini each result card has a compact copy action");
ok(miniDraftWxml.includes("一键复制全部"), "mini keeps one-tap full feedback copy");
ok(miniDraftWxml.includes("dv-dot-active"), "mini shows which result card is active");
ok(miniDraftWxml.includes('maxlength="-1"'), "mini draft editing is not capped by textarea default length");
ok(miniDraftWxss.includes("overflow-y: auto"), "mini long draft editor enables vertical scrolling");
const miniIndexWxml = fs.readFileSync(path.join(root, "ai-tutor-miniapp/pages/index/index.wxml"), "utf8");
const miniIndexWxss = fs.readFileSync(path.join(root, "ai-tutor-miniapp/pages/index/index.wxss"), "utf8");
ok(!miniIndexWxml.includes("有什么想告诉家长的？"), "mini home removes the redundant large prompt");
ok(!miniIndexWxml.includes('picker mode="date"'), "mini home removes the date bar");
ok(
  miniIndexWxml.indexOf('class="card home-input-card"') < miniIndexWxml.indexOf("<writing-styles"),
  "mini home places classroom input before optional writing styles",
);
ok(miniIndexWxml.includes('bindaudiencechange="onAudienceChange"'), "mini page receives audience changes");
ok(miniIndexWxml.includes('bindtap="onPasteClipboard"'), "mini transcript hint provides a paste button");
ok(miniIndexWxml.includes('bindtap="onClearInput"'), "mini input footer provides a clear button");
ok(miniIndexWxss.includes(".clear-input") && miniIndexWxss.includes("#dc4c4c"), "mini clear button uses a red destructive-action color");
ok(!miniIndexWxml.includes("{{input.length}}/50000"), "mini home does not permanently show the character count");
const miniIndexTs = fs.readFileSync(path.join(root, "ai-tutor-miniapp/pages/index/index.ts"), "utf8");
const miniIndexJson = JSON.parse(fs.readFileSync(path.join(root, "ai-tutor-miniapp/pages/index/index.json"), "utf8"));
ok(miniIndexTs.includes('this.data.understanding?.audience ?? "individual"'), "mini retains the teacher audience selection and defaults to individual tutoring");
ok(miniIndexTs.includes("wx.getClipboardData"), "mini paste button reads clipboard text");
ok(miniIndexTs.includes("shouldWarnIncompleteTranscript"), "mini organize flow warns about a possibly incomplete short transcript");
ok(miniIndexJson.enableShareAppMessage === true, "mini home enables sharing to friends");
ok(miniIndexJson.enableShareTimeline === true, "mini home enables timeline sharing");
ok(miniIndexTs.includes('path: "/pages/index/index"'), "mini share opens a clean home page without lesson content");
ok(miniIndexTs.includes('query: ""'), "mini timeline share does not include editing content");
const miniVoiceWxss = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/voice-bar/voice-bar.wxss"), "utf8");
ok(miniVoiceWxss.includes("min-width: 0"), "mini voice controls can shrink within narrow screens");
const miniGenerateButtonWxss = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/generate-btn/generate-btn.wxss"), "utf8");
ok(miniGenerateButtonWxss.includes("position: fixed"), "mini organize button stays fixed at viewport bottom");
ok(miniGenerateButtonWxss.includes("safe-area-inset-bottom"), "mini fixed organize bar respects the device safe area");
ok(
  miniDate.withFeedbackDate("【本节内容】\n圆周运动", "2026-08-21") ===
    webDate.withFeedbackDate("【本节内容】\n圆周运动", "2026-08-21"),
  "mini date title formatting matches Web",
);
ok(
  miniDate.withFeedbackDate("【本节内容】\n圆周运动", "2026-08-21", "物理") ===
    webDate.withFeedbackDate("【本节内容】\n圆周运动", "2026-08-21", "物理"),
  "mini subject-aware title formatting matches Web",
);
ok(
  miniDate.withFeedbackDate("2026年8月20日化学课后反馈\n\n【课堂表现】\n上课认真", "2026-08-21", "物理") ===
    "2026年8月21日物理课后反馈\n【课堂表现】\n上课认真",
  "mini replaces an old date title instead of duplicating it",
);

// Heading normalization parity.
const normalizationCases = [
  [
    "**课堂内容**\n圆周运动\n\n二、课堂状态\n上课认真\n\n课后作业：完成两道题\n\n【下节课计划】\n继续练习",
    "【本节内容】\n圆周运动\n【课堂表现】\n上课认真\n【课后作业】\n完成两道题\n【下节安排】\n继续练习",
  ],
  ["今天整体完成得不错。\n\n向心力方向还需要巩固。", "今天整体完成得不错。\n向心力方向还需要巩固。"],
  ["# 上课内容\n函数\n\n## 作业\n三道题", "【本节内容】\n函数\n【课后作业】\n三道题"],
];
for (const [input] of normalizationCases) {
  ok(
    miniFmt.normalizeWechatFeedback(input) === webFmt.normalizeWechatFeedback(input),
    `normalizeWechatFeedback matches Web for input (${input.replace(/\n/g, "\\n").slice(0, 40)}…)`,
  );
}
const cardDraftSample = "2026年8月25日物理课后反馈\n【本节内容】\n圆周运动\n【课堂表现】\n上课认真";
ok(
  JSON.stringify(miniFmt.splitFeedbackDraft(cardDraftSample)) === JSON.stringify(webFmt.splitFeedbackDraft(cardDraftSample)),
  "mini card splitting matches Web",
);
ok(
  miniFmt.updateFeedbackDraftSection(cardDraftSample, 1, "主动提问") ===
    webFmt.updateFeedbackDraftSection(cardDraftSample, 1, "主动提问"),
  "mini card editing and full-draft rebuilding match Web",
);
ok(
  miniFmt.normalizeWechatFeedback(normalizationCases[0][0]) === normalizationCases[0][1],
  "legacy headings normalize to canonical WeChat headings",
);

console.log("");
if (failures > 0) {
  console.error(`RESULT: ${failures} assertion(s) FAILED`);
  process.exit(1);
} else {
  console.log("RESULT: all mini-program parity assertions passed");
}
