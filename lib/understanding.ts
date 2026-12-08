/**
 * 三态流程「阿力理解到」— 结构化事实抽取与反馈重点的单一事实源。
 *
 * Web 端、小程序端与 /api/understand、/api/generate 共用这里的类型与白名单。
 * 产品概念：理解结果只承载「事实」，绝不承载「推断」。缺失信息一律 null / 空数组，
 * 由前端显示「未提及」；反馈重点（focus）只改变强调方向，绝不改变事实。
 *
 * 注意：focus 由老师在 State B 选择，不由模型推断（模型永远返回 null）。
 */

import { type InputMode } from "@/lib/input-mode";

export type FocusId = "daily" | "exam" | "progress" | "communication";
export type AudienceScope = "individual" | "group";

export interface UnderstandingResult {
  subject: string | null;
  audience?: AudienceScope | null;
  sourceMode?: InputMode | null;
  classContent: string[];
  performanceTags: string[];
  performanceNote: string | null;
  homework: string | null;
  nextClass: string | null;
  focus: FocusId | null;
}

export const FOCUS_IDS: FocusId[] = ["daily", "exam", "progress", "communication"];

export const FOCUS_LABELS: Record<FocusId, string> = {
  daily: "日常课堂",
  exam: "试卷与错题",
  progress: "近期进步",
  communication: "重点沟通",
};

export function isFocusId(value: unknown): value is FocusId {
  return typeof value === "string" && (FOCUS_IDS as string[]).includes(value);
}

function isAudienceScope(value: unknown): value is AudienceScope {
  return value === "individual" || value === "group";
}

function isInputMode(value: unknown): value is InputMode {
  return value === "quick" || value === "transcript";
}

export function getFocusLabel(value: FocusId | null | undefined): string {
  if (!value) return "";
  return FOCUS_LABELS[value];
}

// ─── 校验 / 规范化 ───

function cleanString(value: unknown, maxLen?: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t ? (maxLen === undefined ? t : t.slice(0, maxLen)) : null;
}

function cleanStringArray(value: unknown, maxItems?: number, maxLen?: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const t = item.trim();
    if (!t) continue;
    out.push(maxLen === undefined ? t : t.slice(0, maxLen));
    if (maxItems !== undefined && out.length >= maxItems) break;
  }
  return out;
}

/**
 * 将任意模型输出规范化 / 校验为合法的 UnderstandingResult。
 * 非对象返回 null；字段级宽松（非字符串 → null / 空数组），未知 focus 回退 null。
 * 同时兼容模型的 snake_case 输出（class_content / performance_tags / next_class）。
 * Understand 和已确认事实的 Generate 路径使用 preserveDetails 保留完整字段。
 */
export function sanitizeUnderstanding(raw: unknown, preserveDetails = false): UnderstandingResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    subject: cleanString(r.subject, preserveDetails ? undefined : 50),
    audience: isAudienceScope(r.audience) ? r.audience : null,
    sourceMode: isInputMode(r.sourceMode ?? r.source_mode) ? (r.sourceMode ?? r.source_mode) as InputMode : null,
    classContent: cleanStringArray(r.classContent ?? r.class_content, preserveDetails ? undefined : 10, preserveDetails ? undefined : 200),
    performanceTags: cleanStringArray(r.performanceTags ?? r.performance_tags, preserveDetails ? undefined : 10, preserveDetails ? undefined : 30),
    performanceNote: cleanString(r.performanceNote ?? r.performance_note, preserveDetails ? undefined : 300),
    homework: cleanString(r.homework, preserveDetails ? undefined : 300),
    nextClass: cleanString(r.nextClass ?? r.next_class, preserveDetails ? undefined : 200),
    focus: isFocusId(r.focus) ? r.focus : null,
  };
}

export function hasUnderstandingFacts(value: UnderstandingResult | null): value is UnderstandingResult {
  if (!value) return false;
  return Boolean(
    value.classContent.length
      || value.performanceTags.length
      || value.performanceNote
      || value.homework
      || value.nextClass,
  );
}

