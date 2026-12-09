export const FEEDBACK_MESSAGE_MAX = 600;
export const FEEDBACK_CONTACT_MAX = 60;

const PAGES = new Set(["home", "result", "settings", "admin"]);

export type FeedbackPayload = {
  message: string;
  contact: string | null;
  page: string;
};

export type NormalizeResult =
  | { ok: true; payload: FeedbackPayload }
  | { ok: false; error: string };

/** 去掉控制字符，压掉连续空白；保留换行以便阅读多段意见。 */
function clean(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeFeedback(raw: unknown): NormalizeResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "没有收到内容" };
  }
  const input = raw as Record<string, unknown>;
  const message = typeof input.message === "string" ? clean(input.message) : "";
  const contactRaw = typeof input.contact === "string" ? clean(input.contact) : "";
  const pageRaw = typeof input.page === "string" ? input.page.trim() : "";

  if (message.length < 2) {
    return { ok: false, error: "再多写几个字吧，两三个字不太好判断" };
  }
  if (message.length > FEEDBACK_MESSAGE_MAX) {
    return { ok: false, error: `写得太长了，精简到 ${FEEDBACK_MESSAGE_MAX} 字以内` };
  }
  if (contactRaw.length > FEEDBACK_CONTACT_MAX) {
    return { ok: false, error: "联系方式太长了" };
  }

  return {
    ok: true,
    payload: {
      message,
      contact: contactRaw || null,
      page: PAGES.has(pageRaw) ? pageRaw : "home",
    },
  };
}
