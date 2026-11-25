const DATE_VALUE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LEADING_DATE_TITLE_RE = /^(?:\d{4}年)?\d{1,2}月\d{1,2}日(?:[\u4e00-\u9fa5]{1,8})?课后反馈\s*(?:\n+|$)/;
const SUBJECTS = ["数学", "物理", "化学", "英语", "语文", "历史", "地理", "生物", "政治"] as const;

/** Return today's date in China Standard Time as YYYY-MM-DD. */
export function getTodayDateString(now = new Date()): string {
  const chinaTime = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const year = chinaTime.getUTCFullYear();
  const month = String(chinaTime.getUTCMonth() + 1).padStart(2, "0");
  const day = String(chinaTime.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatFeedbackDate(value: string): string {
  const match = value.match(DATE_VALUE_RE);
  if (!match) return "";
  return `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日`;
}

export function normalizeFeedbackSubject(value?: string | null): string {
  const cleaned = value?.trim().replace(/课$/, "") ?? "";
  return SUBJECTS.find((subject) => subject === cleaned) ?? "";
}

export function buildFeedbackDateTitle(value: string, subject?: string | null): string {
  const label = formatFeedbackDate(value);
  const safeSubject = normalizeFeedbackSubject(subject);
  return label ? `${label}${safeSubject}课后反馈` : `${safeSubject}课后反馈`;
}

/** Add one stable date title and remove a model-returned duplicate title if present. */
export function withFeedbackDate(text: string, value: string, subject?: string | null): string {
  const body = text.replace(/\r\n?/g, "\n").trim().replace(LEADING_DATE_TITLE_RE, "").trim();
  const title = buildFeedbackDateTitle(value, subject);
  return body ? `${title}\n${body}` : title;
}
