import OpenAI from "openai";
import { createClient, DEFAULT_MODEL, getModelRequestError, getNonThinkingParams } from "@/lib/openai";
import { detectSubjectByKeywords, SUBJECT_OPTIONS } from "@/lib/subject-detection";
import { checkSubjectFallbackBudget } from "@/lib/ratelimit";

const SUBJECT_LIST = SUBJECT_OPTIONS.join("、");

export async function POST(req: Request) {
  const userKey = req.headers.get("x-user-api-key");
  const apiBase = req.headers.get("x-api-base");
  const model = req.headers.get("x-model") || DEFAULT_MODEL;
  const modelError = getModelRequestError(userKey, apiBase, model);
  if (modelError) return new Response(modelError, { status: 400 });

  let text: string;
  try {
    const body = await req.json();
    text = body.text?.trim() ?? "";
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  if (!text || text.length < 2) {
    return Response.json({ subject: "" });
  }

  const localSubject = detectSubjectByKeywords(text);
  if (localSubject) {
    return Response.json({ subject: localSubject });
  }

  // 关键词未命中才走模型；这是本接口唯一的成本路径，且客户端会随输入高频调用，
  // 因此单独计预算。越限时静默返回空学科——学科徽标是增强信息，不能打断主流程。
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!checkSubjectFallbackBudget(ip)) {
    return Response.json({ subject: "" });
  }

  const systemPrompt = `你是一个学科分类助手。根据用户输入的教学内容，判断属于以下哪个学科：${SUBJECT_LIST}。只输出学科名称，不要添加任何解释。如果无法判断，输出"未知"。`;

  try {
    const params = {
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text.slice(0, 200) },
      ],
      max_tokens: 10,
      temperature: 0.1,
      ...getNonThinkingParams(model),
    } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
      thinking?: { type: "disabled" };
    };
    const completion = await createClient(userKey, apiBase).chat.completions.create(params);

    const raw = completion.choices[0]?.message?.content ?? "";
    const subject = raw.trim();
    // 验证是否在合法学科列表中
    if ((SUBJECT_OPTIONS as readonly string[]).includes(subject)) {
      return Response.json({ subject });
    }
    return Response.json({ subject: "" });
  } catch {
    return Response.json({ subject: "" });
  }
}
