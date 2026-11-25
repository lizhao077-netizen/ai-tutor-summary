import { NextResponse } from "next/server";
import { creditsEnabled, getClientId, getCodeHash, getCreditStatus } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!creditsEnabled()) return NextResponse.json({ enabled: false });
  const clientId = getClientId(req);
  if (!clientId) return NextResponse.json({ error: "缺少设备标识" }, { status: 400 });
  try {
    const status = await getCreditStatus(clientId, getCodeHash(req));
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "额度暂时无法查询" }, { status: 503 });
  }
}
