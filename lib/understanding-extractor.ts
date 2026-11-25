import OpenAI from "openai";
import { createClient, getNonThinkingParams } from "@/lib/openai";
import {
  buildUnderstandSystemPrompt,
  buildUnderstandUserPrompt,
  hasUnderstandingFacts,
  sanitizeUnderstanding,
  type UnderstandingResult,
} from "@/lib/understanding";

type ExtractUnderstandingOptions = {
  input: string;
  homework?: string;
  nextClass?: string;
  userKey?: string | null;
  apiBase?: string | null;
  model: string;
};

function parseUnderstandingJson(raw: string): unknown {
  let jsonText = raw.trim();
  const fence = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) jsonText = fence[1].trim();

  try {
    return JSON.parse(jsonText);
  } catch {
    const start = jsonText.indexOf("{");
    const end = jsonText.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("unparseable understanding JSON");
    return JSON.parse(jsonText.slice(start, end + 1));
  }
}

async function directExtractUnderstanding(
  options: ExtractUnderstandingOptions,
): Promise<UnderstandingResult> {
  const params = {
    model: options.model,
    messages: [
      { role: "system", content: buildUnderstandSystemPrompt() },
      {
        role: "user",
        content: buildUnderstandUserPrompt(
          options.input,
          options.homework,
          options.nextClass,
        ),
      },
    ],
    max_tokens: 2_400,
    temperature: 0.1,
    response_format: { type: "json_object" },
    ...getNonThinkingParams(options.model),
  } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
    thinking?: { type: "disabled" };
  };

  const completion = await createClient(options.userKey, options.apiBase).chat.completions.create(params);
  const parsed = parseUnderstandingJson(completion.choices[0]?.message?.content ?? "");
  const result = sanitizeUnderstanding(parsed, true);
  if (!hasUnderstandingFacts(result)) throw new Error("invalid understanding shape");
  return result;
}

/**
 * Stable extraction boundary. The first release uses one direct long-context call;
 * chunked extraction can be added here later without changing the route contract.
 */
export async function extractUnderstanding(
  options: ExtractUnderstandingOptions,
): Promise<UnderstandingResult> {
  return directExtractUnderstanding(options);
}
