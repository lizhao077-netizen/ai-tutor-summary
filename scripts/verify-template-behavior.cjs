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

const styles = loadTypeScriptModule("lib/writing-styles.ts");
const performance = loadTypeScriptModule("lib/performance.ts");
const prompt = loadTypeScriptModule("lib/prompt.ts");
const feedbackFormat = loadTypeScriptModule("lib/feedback-format.ts");
const feedbackDate = loadTypeScriptModule("lib/feedback-date.ts");
const subjectDetection = loadTypeScriptModule("lib/subject-detection.ts");

assert.equal(styles.WRITING_STYLES.length, 4, "首页必须有四条参考写法");
assert.deepEqual(
  styles.WRITING_STYLES.map((style) => style.id),
  ["concise", "detailed", "natural", "structured"],
  "稳定 ID 不应变化",
);
for (const style of styles.WRITING_STYLES) {
  assert.ok(style.full.length > 100, `${style.id} 必须提供完整示例`);
  const instruction = styles.buildStyleInstruction(style.id);
  assert.ok(instruction.length > 0, `${style.id} 必须有服务端写法指令`);
  assert.ok(!instruction.includes(style.full), `${style.id} 的完整示例不得进入模型指令`);
}
assert.match(styles.buildStyleInstruction("structured"), /知识之间怎样联系/);
assert.match(styles.buildStyleInstruction("structured"), /通用分析不能写成孩子已暴露的问题/);
assert.match(styles.buildStyleInstruction("concise"), /只给一个最关键动作/);

const sampleFactTerms = ["完形填空", "有机推断", "机械波", "阶段练习卷"];
for (const style of styles.WRITING_STYLES) {
  const instruction = styles.buildStyleInstruction(style.id);
  for (const term of sampleFactTerms) {
    assert.ok(!instruction.includes(term), `写法指令不得携带示例事实：${term}`);
  }
}

const cardDraft = "2026年8月25日物理课后反馈\n【本节内容】\n圆周运动\n【课堂表现】\n上课认真\n【课后作业】\n完成两道题";
const cardParts = feedbackFormat.splitFeedbackDraft(cardDraft);
assert.equal(cardParts.preamble, "2026年8月25日物理课后反馈", "日期标题应保留在模块卡片之外");
assert.deepEqual(cardParts.sections.map((section) => section.heading), ["本节内容", "课堂表现", "课后作业"]);
assert.equal(feedbackFormat.joinFeedbackDraft(cardParts), cardDraft, "卡片拆分后复制全部格式必须保持不变");
assert.equal(
  feedbackFormat.updateFeedbackDraftSection(cardDraft, 1, "课堂互动积极"),
  cardDraft.replace("上课认真", "课堂互动积极"),
  "单张卡片编辑必须回写完整草稿",
);
assert.equal(
  feedbackFormat.getFeedbackSectionText(cardParts.sections[1]),
  "【课堂表现】\n上课认真",
  "单张卡片复制应包含模块标题",
);

let selections = {};
selections = performance.updatePerformanceSelection(selections, "state", "上课认真");
selections = performance.updatePerformanceSelection(selections, "interaction", "主动提问");
assert.deepEqual(selections, { state: "上课认真", interaction: "主动提问" }, "跨组选择应组合");
selections = performance.updatePerformanceSelection(selections, "state", "偶尔走神");
assert.deepEqual(selections, { state: "偶尔走神", interaction: "主动提问" }, "同组新选择应替换旧选择");
selections = performance.updatePerformanceSelection(selections, "state", null);
assert.deepEqual(selections, { interaction: "主动提问" }, "取消时只移除当前组");

const selectedOnly = performance.resolvePerformance({
  modelNote: "模型理解内容",
  modelTags: ["模型标签"],
  selections: { state: "上课认真", interaction: "主动提问" },
  custom: "",
});
assert.equal(selectedOnly.note, "模型理解内容；上课认真；能够主动提问");
assert.deepEqual(selectedOnly.tags, [], "老师选择后不得混回模型标签");

