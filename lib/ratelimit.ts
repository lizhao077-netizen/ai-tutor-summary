const ipRequests = new Map<string, { count: number; resetAt: number }>();

let dailyTotal = 0;
let dailyResetAt = Date.now() + 24 * 60 * 60 * 1000;

const RATE_LIMIT_PER_MIN = Number(process.env.RATE_LIMIT_PER_MIN) || 5;
const DAILY_QUOTA = Number(process.env.DAILY_QUOTA) || 200;

function nowMs() {
  return Date.now();
}

export function checkIpRateLimit(ip: string): {
  allowed: boolean;
  message?: string;
} {
  const now = nowMs();
  const entry = ipRequests.get(ip);

  if (!entry || now > entry.resetAt) {
    ipRequests.set(ip, { count: 1, resetAt: now + 60_000 });
    return { allowed: true };
  }

  if (entry.count >= RATE_LIMIT_PER_MIN) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    return {
      allowed: false,
      message: `请求过于频繁，请 ${retryAfter} 秒后重试`,
    };
  }

  entry.count++;
  return { allowed: true };
}

// ─── 学科检测的模型兜底预算 ───
// 客户端在输入变化时就会调用 /api/detect-subject（800ms 防抖），频率远高于生成。
// 关键词命中是纯本地计算、零成本；只有关键词未命中时的模型调用需要预算，
// 因此用独立计数，越限时由调用方静默降级，不占用生成侧的 5 次/分钟额度。

const subjectRequests = new Map<string, { count: number; resetAt: number }>();

const SUBJECT_MODEL_PER_MIN = Number(process.env.SUBJECT_MODEL_PER_MIN) || 20;
const SUBJECT_MODEL_DAILY = Number(process.env.SUBJECT_MODEL_DAILY) || 500;

let subjectDailyTotal = 0;
let subjectDailyResetAt = Date.now() + 24 * 60 * 60 * 1000;

/** 返回是否允许这次模型兜底调用；调用方越限时应静默返回空学科。 */
export function checkSubjectFallbackBudget(ip: string): boolean {
  const now = nowMs();
  if (now > subjectDailyResetAt) {
    subjectDailyTotal = 0;
    subjectDailyResetAt = now + 24 * 60 * 60 * 1000;
  }
  if (subjectDailyTotal >= SUBJECT_MODEL_DAILY) return false;

  const entry = subjectRequests.get(ip);
  if (!entry || now > entry.resetAt) {
    subjectRequests.set(ip, { count: 1, resetAt: now + 60_000 });
    subjectDailyTotal++;
    return true;
  }
  if (entry.count >= SUBJECT_MODEL_PER_MIN) return false;
  entry.count++;
  subjectDailyTotal++;
  return true;
}

/** 仅供测试与运维重置使用。 */
export function resetSubjectFallbackBudget() {
  subjectRequests.clear();
  subjectDailyTotal = 0;
  subjectDailyResetAt = nowMs() + 24 * 60 * 60 * 1000;
}

// ─── 意见反馈的独立预算 ───
// 反馈与生成共用额度会让刚做完几份反馈的老师发不出意见，
// 因此单独计数：同一个 IP 每分钟 3 条、每天 20 条。
const feedbackRequests = new Map<string, { count: number; resetAt: number }>();
const FEEDBACK_PER_MIN = 3;
const FEEDBACK_PER_DAY = 20;
let feedbackDailyTotal = 0;
let feedbackDailyResetAt = Date.now() + 24 * 60 * 60 * 1000;

export function checkFeedbackRateLimit(ip: string): { allowed: boolean; message?: string } {
  const now = nowMs();
  if (now > feedbackDailyResetAt) {
    feedbackDailyTotal = 0;
    feedbackDailyResetAt = now + 24 * 60 * 60 * 1000;
  }
  if (feedbackDailyTotal >= FEEDBACK_PER_DAY) {
    return { allowed: false, message: "今天收到的意见已经很多了，明天再发给我吧" };
  }

  const entry = feedbackRequests.get(ip);
  if (!entry || now > entry.resetAt) {
    feedbackRequests.set(ip, { count: 1, resetAt: now + 60_000 });
    feedbackDailyTotal++;
    return { allowed: true };
  }
  if (entry.count >= FEEDBACK_PER_MIN) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    return { allowed: false, message: `发得有点快，${retryAfter} 秒后再试一次` };
  }
  entry.count++;
  feedbackDailyTotal++;
  return { allowed: true };
}

/** 仅供测试与运维重置使用。 */
export function resetFeedbackRateLimit() {
  feedbackRequests.clear();
  feedbackDailyTotal = 0;
  feedbackDailyResetAt = nowMs() + 24 * 60 * 60 * 1000;
}

export function resetDailyQuota() {
  dailyTotal = 0;
  dailyResetAt = nowMs() + 24 * 60 * 60 * 1000;
}

export function checkDailyQuota(): { allowed: boolean; message?: string } {
  const now = nowMs();

  if (now > dailyResetAt) {
    dailyTotal = 0;
    dailyResetAt = now + 24 * 60 * 60 * 1000;
  }

  if (dailyTotal >= DAILY_QUOTA) {
    return {
      allowed: false,
      message: "今日使用次数已达上限，请明天再试",
    };
  }

  dailyTotal++;
  return { allowed: true };
}
