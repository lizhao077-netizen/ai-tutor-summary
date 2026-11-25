export type AnalyticsDbError = {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
};

export type AnalyticsDbResult<T> = {
  data: T | null;
  error: AnalyticsDbError | null;
};

export type AnalyticsFallbackResult<T> = AnalyticsDbResult<T> & {
  degraded: boolean;
};

export function isMissingAnalyticsColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const dbError = error as AnalyticsDbError;
  const code = dbError.code?.toUpperCase();
  if (code === "42703" || code === "PGRST204") return true;

  const description = [dbError.message, dbError.details, dbError.hint]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return (
    (description.includes("column") && description.includes("does not exist")) ||
    (description.includes("could not find") &&
      description.includes("column") &&
      description.includes("schema cache"))
  );
}

export async function runWithLegacySchemaFallback<T>(
  primary: () => PromiseLike<AnalyticsDbResult<T>>,
  legacy: () => PromiseLike<AnalyticsDbResult<T>>,
): Promise<AnalyticsFallbackResult<T>> {
  const primaryResult = await primary();
  if (!isMissingAnalyticsColumnError(primaryResult.error)) {
    return { ...primaryResult, degraded: false };
  }

  const legacyResult = await legacy();
  return { ...legacyResult, degraded: true };
}