const customAndSelected = performance.resolvePerformance({
  modelNote: "模型理解内容",
  modelTags: ["模型标签"],
  selections: { state: "上课认真" },
  custom: "今天愿意自己讲解思路",
});
assert.equal(customAndSelected.note, "模型理解内容；今天愿意自己讲解思路；上课认真");
assert.ok(customAndSelected.note.includes("模型理解内容"), "统一课堂表现字段不得丢失老师确认过的模型理解内容");

const empty = performance.resolvePerformance({
  modelNote: null,
  modelTags: [],
  selections: {},
  custom: "",
});
assert.equal(empty.note, null, "没有课堂表现事实时必须省略");

const pageSource = fs.readFileSync(path.join(root, "app/page.tsx"), "utf8");
const generateButtonSource = fs.readFileSync(path.join(root, "app/components/GenerateButton.tsx"), "utf8");
const draftViewSource = fs.readFileSync(path.join(root, "app/components/DraftView.tsx"), "utf8");
assert.ok(!pageSource.includes("有什么想告诉家长的？"), "Web 首页不应再显示重复的大标题提问");
assert.ok(pageSource.includes("maxLength={TRANSCRIPT_INPUT_MAX_CHARS}"), "Web 课堂记录输入上限必须使用统一的课堂转写上限");
assert.ok(pageSource.includes("navigator.clipboard.readText"), "Web 粘贴按钮必须读取剪贴板文字");
assert.ok(pageSource.includes("onClick={pasteFromClipboard}"), "Web 录音总结提示附近必须提供粘贴按钮");
assert.ok(pageSource.includes("style: selectedStyle ?? undefined"), "生成请求必须只发送写法 ID");
assert.ok(!pageSource.includes("style.full"), "页面不得把模板全文放入生成请求");
assert.ok(
  !pageSource.includes("WritingStyles"),
  "参考写法卡片不再出现在首页（改到结果页以「换一种说法」提供）",
);
assert.ok(pageSource.includes('label="整理成家长反馈"'), "首页主按钮文案必须是「整理成家长反馈」");
assert.ok(pageSource.includes("换一种说法"), "结果页必须提供「换一种说法」入口");
assert.ok(
  pageSource.includes("理解完成直接生成，不再强制停在"),
  "理解成功后必须直接进入结果，不再强制停在事实确认页",
);
assert.ok(pageSource.includes('audience: understanding?.audience ?? "individual"'), "Web 整理时必须保留已选授课对象，未选择时默认一对一");
assert.ok(pageSource.includes("onAudienceChange={handleAudienceChange}"), "Web 必须把老师选择的授课形式传入理解页");
assert.ok(generateButtonSource.includes("fixed inset-x-0 bottom-0"), "Web 帮我整理按钮必须固定在当前屏幕底部");
assert.ok(generateButtonSource.includes("safe-area-inset-bottom"), "Web 固定底栏必须避开手机安全区");
assert.ok(draftViewSource.includes("snap-x snap-mandatory"), "Web 结果模块必须支持横向吸附滑动");
assert.ok(draftViewSource.includes("min-w-[88%]"), "Web 卡片必须露出下一张以提示横向滑动");
assert.ok(draftViewSource.includes('editingIndex === index'), "Web 结果卡片必须默认只读并按需进入编辑状态");
assert.ok(draftViewSource.includes('"编辑"'), "Web 每张结果卡片必须提供编辑入口");
assert.ok(draftViewSource.includes('复制\n'), "Web 每张结果卡片必须支持紧凑的单独复制");
assert.ok(draftViewSource.includes("一键复制全部"), "Web 必须保留完整反馈一键复制");

const understandingViewSource = fs.readFileSync(path.join(root, "app/components/UnderstandingView.tsx"), "utf8");
assert.ok(understandingViewSource.includes("showPerformance={false}"), "State B 不得重复渲染独立孩子状态字段");
for (const text of ["这份反馈写给", "一对一", "班课"]) {
  assert.ok(understandingViewSource.includes(text), `State B 必须显示授课形式选择：${text}`);
}
const understandingFieldsSource = fs.readFileSync(path.join(root, "app/components/UnderstandingFields.tsx"), "utf8");
assert.ok(understandingFieldsSource.includes("{understanding.homework && ("), "Web 未提及作业时必须隐藏该行");
assert.ok(understandingFieldsSource.includes("{understanding.nextClass && ("), "Web 未提及下节课时必须隐藏该行");
assert.ok(!understandingFieldsSource.includes('placeholder="未提及"'), "Web 不应再显示未提及占位文案");
assert.ok(draftViewSource.includes("overflow-y-auto"), "Web 长草稿编辑区必须支持内部滚动");