// ─── 理解抽取提示词 ───

export const UNDERSTAND_SYSTEM_PROMPT = `你是老师的课堂记录整理助手。阅读用户给出的完整原文，理解它是一句速记、多段笔记、录音转写还是混合材料；不要因为长短、说话人格式或关键词预设内容性质。只提取可以从原文确认的课堂事实，不写给家长的反馈。

先在内部梳理整节课的时间顺序、主要授课对象、教师与学生的发言，以及前后内容的联系，再输出一个 JSON 对象。不要输出分析过程、解释或 markdown。

抽取要求：
1. classContent 只写实际讲授的课堂内容和方法，不放学生表现。按相互关联的概念群组织完整要点：同一主题下的定义、推导、公式与应用合在一起，实验原理与处理方法也合在一起；保留不同主题，不逐题罗列公式、例题或转写中的每一轮重复讲解。不要只看开头或结尾，也不要把整节课压成笼统标签。classContent 中不得出现引号引用的原话或台词原文，涉及举例只概括它在练什么。
2. performanceNote 只记述能明确归属当前学生的可观察表现：最初困难、提问或解题过程、教师如何引导、后续变化、最终仍需巩固的地方。教师正常讲解、设问或引导本身不能证明学生不会、参与度低或需要帮助；只有学生的回答、提问、解题行为明确支持时才写这种判断。证据不足就留空；不要根据一次表现推断长期能力、态度或性格。performanceTags 只用原文支持的学生行为或学习状态简短标签，不把知识点当作表现标签。
3. 对多说话人、多学生、旁人串音和转写错误，先辨清归属。不能确定属于当前学生的表现不要写进其状态；班课整体事实也不要写成某个学生的个人表现。
4. 区分真实课堂事件与题干、教材、引语、假设、举例、角色扮演和教师自问自答。引用原句、例句、示范台词只概括说明它在练什么，不要把其中的要求原样搬进 classContent（例如写「用虚拟语气情景对话做示范」，而不是照抄对话里出现的“背课文”这类要求）。转写工具生成的“AI总结”或免责声明不是课堂原始证据；有实际对话时以对话为准。
5. 作业只写最终真实布置给学生的课后事项；下节课只写教师明确说出的后续教学安排。通读全文寻找分散的安排，区分“下次检查作业”与“下节课讲什么”；未明确提及就返回 null。
6. 教师后来纠正或取消了前面的说法时采用最终口径；学生先错后对时同时保留进步和仍有的限制，不夸成完全掌握。
7. 保持学科概念、公式、数量、正负号和时间条件原样准确。转写中的断句、代词、数字或算式含混时，不猜测学生具体算错了哪个数、用了哪一步方法；可保留明确的困难类别，不写无法核实的例题细节。不凭常识补充作业、安排、成果或家长行动。不确定的事实宁可留空，不把推测写成确定事实。
8. audience 和 focus 由老师在确认页选择，你一律返回 null。sourceMode 只反映原文性质：有连续师生对话或录音转写内容时为 transcript；速记、笔记和整理后的课堂总结为 quick。它不影响事实抽取，也不是安全判断。

固定 JSON 字段，不增删：{"subject":null,"audience":null,"sourceMode":"quick","classContent":[],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}。subject 可填明确学科名称；没有的信息用 null 或空数组。事实丰富时保留必要细节，不按固定条数或字数裁剪。`;

export function buildUnderstandSystemPrompt(): string {
  return UNDERSTAND_SYSTEM_PROMPT;
}

export function buildUnderstandUserPrompt(
  input: string,
  homework?: string,
  nextClass?: string,
): string {
  const independentFacts: string[] = [];
  if (homework?.trim()) independentFacts.push(`- 课后作业：${homework.trim()}`);
  if (nextClass?.trim()) independentFacts.push(`- 下节课：${nextClass.trim()}`);

  let prompt = "";
  if (independentFacts.length) {
    prompt += `老师已在独立字段中提供的已知信息（直接采用，不要重复抽取）：\n${independentFacts.join("\n")}\n\n`;
  }
  prompt += "没有单独列出的字段仍须从下面的课堂记录中如实抽取，不能视为未提供。\n\n";
  prompt += `课堂记录原文（请完整阅读）：\n${input}`;
  return prompt;
}

