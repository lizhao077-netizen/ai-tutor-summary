/**
 * 反馈文本分段解析 — 移植自 Web 版 ResultView
 */
export interface Section {
  label: string;
  content: string;
}

const PLACEHOLDER_VALUES = ["", "无", "暂无", "待定", "未提供"];

export function parseSections(text: string): Section[] {
  const regex = /\*\*(课堂内容|课堂表现|课后作业|下节课计划)\*\*/g;
  const matches = Array.from(text.matchAll(regex));

  if (matches.length === 0) {
    return [{ label: "", content: text }];
  }

  const sections: Section[] = [];
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const label = match[1];
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
    const content = text.slice(start, end).trim();

    // 过滤占位内容的可选模块
    if ((label === "课后作业" || label === "下节课计划") && PLACEHOLDER_VALUES.includes(content)) {
      continue;
    }
    sections.push({ label, content });
  }

  return sections;
}
