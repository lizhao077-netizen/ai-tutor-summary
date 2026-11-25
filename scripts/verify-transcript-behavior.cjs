const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");

function loadTypeScriptModule(relativePath) {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: filename,
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(output, filename);
  return loaded.exports;
}

const inputMode = loadTypeScriptModule("lib/input-mode.ts");
assert.equal(inputMode.detectInputMode("今天讲了圆周运动"), "quick");
assert.equal(inputMode.detectInputMode("老师：开始上课\n学生：我不明白".repeat(100)), "transcript");
assert.equal(inputMode.detectInputMode("普通详细记录".repeat(700)), "transcript");
assert.equal(inputMode.shouldWarnIncompleteTranscript("老师：先看第一题\n学生：好的"), true);
assert.equal(inputMode.shouldWarnIncompleteTranscript("普通课后记录，今天学习状态不错。"), false);
assert.equal(inputMode.shouldWarnIncompleteTranscript("普通粘贴内容", true), true);
assert.equal(inputMode.shouldWarnIncompleteTranscript("老师：" + "完整课堂内容".repeat(150)), false);
assert.equal(inputMode.getInputCharBucket(2999), "lt_3k");
assert.equal(inputMode.getInputCharBucket(3000), "3k_10k");
assert.equal(inputMode.getInputCharBucket(10000), "10k_30k");
assert.equal(inputMode.getInputCharBucket(30000), "30k_50k");
assert.equal(inputMode.getUnderstandingInputError(""), "输入内容不能为空");
assert.match(inputMode.getUnderstandingInputError("课".repeat(50001)), /50000/);
assert.equal(inputMode.getUnderstandingInputError("课".repeat(50000)), null);

const webPage = fs.readFileSync(path.join(root, "app/page.tsx"), "utf8");
const miniPage = fs.readFileSync(path.join(root, "ai-tutor-miniapp/pages/index/index.ts"), "utf8");
const analytics = fs.readFileSync(path.join(root, "lib/analytics.ts"), "utf8");
const miniAnalytics = fs.readFileSync(path.join(root, "ai-tutor-miniapp/services/analytics.ts"), "utf8");
const generateRoute = fs.readFileSync(path.join(root, "app/api/generate/route.ts"), "utf8");
const understandRoute = fs.readFileSync(path.join(root, "app/api/understand/route.ts"), "utf8");
const extractor = fs.readFileSync(path.join(root, "lib/understanding-extractor.ts"), "utf8");
const prompt = fs.readFileSync(path.join(root, "lib/understanding.ts"), "utf8");
const generationPrompt = fs.readFileSync(path.join(root, "lib/prompt.ts"), "utf8");
const openai = fs.readFileSync(path.join(root, "lib/openai.ts"), "utf8");

function section(source, start, end) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);
  assert.ok(startIndex >= 0 && endIndex > startIndex, `missing source section ${start}`);
  return source.slice(startIndex, endIndex);
}