assert.equal(feedbackDate.formatFeedbackDate("2026-08-21"), "2026年8月21日", "日期必须显示为中文年月日");
assert.equal(
  feedbackDate.withFeedbackDate("【本节内容】\n圆周运动", "2026-08-21"),
  "2026年8月21日课后反馈\n【本节内容】\n圆周运动",
  "最终微信文本必须以所选日期开头",
);
assert.equal(
  feedbackDate.withFeedbackDate("【本节内容】\n圆周运动", "2026-08-21", "物理"),
  "2026年8月21日物理课后反馈\n【本节内容】\n圆周运动",
  "识别到科目时标题必须包含科目",
);
assert.equal(
  feedbackDate.withFeedbackDate("【本节内容】\n圆周运动", "2026-08-21", "未知学科"),
  "2026年8月21日课后反馈\n【本节内容】\n圆周运动",
  "未确认的科目不得进入标题",
);
assert.equal(
  feedbackDate.withFeedbackDate("2026年8月20日化学课后反馈\n\n【课堂表现】\n上课认真", "2026-08-21", "物理"),
  "2026年8月21日物理课后反馈\n【课堂表现】\n上课认真",
  "重新生成时不得重复或保留旧日期标题",
);
assert.ok(!pageSource.includes("<LessonDatePicker"), "Web 首页不应再显示日期栏");
assert.ok(pageSource.includes("onClick={clearInput}"), "Web 输入区必须提供一键清空按钮");
assert.ok(pageSource.includes("text-red-500"), "Web 清空按钮必须使用红色危险操作样式");
assert.ok(!pageSource.includes('input.length.toLocaleString("zh-CN")'), "Web 首页不应常驻显示输入字数");
assert.ok(pageSource.includes("shouldWarnIncompleteTranscript"), "Web 整理前必须检查疑似未完成的短转写");
assert.equal(subjectDetection.detectSubjectByKeywords("讲解牛顿第二定律与受力分析"), "物理");
assert.equal(subjectDetection.detectSubjectByKeywords("完形填空和七选五错题讲评"), "英语");
assert.equal(subjectDetection.detectSubjectByKeywords("今天完成阶段练习"), null, "没有可靠术语时不得猜科目");

for (const heading of ["【本节内容】", "【课堂表现】", "【学习建议】", "【课后作业】", "【下节安排】"]) {
  assert.ok(prompt.SYSTEM_PROMPT.includes(heading), `生成规则必须包含微信分区：${heading}`);
}
assert.ok(prompt.SYSTEM_PROMPT.includes("段落之间不要插入空白行"), "生成规则必须要求微信正文连续排版");
assert.ok(prompt.SYSTEM_PROMPT.includes("没有事实的分区必须连标题一起省略"), "缺失事实必须整段省略");
assert.ok(prompt.REVISION_PROMPT.includes("微信纯文本分区"), "快捷修改必须保留微信分区排版");
assert.ok(prompt.SYSTEM_PROMPT.includes("上课日期和已识别科目统一添加"), "模型不得自行生成日期或科目标题");

const formatted = feedbackFormat.normalizeWechatFeedback(`**课堂内容**\n圆周运动\n\n二、课堂状态\n上课认真\n\n学习建议：注意方向判断\n\n课后作业：完成两道题\n\n【下节课计划】\n继续练习`);
assert.equal(
  formatted,
  `【本节内容】\n圆周运动\n【课堂表现】\n上课认真\n【学习建议】\n注意方向判断\n【课后作业】\n完成两道题\n【下节安排】\n继续练习`,
  "旧标题必须稳定归一化为微信纯文本分区",
);
assert.equal(
  feedbackFormat.normalizeWechatFeedback("今天整体完成得不错。\n\n向心力方向还需要巩固。"),
  "今天整体完成得不错。\n向心力方向还需要巩固。",
  "没有标题的老师正文只折叠空白行，不得改写内容",
);

console.log("Template and performance behavior checks passed.");
