export const QUICK_INPUT_MAX_CHARS = 3_000;
export const TRANSCRIPT_INPUT_MAX_CHARS = 50_000;
export const SHORT_TRANSCRIPT_WARNING_CHARS = 800;
export const MAX_UNDERSTAND_BODY_BYTES = 512 * 1024;
export const MAX_ESTIMATED_INPUT_TOKENS = 120_000;

export type InputMode = "quick" | "transcript";
export type InputCharBucket = "lt_3k" | "3k_10k" | "10k_30k" | "30k_50k";

const TRANSCRIPT_MARKERS = [
  /(?:^|\n)\s*(?:老师|教师|学生|同学|师|生)\s*[：:]/m,
  /(?:^|\n)\s*\[?\d{1,2}:\d{2}(?::\d{2})?\]?/m,
  /(?:^|\n)\s*说话人\s*\d*\s*[：:]/m,
];

const TRANSCRIPT_SUMMARY_MARKERS = [/(?:课堂|录音)(?:总结|转写)/, /对话围绕/, /(?:发言人|讲话人)\s*\d*/];

export function looksLikeTranscript(text: string): boolean {
  const trimmed = text.trim();
  return (
    TRANSCRIPT_MARKERS.some((marker) => marker.test(trimmed)) ||
    TRANSCRIPT_SUMMARY_MARKERS.some((marker) => marker.test(trimmed))
  );
}

export function shouldWarnIncompleteTranscript(text: string, pastedAsTranscript = false): boolean {
  const trimmed = text.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length < SHORT_TRANSCRIPT_WARNING_CHARS &&
    (pastedAsTranscript || looksLikeTranscript(trimmed))
  );
}

export function detectInputMode(text: string): InputMode {
  const trimmed = text.trim();
  if (trimmed.length > QUICK_INPUT_MAX_CHARS) return "transcript";
  if (trimmed.length < 1_500) return "quick";
  return TRANSCRIPT_MARKERS.some((marker) => marker.test(trimmed)) ? "transcript" : "quick";
}

export function getInputCharBucket(length: number): InputCharBucket {
  if (length < 3_000) return "lt_3k";
  if (length < 10_000) return "3k_10k";
  if (length < 30_000) return "10k_30k";
  return "30k_50k";
}

/** Conservative tokenizer-independent guard. CJK and non-ASCII characters count as two tokens. */
export function estimateInputTokens(text: string): number {
  let weighted = 0;
  let asciiRun = 0;

  const flushAscii = () => {
    if (!asciiRun) return;
    weighted += Math.ceil(asciiRun / 4);
    asciiRun = 0;
  };

  for (const char of text) {
    if (char.charCodeAt(0) <= 0x7f) {
      asciiRun += 1;
    } else {
      flushAscii();
      weighted += 2;
    }
  }
  flushAscii();
  return weighted;
}

export function getUnderstandingInputError(input: string): string | null {
  if (!input.trim()) return "输入内容不能为空";
  if (input.length > TRANSCRIPT_INPUT_MAX_CHARS) {
    return `输入内容超过 ${TRANSCRIPT_INPUT_MAX_CHARS} 字限制`;
  }
  if (estimateInputTokens(input) > MAX_ESTIMATED_INPUT_TOKENS) {
    return "输入内容超出本次可处理范围，请适当删减后重试";
  }
  return null;
}
