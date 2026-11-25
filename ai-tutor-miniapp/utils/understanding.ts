/**
 * 三态流程「阿力理解到」— 小程序端事实与反馈重点的单一事实源。
 * 与服务端 lib/understanding.ts 的 id / label 保持一致；客户端只负责展示与选择。
 */

export type FocusId = "daily" | "exam" | "progress" | "communication";

export interface UnderstandingResult {
  subject: string | null;
  audience?: "individual" | "group" | null;
  sourceMode?: "quick" | "transcript" | null;
  classContent: string[];
  performanceTags: string[];
  performanceNote: string | null;
  homework: string | null;
  nextClass: string | null;
  focus: FocusId | null;
}

export const FOCUS_OPTIONS = ["按实际内容写", "日常课堂", "试卷与错题", "近期进步", "重点沟通"];

const FOCUS_BY_INDEX: (FocusId | null)[] = [null, "daily", "exam", "progress", "communication"];

/** picker 索引 → focus id（0 = 按实际内容写 = null）。 */
export function focusIdFromIndex(index: number): FocusId | null {
  return FOCUS_BY_INDEX[index] ?? null;
}

/** focus id → picker 索引。 */
export function focusIndexFromId(focus: FocusId | null): number {
  const i = FOCUS_BY_INDEX.indexOf(focus);
  return i >= 0 ? i : 0;
}

export function getFocusLabel(focus: FocusId | null): string {
  return FOCUS_OPTIONS[focusIndexFromId(focus)] || "按实际内容写";
}
