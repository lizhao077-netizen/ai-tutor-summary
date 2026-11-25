export interface SearchSource {
  title: string;
  url: string;
  siteName: string;
}

type RecordValue = Record<string, unknown>;

function asRecord(value: unknown): RecordValue | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as RecordValue
    : null;
}

function asWebUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function toSource(value: unknown): SearchSource | null {
  const record = asRecord(value);
  const url = asWebUrl(record?.url);
  if (!record || !url) return null;
  const host = new URL(url).hostname;
  const rawTitle = typeof record.title === "string" ? record.title.trim() : "";
  return {
    title: rawTitle.length >= 4 && !/<[^>]+>/.test(rawTitle) ? rawTitle.slice(0, 120) : host,
    url,
    siteName: typeof record.site_name === "string" && record.site_name.trim()
      ? record.site_name.trim().slice(0, 80)
      : host,
  };
}

export function extractSearchMetadata(toolCalls: unknown, annotations: unknown): {
  attempted: boolean;
  sources: SearchSource[];
} {
  const candidates: SearchSource[] = [];
  let attempted = false;

  if (Array.isArray(toolCalls)) {
    for (const step of toolCalls) {
      const calls = asRecord(step)?.calls;
      if (!Array.isArray(calls)) continue;
      for (const item of calls) {
        const call = asRecord(item);
        if (!call || call.type !== "deepseek_web_search") continue;
        attempted = true;
        if (call.status !== "completed" || !Array.isArray(call.sources)) continue;
        for (const source of call.sources) {
          const parsed = toSource(source);
          if (parsed) candidates.push(parsed);
        }
      }
    }
  }

  if (!attempted) return { attempted: false, sources: [] };

  const citedUrls = new Set<string>();
  if (Array.isArray(annotations)) {
    for (const item of annotations) {
      const citation = asRecord(asRecord(item)?.url_citation);
      const url = asWebUrl(citation?.url);
      if (url) citedUrls.add(url);
    }
  }

  const cited = candidates.filter((source) => citedUrls.has(source.url));
  const ordered = cited.length ? cited : candidates;
  const seen = new Set<string>();
  const sources = ordered.filter((source) => {
    if (seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  }).slice(0, 4);

  return { attempted, sources };
}