// ─── 生成提示词组装（事实优先级） ───

/**
 * 老师核对确认后的事实块，作为生成的最权威（且唯一）来源。
 * 只列出「已确认、有内容」的字段；为空的字段不出现，仅在末尾统一标记「未提及、必须省略」，
 * 从结构上杜绝模型把缺失字段写回正文。
 */
export function buildFactsBlock(u: UnderstandingResult): string {
  const lines: string[] = [
    "【已确认的课堂事实】（以下为老师核对确认的全部事实；未列出的字段表示「未提及」，最终反馈中必须整段省略）",
  ];
  if (u.audience === "group") lines.push("- 反馈对象：班课/班级整体");
  if (u.audience === "individual") lines.push("- 反馈对象：单个学生");
  const classContent = u.classContent.length ? u.classContent.join("；") : "";
  if (classContent) lines.push(`- 今天讲了：${classContent}`);
  const tags = u.performanceTags.length ? `（${u.performanceTags.join("、")}）` : "";
  const performanceNote = u.performanceNote ? `${u.performanceNote}${tags}` : tags ? `标签：${tags}` : "";
  if (performanceNote) lines.push(`- 孩子状态：${performanceNote}`);
  if (u.homework) lines.push(`- 作业安排：${u.homework}`);
  if (u.nextClass) lines.push(`- 下节课：${u.nextClass}`);

  const missing: string[] = [];
  if (!classContent) missing.push("今天讲了");
  if (!performanceNote) missing.push("孩子状态");
  if (!u.homework) missing.push("作业安排");
  if (!u.nextClass) missing.push("下节课");
  if (missing.length) lines.push(`【未提及，必须省略】${missing.join("、")}`);
  return lines.join("\n");
}

/** 反馈重点指令：只改变强调方向，绝不改变或编造事实。null 返回空串（按实际内容写）。 */
export function buildFocusInstruction(focus: FocusId | null): string {
  if (!focus) return "";
  switch (focus) {
    case "daily":
      return "本次反馈重点放在日常课堂内容与当堂表现，如实呈现即可，不额外强调其他方面。";
    case "exam":
      return "本次反馈重点放在试卷与错题：围绕试卷内容、得分与错题情况展开。仅当课堂记录中确有试卷/错题信息时才写，不得编造。";
    case "progress":
      return "本次反馈重点放在近期进步：仅当课堂记录中确有进步迹象时才强调进步，不得凭空编造进步或表扬。";
    case "communication":
      return "本次反馈重点放在需要家长配合沟通的事项：仅基于真实存在的问题或事项提出沟通建议，不得夸大普通情况。";
  }
}

/** 当存在理解结果时，注入系统提示词的事实优先级说明。 */
export function buildUnderstandingPriorityInstruction(): string {
  return "【最高优先级：事实边界】老师已核对的「已确认的课堂事实」是本节课真实发生过什么的唯一依据。原始记录、写法示例和学科常识都不能补出课堂事件、学生表现、成绩、作业或下节安排。可以解释已确认主题对应的通用学科知识、组织学习分析并提出具体建议，但必须使用背景解释或建议语气，不能写成老师实际讲过、学生实际做过或已经布置的事。专业信息原样保真：不得把「斜率、面积」改成「斜率、截距」；不得把「容易漏力」具体化成漏了哪一种力。确认事实写“不够熟练”时不能改成“掌握较好”，也不能自行归因于某个具体题型、步骤或错误。作业与下节安排分区仅复述各自已确认字段，不加目的、学科内容、要求或推断；没有确认内容就省略。反馈重点与写法只改变表达，不改变事实。";
}
