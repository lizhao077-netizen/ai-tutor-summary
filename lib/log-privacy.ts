const ACTION_TYPES = new Set([
  "generate", "generate_complete", "generate_error", "copy", "shorter", "softer",
  "encourage", "natural", "voice_start", "voice_end", "ai_correct",
  "template_section_view", "template_swipe", "template_select", "template_change",
  "template_cancel", "valid_input_start", "understanding_submit",
  "understanding_success", "understanding_failed", "understanding_retry",
  "understanding_corrected", "generate_without_understanding", "transcript_detected",
  "transcript_help_open", "performance_edit",
]);

const STRING_FIELDS = new Set([
  "templateId", "inputMode", "charBucket", "subject", "flow", "focus",
  "copyScope", "sectionTitle", "status", "fromTemplate", "toTemplate",
  "previousTemplateId", "group",
]);
const NUMBER_FIELDS = new Set([
  "inputLength", "generationId", "generationMs", "iterationCount", "lengthDelta",
  "elapsedMs", "durationMs", "fieldCount",
]);
const BOOLEAN_FIELDS = new Set(["usedVoice", "edited", "hasHomework", "hasNextClass", "selected"]);
const CONTENT_FIELDS: Record<string, string[]> = {
  generate_complete: ["outputText"],
  copy: ["generatedText", "copiedText"],
};

export function isKnownActionType(value: unknown): value is string {
  return typeof value === "string" && ACTION_TYPES.has(value);
}

export function sanitizeLogMetadata(
  actionType: string,
  raw: unknown,
  contentConsent: boolean,
): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (STRING_FIELDS.has(key) && typeof value === "string") {
      result[key] = value.slice(0, 80);
    } else if (NUMBER_FIELDS.has(key) && typeof value === "number" && Number.isFinite(value)) {
      result[key] = value;
    } else if (BOOLEAN_FIELDS.has(key) && typeof value === "boolean") {
      result[key] = value;
    } else if (key === "changedFields" && Array.isArray(value)) {
      result[key] = value.filter((item): item is string => typeof item === "string").slice(0, 10).map((item) => item.slice(0, 40));
    } else if (contentConsent && CONTENT_FIELDS[actionType]?.includes(key) && typeof value === "string") {
      result[key] = value.slice(0, 20000);
    }
  }
  return result;
}
