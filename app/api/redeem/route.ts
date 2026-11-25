import { NextResponse } from "next/server";
import { activateCreditCode, creditsEnabled, getClientId, getCreditStatus, hashCreditCode } from "@/lib/credits";
import { checkIpRateLimit } from "@/lib/ratelimit";

export async function POST(req: Request) {
  if (!creditsEnabled()) return NextResponse.json({ error: "兑换功能尚未开放" }, { status: 503 });
  const clientId = getClientId(req);
  if (!clientId) return NextResponse.json({ error: "缺少设备标识" }, { status: 400 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!checkIpRateLimit(ip).allowed) {
    return NextResponse.json({ error: "操作太频繁，请稍后重试" }, { status: 429 });
  }
  let code: string;
  try {
    const raw = await req.text();
    if (raw.length > 512) return NextResponse.json({ error: "兑换码格式不正确" }, { status: 400 });
    const body = JSON.parse(raw);
    code = typeof body.code === "string" ? body.code : "";
  } catch {
    return NextResponse.json({ error: "请求格式不正确" }, { status: 400 });
  }
  const codeHash = hashCreditCode(code);
  if (!codeHash) return NextResponse.json({ error: "兑换码格式不正确" }, { status: 400 });
  try {
    const card = await activateCreditCode(code);
    if (!card) return NextResponse.json({ error: "兑换码无效" }, { status: 400 });
    const status = await getCreditStatus(clientId, codeHash);
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "兑换暂时不可用，请稍后重试" }, { status: 503 });
  }
}
