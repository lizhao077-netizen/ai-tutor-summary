import OpenAI from "openai";
import {
  SYSTEM_PROMPT,
  CONFIRMED_FACTS_SYSTEM_PROMPT,
  REVISION_PROMPT,
  QUICK_ACTION_REVISIONS,
} from "@/lib/prompt";
import { checkIpRateLimit, checkDailyQuota } from "@/lib/ratelimit";
import { createClient, DEFAULT_MODEL, getModelRequestError, getNonThinkingParams, isDefaultDeepSeekBase } from "@/lib/openai";
import { extractSearchMetadata } from "@/lib/search-sources";
import { creditsEnabled, finishCredit, getClientId, getCodeHash, hashGenerationFacts, isOperationId, reserveCredit } from "@/lib/credits";
import { isValidStyleId, buildStyleInstruction, type WritingStyleId } from "@/lib/writing-styles";
import { MAX_UNDERSTAND_BODY_BYTES, QUICK_INPUT_MAX_CHARS } from "@/lib/input-mode";
import {
  hasUnderstandingFacts,
  sanitizeUnderstanding,
  isFocusId,
  buildFactsBlock,
  buildFocusInstruction,
  buildUnderstandingPriorityInstruction,
  type UnderstandingResult,
  type FocusId,
} from "@/lib/understanding";

