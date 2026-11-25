import OpenAI from "openai";
import { checkIpRateLimit, checkDailyQuota } from "@/lib/ratelimit";
import { createClient, DEFAULT_MODEL, getModelRequestError, getNonThinkingParams } from "@/lib/openai";
import { getSupabaseAdmin } from "@/lib/supabase";

const MAX_LENGTH = 3000;

export async function POST(req: Request) {
  const userKey = req.headers.get("x-user-api-key");
  const apiBase = req.headers.get("x-api-base");
  const model = req.headers.get("x-model") || DEFAULT_MODEL;
  const modelError = getModelRequestError(userKey, apiBase, model);
  if (modelError) return new Response(modelError, { status: 400 });

  let text: string;
  let names: string;
  let subject: string | undefined;
  try {
    const body = await req.json();
    text = body.text?.trim() ?? "";
    names = body.names?.trim() ?? "";
    subject = body.subject?.trim();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  if (!text || text.length > MAX_LENGTH) {
    return new Response(`文本为空或超过 ${MAX_LENGTH} 字限制`, { status: 400 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ipCheck = checkIpRateLimit(ip);
  if (!ipCheck.allowed) {
    return new Response(ipCheck.message, { status: 429 });
  }

  const quotaCheck = checkDailyQuota();
  if (!quotaCheck.allowed) {
    return new Response(quotaCheck.message, { status: 429 });
  }

  // 从数据库获取术语：优先匹配学科，兜底用全部
  let allTerms = "";
  try {
    const supabase = getSupabaseAdmin();
    if (subject) {
      const { data } = await supabase.from("subject_terms").select("terms").eq("subject", subject).maybeSingle();
      allTerms = (data as { terms: string } | null)?.terms || "";
    } else {
      const { data } = await supabase.from("subject_terms").select("terms");
      if (data) {
        allTerms = data.map((r: { terms: string }) => r.terms).filter(Boolean).join("\n");
      }
    }
  } catch { /* 数据库不可用时忽略 */ }

  const systemPrompt = "你是一个修正语音识别错误的助手。你的唯一任务：修正输入文本中的语音识别错误（如同音词、错别字）。只输出修正后的完整文本，禁止输出任何其他内容——不要解释、不要前缀、不要后缀、不要元数据、不要格式标记。输出必须从第一个字开始就是修正后的文本。";

  let userPrompt = "修正以下语音识别文本中的错误：";
  if (subject) {
    userPrompt += `\n\n当前学科：${subject}`;
  }
  if (names) {
    userPrompt += `\n\n正确学生姓名（只能是以下之一）：${names}`;
  }
  if (allTerms) {
    userPrompt += `\n\n正确学科术语：${allTerms}`;
  }
  userPrompt += `\n\n根据发音相似性修正，但不要改变原意和原有结构。只输出修正后的文本：\n\n${text}`;

  try {
    const params = {
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      max_tokens: 4096,
      temperature: 0.3,
      ...getNonThinkingParams(model),
    } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
      thinking?: { type: "disabled" };
    };
    const completion = await createClient(userKey, apiBase).chat.completions.create(params);

    const raw = completion.choices[0]?.message?.content ?? text;
    // 防御性回退：如果模型输出为空、仅为元数据、或明显不是修正后的文本，返回原文
    const trimmed = (raw || "").trim();
    const isMetadataEcho = /^当前学科[：:]/.test(trimmed) || /^正确学生姓名[：:]/.test(trimmed) || /^正确学科术语[：:]/.test(trimmed);
    const corrected = !trimmed || isMetadataEcho ? text : trimmed;
    return Response.json({ text: corrected });
  } catch {
    return new Response("语音修正服务暂时不可用，请稍后重试", { status: 500 });
  }
}
