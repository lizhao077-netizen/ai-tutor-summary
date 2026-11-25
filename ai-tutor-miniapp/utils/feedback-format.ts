/**
 * 将模型偶尔返回的旧式标题归一化为适合直接粘贴到微信的纯文本分区。
 * 只处理已经存在的标题和空行，不推断、拆分或补充任何课堂事实。
 *
 * 与 Web 端 lib/feedback-format.ts 逻辑一致；小程序运行时避免使用 Array.prototype.at
 * （较低基础库可能不支持），改用索引访问，行为完全相同。
 */

const SECTION_ALIASES: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: "本节内容", aliases: ["本节内容", "课堂内容", "上课内容", "今天讲了"] },
  {
    canonical: "课堂表现",
    aliases: ["课堂表现", "课堂状态", "学生表现", "孩子状态", "学情表现", "课堂表现与试卷分析"],
  },
  { canonical: "学习建议", aliases: ["学习建议", "课后建议", "巩固建议"] },
  { canonical: "课后作业", aliases: ["课后作业", "作业安排", "作业"] },
  {
    canonical: "下节安排",
    aliases: ["下节安排", "下节课安排", "下节课计划", "下节课内容", "后续课程计划", "后续安排"],
  },
];

const ALIAS_TO_CANONICAL = new Map(
  SECTION_ALIASES.flatMap(({ canonical, aliases }) => aliases.map((alias) => [alias, canonical] as const)),
);

export interface FeedbackDraftSection {
  heading: string;
  body: string;
}

export interface FeedbackDraftParts {
  preamble: string;
  sections: FeedbackDraftSection[];
}

function parseHeading(line: string): { heading: string; body: string } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const bracketMatch = trimmed.match(/^【([^】]+)】\s*[：:]?\s*(.*)$/);
  if (bracketMatch) {
    const heading = ALIAS_TO_CANONICAL.get(bracketMatch[1].trim());
    return heading ? { heading, body: bracketMatch[2].trim() } : null;
  }

  const plainMatch = trimmed.match(
    /^(?:#{1,6}\s*)?(?:[一二三四五六七八九十]+[、.．]\s*)?(?:\*\*)?([^*：:]+?)(?:\*\*)?\s*(?:[：:]\s*(.*))?$/,
  );
  if (!plainMatch) return null;

  const heading = ALIAS_TO_CANONICAL.get(plainMatch[1].trim());
  return heading ? { heading, body: (plainMatch[2] ?? "").trim() } : null;
}

export function normalizeWechatFeedback(text: string): string {
  const normalizedLines: string[] = [];

  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const parsed = parseHeading(rawLine);
    if (!parsed) {
      normalizedLines.push(rawLine.trimEnd());
      continue;
    }

    while (normalizedLines[normalizedLines.length - 1] === "") normalizedLines.pop();
    normalizedLines.push(`【${parsed.heading}】`);
    if (parsed.body) normalizedLines.push(parsed.body);
  }

  return normalizedLines
    .join("\n")
    .replace(/(【(?:本节内容|课堂表现|学习建议|课后作业|下节安排)】)\n{2,}/g, "$1\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export function splitFeedbackDraft(text: string): FeedbackDraftParts {
  const normalized = normalizeWechatFeedback(text);
  const preambleLines: string[] = [];
  const sections: Array<{ heading: string; bodyLines: string[] }> = [];
  let current: { heading: string; bodyLines: string[] } | null = null;

  for (const line of normalized.split("\n")) {
    const headingMatch = line.match(/^【([^】]+)】$/);
    if (headingMatch && ALIAS_TO_CANONICAL.has(headingMatch[1])) {
      current = { heading: ALIAS_TO_CANONICAL.get(headingMatch[1]) as string, bodyLines: [] };
      sections.push(current);
    } else if (current) {
      current.bodyLines.push(line);
    } else if (line) {
      preambleLines.push(line);
    }
  }

  if (!sections.length) {
    return { preamble: "", sections: [{ heading: "课后反馈", body: normalized }] };
  }

  return {
    preamble: preambleLines.join("\n").trim(),
    sections: sections.map((section) => ({
      heading: section.heading,
      body: section.bodyLines.join("\n").trim(),
    })),
  };
}

export function getFeedbackSectionText(section: FeedbackDraftSection): string {
  if (section.heading === "课后反馈") return section.body.trim();
  return [`【${section.heading}】`, section.body.trim()].filter(Boolean).join("\n");
}

export function joinFeedbackDraft(parts: FeedbackDraftParts): string {
  return [parts.preamble.trim(), ...parts.sections.map(getFeedbackSectionText)]
    .filter(Boolean)
    .join("\n")
    .trim();
}

export function updateFeedbackDraftSection(text: string, index: number, body: string): string {
  const parts = splitFeedbackDraft(text);
  if (!parts.sections[index]) return text;
  parts.sections[index] = { ...parts.sections[index], body };
  return joinFeedbackDraft(parts);
}