export async function POST(req: Request) {
  const userKey = req.headers.get("x-user-api-key");
  const apiBase = req.headers.get("x-api-base");
  const model = req.headers.get("x-model") || DEFAULT_MODEL;
  const modelError = getModelRequestError(userKey, apiBase, model);
  if (modelError) return new Response(modelError, { status: 400 });

  let input: string;
  let revision: string | undefined;
  let previousOutput: string | undefined;
  let homework: string | undefined;
  let nextClass: string | undefined;
  let wordCount: string | undefined;
  let supplement: string | undefined;
  let styleId: WritingStyleId | null = null;
  let understanding: UnderstandingResult | null = null;
  let focus: FocusId | null = null;
  let operationId: string | null = null;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_UNDERSTAND_BODY_BYTES) {
      return new Response("请求内容过大，请适当删减后重试", { status: 413 });
    }
    const body = JSON.parse(rawBody);
    operationId = isOperationId(body.operationId) ? body.operationId : null;
    input = body.input?.trim() ?? "";
    revision = body.revision?.trim();
    previousOutput = body.previousOutput?.trim();
    homework = body.homework?.trim();
    nextClass = body.nextClass?.trim();
    wordCount = body.wordCount?.trim();
    supplement = body.supplement?.trim();
    // 白名单校验：未知 / 非法 style 一律回退为 null（默认写法）。
    styleId = isValidStyleId(body.style) ? body.style : null;
    // 三态流程：老师核对后的结构化事实与反馈重点（均服务端白名单校验）。
    const candidateUnderstanding = sanitizeUnderstanding(body.understanding, true);
    understanding = hasUnderstandingFacts(candidateUnderstanding) ? candidateUnderstanding : null;
    focus = isFocusId(body.focus) ? body.focus : null;
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  // Confirmed understanding is the sole fact source. Raw input is optional and ignored
  // in this flow; direct generation remains limited to the original quick-note boundary.
  if (!understanding && (!input || input.length > QUICK_INPUT_MAX_CHARS)) {
    return new Response(`直接生成仅支持 ${QUICK_INPUT_MAX_CHARS} 字以内的课堂记录`, { status: 400 });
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

  let settlement: { clientId: string; operationId: string; pending: boolean } | null = null;
  if (creditsEnabled()) {
    const clientId = getClientId(req);
    if (!clientId || !operationId) return new Response("请重新打开页面并重试", { status: 400 });
    if (req.headers.has("x-credit-code") && !getCodeHash(req)) {
      return new Response("卡密格式不正确，请重新兑换", { status: 400 });
    }
    try {
      const factsHash = hashGenerationFacts(understanding
        ? { understanding, supplement: supplement || null }
        : { input, homework: homework || null, nextClass: nextClass || null, supplement: supplement || null });
      const reserved = await reserveCredit(operationId, clientId, getCodeHash(req), factsHash);
      if (!reserved.allowed) {
        const status = reserved.reason === "INSUFFICIENT_CREDITS" ? 402
          : reserved.reason === "FACTS_CHANGED" ? 422
          : reserved.reason === "IN_PROGRESS" ? 409 : 400;
        const message = status === 402 ? "本次额度已用完，请兑换卡密" :
          reserved.reason === "FACTS_CHANGED" ? "课堂事实已更改，请开始一份新反馈" :
          status === 409 ? "上一份反馈仍在生成，请稍后重试" : "额度校验失败，请检查卡密";
        return new Response(message, { status });
      }
      settlement = { clientId, operationId, pending: reserved.reason === "RESERVED" };
    } catch {
      return new Response("额度服务暂时不可用，请稍后重试", { status: 503 });
    }
  }

  let systemPrompt = understanding
    ? CONFIRMED_FACTS_SYSTEM_PROMPT
    : wordCount
      ? SYSTEM_PROMPT.replace(
        "根据课堂内容的丰富程度自适应，通常在 150~400 字之间。内容多就多写，内容少就简洁，不要刻意凑字或删减。",
        `请将本次反馈控制在约 ${wordCount} 字左右，不需要非常精确，大致接近即可。`,
        )
      : SYSTEM_PROMPT;

  // 三态流程：老师核对后的结构化事实 → 事实优先级说明 + 反馈重点（都从属于「不编造」规则）。
  const factsBlock = understanding ? buildFactsBlock(understanding) : null;
  if (understanding) {
    systemPrompt = `${systemPrompt}\n\n${buildUnderstandingPriorityInstruction()}`;
  }
  const focusInstruction = buildFocusInstruction(focus);
  if (focusInstruction) {
    systemPrompt = `${systemPrompt}\n\n【反馈重点】${focusInstruction}`;
  }

  // 可选写作风格：指令始终从属于事实与「不编造」规则，追加在系统提示词末尾。
  const styleInstruction = buildStyleInstruction(styleId);
  // 「简短一点」必须覆盖原写法的长度要求，否则 450/600 字模板会抵消精简指令。
  if (styleInstruction && revision !== "简短一点") {
    systemPrompt = `${systemPrompt}\n\n${styleInstruction}`;
  } else if (understanding && !wordCount && !revision) {
    const defaultLengthInstruction = "【默认写法】写一份完整、有教学价值且适合直接发给家长的反馈。根据已确认事实的丰富程度自然展开：简短记录要有必要的学科解释和可执行建议，详细记录优先保留真实教学过程和学生变化。不得默认压缩成极简版，也不要为凑篇幅编造经历或重复知识。";
    systemPrompt = `${systemPrompt}\n\n${defaultLengthInstruction}`;
  }

  // 用户消息：有理解结果时，只发送已确认事实 + 补充说明，不发送原始课堂记录。
  // 这从结构上保证原始记录无法把老师清除或标记「未提及」的字段重新带回反馈。
  function buildUserContent(): string {
    if (understanding && factsBlock) {
      let content = factsBlock;
      if (supplement) {
        content += `\n\n【老师补充说明】\n${supplement}`;
      }
      return content;
    }
    let content = input;
    if (homework) {
      content += `\n\n课后作业：${homework}`;
    }
    if (nextClass) {
      content += `\n\n下节课内容：${nextClass}`;
    }
    if (supplement) {
      content += `\n\n补充说明：${supplement}`;
    }
    return content;
  }

  let messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];

  if (revision && previousOutput) {
    let revisionInstruction = QUICK_ACTION_REVISIONS[revision] ?? revision;
    if (revision === "简短一点") {
      const currentChars = previousOutput.replace(/\s/g, "").length;
      const targetChars = Math.max(80, Math.round(currentChars * 0.4));
      const maxChars = Math.max(100, Math.round(currentChars * 0.45));
      revisionInstruction += ` 【本次精简长度为最高优先级】目标约 ${targetChars} 字，最多不超过约 ${maxChars} 字。不要只做同义改写；每个保留分区原则上压缩为一句，删除解释过程、例题细节、重复评价和次要修饰。允许明显减少信息量，但不得改变保留下来的事实。`;
    }
    messages = [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: buildUserContent(),
      },
      {
        role: "assistant",
        content: previousOutput,
      },
      {
        role: "user",
        content: `${REVISION_PROMPT}\n${revisionInstruction}`,
      },
    ];
  } else {
    messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: buildUserContent() },
    ];
  }

  try {
    const nativeSearchEnabled = isDefaultDeepSeekBase(apiBase)
      && (model === DEFAULT_MODEL || model === "deepseek-flash")
      && !revision;
    const params = {
      model,
      messages,
      max_tokens: 800,
      temperature: understanding ? 0.2 : 0.7,
      stream: true,
      ...(nativeSearchEnabled ? { tools: [{ type: "deepseek_web_search" }], thinking: { type: "disabled" } } : {}),
      ...getNonThinkingParams(model),
    } as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming & {
      thinking?: { type: "disabled" };
    };
    const stream = await createClient(userKey, apiBase).chat.completions.create(params);

    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        async start(controller) {
          let toolCalls: unknown;
          let annotations: unknown;
          let outputChars = 0;
          try {
            for await (const chunk of stream) {
              const extension = chunk as typeof chunk & { error?: unknown };
              if (extension.error) {
                throw new Error("Provider stream error");
              }
              const choice = chunk.choices[0];
              const extendedDelta = choice?.delta as typeof choice.delta & {
                server_tool_calls?: unknown;
                annotations?: unknown;
              } | undefined;
              if (extendedDelta?.server_tool_calls) toolCalls = extendedDelta.server_tool_calls;
              if (extendedDelta?.annotations) annotations = extendedDelta.annotations;
              const delta = choice?.delta?.content;
              if (delta) {
                outputChars += delta.length;
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content: delta })}\n\n`));
              }
            }
            if (outputChars === 0) throw new Error("Empty generation");
            if (settlement?.pending) {
              await finishCredit(settlement.operationId, settlement.clientId, true);
              settlement.pending = false;
            }
          } catch {
            if (settlement?.pending) {
              try {
                await finishCredit(settlement.operationId, settlement.clientId, false);
                settlement.pending = false;
              } catch { /* The stale reservation can be reclaimed on retry. */ }
            }
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", message: "生成中断，请重试" })}\n\n`));
            controller.close();
            return;
          }
          if (nativeSearchEnabled) {
            const metadata = extractSearchMetadata(toolCalls, annotations);
            if (metadata.sources.length) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "sources", sources: metadata.sources })}\n\n`));
            } else if (metadata.attempted) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "search_warning", message: "联网查证未取得可用来源，请核对学科知识" })}\n\n`));
            }
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      }),
      {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      },
    );
  } catch {
    if (settlement?.pending) {
      try { await finishCredit(settlement.operationId, settlement.clientId, false); } catch { /* reclaimed on retry */ }
    }
    return new Response("服务暂时不可用，请稍后重试", { status: 500 });
  }
}
