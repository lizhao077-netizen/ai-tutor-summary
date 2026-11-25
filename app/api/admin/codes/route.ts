import { NextResponse } from "next/server";
import { checkAccessPassword } from "@/lib/auth";
import { createCreditCodes, creditsEnabled, listCreditCodes } from "@/lib/credits";

export async function GET(req: Request) {
  const authError = checkAccessPassword(req);
  if (authError) return authError;
  if (!creditsEnabled()) return NextResponse.json({ enabled: false, codes: [] }, { headers: { "Cache-Control": "no-store" } });
  try {
    return NextResponse.json({ enabled: true, codes: await listCreditCodes() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "卡密列表暂时不可用" }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const authError = checkAccessPassword(req);
  if (authError) return authError;
  if (!creditsEnabled()) return NextResponse.json({ error: "计费功能尚未启用，暂不能发卡" }, { status: 503 });
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 1024) return NextResponse.json({ error: "请求过大" }, { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "请求格式不正确" }, { status: 400 });
  }
  const count = Number(body.count);
  const value = Number(body.value);
  const kind = body.kind;
  if (!Number.isInteger(count) || count < 1 || count > 100 ||
      !Number.isInteger(value) || value < 1 || value > 3650 ||
      (kind !== "credits" && kind !== "days")) {
    return NextResponse.json({ error: "请检查数量、类型和面值" }, { status: 400 });
  }
  try {
    const codes = await createCreditCodes({
      count, value, kind,
      note: typeof body.note === "string" ? body.note.trim() : "",
    });
    return NextResponse.json({ codes }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "生成卡密失败" }, { status: 503 });
  }
}