assert.ok(!section(webPage, "const handleGenerateFromUnderstanding", "const handleDirectGenerate").includes("input: input.trim()"));
assert.ok(!section(miniPage, "onWriteToParent()", "onDirectGenerate()").includes("input: this.data.input.trim()"));
assert.ok(section(webPage, "const handleQuickAction", "const handleRegenerate").includes("understanding ? {} :"));
assert.ok(section(miniPage, "async onQuickAction", "onRegenerate()").includes("this.data.understanding ? {} :"));
assert.ok(generateRoute.includes("if (!understanding &&"), "confirmed facts must make raw input optional");
assert.ok(generateRoute.includes("hasUnderstandingFacts(candidateUnderstanding)"), "empty facts cannot bypass the direct generation boundary");
assert.ok(generateRoute.includes("if (understanding && factsBlock)"), "generation must prefer confirmed facts");
assert.ok(analytics.includes('inputText: ""'), "Web must not log raw classroom input");
assert.ok(miniAnalytics.includes('inputText: ""'), "miniapp must not log raw classroom input");
assert.ok(analytics.includes("inputLength: isTranscript ? 0 : inputLength"));
assert.ok(understandRoute.includes("MAX_UNDERSTAND_BODY_BYTES"));
assert.ok(understandRoute.includes("getUnderstandingInputError"));
assert.ok(understandRoute.includes("export const maxDuration = 120"));
assert.ok(!understandRoute.includes("sourceMode: inputMode"), "understand route must not override the model's input type");
assert.ok(extractor.includes("response_format: { type: \"json_object\" }"));
assert.ok(openai.includes('model.startsWith("deepseek-v4-")'));
assert.ok(openai.includes('thinking: { type: "disabled" as const }'));
assert.ok(extractor.includes("getNonThinkingParams(options.model)"));
assert.ok(generateRoute.includes("getNonThinkingParams(model)"), "streaming generation must disable DeepSeek V4 thinking");
assert.ok(generateRoute.includes("understanding\n    ? CONFIRMED_FACTS_SYSTEM_PROMPT"));
for (const boundary of ["学习建议", "作业只写老师确认布置的内容", "没有课堂表现、作业或下节安排", "班课", "斜率、面积", "请家长督促"]) {
  assert.ok(generationPrompt.includes(boundary), `confirmed-facts prompt missing: ${boundary}`);
}
assert.ok(extractor.includes("return directExtractUnderstanding(options)"), "first release should retain one extraction boundary");
assert.ok(openai.includes('DEFAULT_MODEL = "deepseek-v4-flash"'));
for (const boundary of ["可以解释已确认主题", "不得把「容易漏力」具体化", "学科常识都不能补出课堂事件", "AI总结", "班课整体", "教师后来纠正", "通读全文"]) {
  assert.ok(prompt.includes(boundary), `generation fact boundary missing: ${boundary}`);
}
const understanding = loadTypeScriptModule("lib/understanding.ts");
const grouped = understanding.sanitizeUnderstanding({
  subject: "物理",
  audience: "group",
  classContent: ["运动学图像"],
  performanceNote: "班级整体能够跟上讲解",
});
assert.equal(grouped.audience, "group");
assert.match(understanding.buildFactsBlock(grouped), /反馈对象：班课\/班级整体/);
assert.equal(understanding.sanitizeUnderstanding({ audience: "unknown" }).audience, null);
assert.equal(understanding.sanitizeUnderstanding({ sourceMode: "transcript" }).sourceMode, "transcript");
assert.equal(understanding.sanitizeUnderstanding({ sourceMode: "unknown" }).sourceMode, null);
const transcriptPrompt = understanding.buildUnderstandUserPrompt("开场" + "课堂内容".repeat(1_000) + "结尾布置作业");
assert.match(transcriptPrompt, /课堂记录原文/);
assert.match(transcriptPrompt, /结尾布置作业/);
assert.ok(!transcriptPrompt.includes("课堂结尾复核片段"));
assert.ok(!transcriptPrompt.includes("结尾布置候选原句"));
assert.equal(understanding.buildUnderstandSystemPrompt(), understanding.UNDERSTAND_SYSTEM_PROMPT);
assert.ok(understanding.sanitizeUnderstanding({ classContent: ["课堂细节".repeat(300)] }, true).classContent[0].length > 200);
assert.ok(understanding.sanitizeUnderstanding({ classContent: Array.from({ length: 12 }, (_, i) => `item${i}`) }, true).classContent.length > 10);
assert.ok(generateRoute.includes("sanitizeUnderstanding(body.understanding, true)"), "Generate must preserve all confirmed facts");
assert.ok(generateRoute.includes("currentChars * 0.4"), "shorter action should target about 40% of the current draft");
assert.ok(generateRoute.includes("revision !== \"简短一点\""), "shorter action should override the selected style length");
assert.ok(generateRoute.includes("简短记录要有必要的学科解释"), "no-template default should expand a short record without inventing events");
assert.ok(!generateRoute.includes("500～600 字"), "no-template default must not impose a fixed length");
assert.ok(!generateRoute.includes("181～320 字"), "no-template default must not fall back to the old WeChat corpus range");
assert.ok(generateRoute.includes("不得默认压缩成极简版"));
assert.ok(prompt.includes("audience 和 focus 由老师在确认页选择，你一律返回 null"), "the model must not choose individual versus group");
assert.ok(understandRoute.includes('audience: "individual"'), "each understanding result should default to individual tutoring");
assert.ok(generateRoute.includes("temperature: understanding ? 0.2 : 0.7"));
assert.ok(prompt.includes("不能视为未提供"));
assert.ok(!prompt.includes('homework?.trim() || "未提供"'));
for (const rule of ["题干", "假设", "自问自答", "多学生", "最终仍需巩固", "重复讲解"]) {
  assert.ok(prompt.includes(rule), `transcript prompt missing rule: ${rule}`);
}

const cases = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/transcript-quality-cases.json"), "utf8"));
assert.equal(cases.length, 20, "quality set must contain exactly 20 cases");
assert.equal(new Set(cases.map((item) => item.id)).size, 20, "quality case ids must be unique");
for (const item of cases) {
  assert.ok(item.category && item.transcript && item.expect, `${item.id} must be complete`);
}

console.log("Transcript boundary checks passed; 20 quality cases are ready for model evaluation.");
