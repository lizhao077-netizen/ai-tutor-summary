import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeFeedback } from "@/lib/feedback";
import { checkFeedbackRateLimit } from "@/lib/ratelimit";

/** 意见反馈：独立于生成流程，不吃生成额度，只按 IP 限流。 */
export async function POST(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  const limit = checkFeedbackRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json({ error: limit.message || "稍后再试" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "没有收到内容" }, { status: 400 });
  }

  const normalized = normalizeFeedback(body);
  if (!normalized.ok) {
    return NextResponse.json({ error: normalized.error }, { status: 400 });
  }

  const { message, contact, page } = normalized.payload;
  const supabase = getSupabaseAdmin();
  const metadata = {
    message,
    contact,
    page,
    userAgent: (req.headers.get("user-agent") || "").slice(0, 200),
  };

  // 先用完整字段写入；老库缺列时退回到最小字段，保证意见不丢。
  const clientId = req.headers.get("x-client-id")?.trim() || null;
  const full = await supabase.from("action_logs").insert({
    action_type: "feedback",
    metadata,
    source: "web",
    client_id: clientId,
  } as never);
  if (!full.error) return NextResponse.json({ ok: true });

  const minimal = await supabase.from("action_logs").insert({
    action_type: "feedback",
    metadata,
  } as never);
  if (minimal.error) {
    console.error("[feedback] insert failed", minimal.error.message);
    return NextResponse.json({ error: "没能发出去，稍后再试一次" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
