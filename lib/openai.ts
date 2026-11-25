import OpenAI from "openai";

export const DEFAULT_BASE_URL = "https://api.deepseek.com/v1";
export const DEFAULT_MODEL = "deepseek-v4-flash";
export const UNDERSTANDING_MODEL = "deepseek-v4-flash";

const ALLOWED_API_BASES = new Set([
  DEFAULT_BASE_URL,
  "https://api.openai.com/v1",
  "https://open.bigmodel.cn/api/paas/v4",
  "https://dashscope.aliyuncs.com/compatible-mode/v1",
  "https://api.moonshot.cn/v1",
]);
const DEEPSEEK_MODELS = new Set(["deepseek-v4-flash", "deepseek-v4-pro", "deepseek-flash"]);

function canonicalApiBase(baseUrl?: string | null): string | null {
  try {
    const url = new URL(baseUrl?.trim() || DEFAULT_BASE_URL);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.port) return null;
    const base = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    return ALLOWED_API_BASES.has(base) ? base : null;
  } catch {
    return null;
  }
}

export function isDefaultDeepSeekBase(baseUrl?: string | null): boolean {
  return canonicalApiBase(baseUrl) === DEFAULT_BASE_URL;
}

export function getModelRequestError(userKey: string | null, baseUrl: string | null, model: string): string | null {
  const base = canonicalApiBase(baseUrl);
  if (!base) return "不支持该 API 地址";
  if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/.test(model)) return "模型名称无效";
  if (base !== DEFAULT_BASE_URL && !userKey?.trim()) return "自定义模型服务需要使用自己的 API Key";
  if (base === DEFAULT_BASE_URL && !DEEPSEEK_MODELS.has(model)) return "不支持该 DeepSeek 模型";
  if (!userKey?.trim() && model !== DEFAULT_MODEL) return "服务端密钥仅支持默认模型";
  return null;
}

export function getNonThinkingParams(model: string) {
  return model.startsWith("deepseek-v4-")
    ? { thinking: { type: "disabled" as const } }
    : {};
}

export function createClient(userKey?: string | null, baseUrl?: string | null) {
  const base = canonicalApiBase(baseUrl);
  if (!base || (base !== DEFAULT_BASE_URL && !userKey?.trim())) {
    throw new Error("Invalid model API configuration");
  }
  const key = userKey || process.env.DEEPSEEK_API_KEY;
  return new OpenAI({
    apiKey: key,
    baseURL: base,
  });
}
