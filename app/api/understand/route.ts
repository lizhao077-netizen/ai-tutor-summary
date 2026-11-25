import { checkIpRateLimit } from "@/lib/ratelimit";
import { UNDERSTANDING_MODEL, getModelRequestError } from "@/lib/openai";
import {
  MAX_UNDERSTAND_BODY_BYTES,
  getUnderstandingInputError,
} from "@/lib/input-mode";
import { extractUnderstanding } from "@/lib/understanding-extractor";

export const maxDuration = 120;

/**
 * 结构化事实抽取（三态流程 State B「阿力理解到」）。
 *
 * - 只做抽取，不持久化任何原始课堂内容（本路由不写数据库）。
 * - 只消耗单 IP 频率限制，不消耗每日生成配额：每日配额被解释为「成品反馈」配额，
 *   仅由 /api/generate 消费，避免「一次理解 + 一次生成」重复扣除同一份成品额度。
 * - 复用 createClient / 服务端模型配置，透传用户自带的 provider 头。
 */
export async function POST(req: Request) {
  const userKey = req.headers.get("x-user-api-key");
  const apiBase = req.headers.get("x-api-base");
  const model = req.headers.get("x-model") || UNDERSTANDING_MODEL;
  const modelError = getModelRequestError(userKey, apiBase, model);
  if (modelError) return new Response(modelError, { status: 400 });

  let input: string;
  let homework: string | undefined;
  let nextClass: string | undefined;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_UNDERSTAND_BODY_BYTES) {
      return new Response("请求内容过大，请适当删减后重试", { status: 413 });
    }
    const body = JSON.parse(rawBody);
    input = body.input?.trim() ?? "";
    homework = body.homework?.trim();
    nextClass = body.nextClass?.trim();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const inputError = getUnderstandingInputError(input);
  if (inputError) return new Response(inputError, { status: 400 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ipCheck = checkIpRateLimit(ip);
  if (!ipCheck.allowed) {
    return new Response(ipCheck.message, { status: 429 });
  }

  try {
    const result = await extractUnderstanding({
      input,
      homework,
      nextClass,
      userKey,
      apiBase,
      model,
    });

    return Response.json({ ...result, audience: "individual" });
  } catch (error) {
    console.error(
      "understanding extraction failed:",
      error instanceof Error ? error.message : "unknown provider error",
    );
    return new Response("理解服务暂时不可用，请稍后重试", { status: 500 });
  }
}
