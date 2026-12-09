import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { checkAccessPassword } from "@/lib/auth";

export async function DELETE(req: Request) {
  const authError = checkAccessPassword(req);
  if (authError) return authError;

  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "缺少要删除的编号" }, { status: 400 });
  }

  const { error } = await getSupabaseAdmin()
    .from("action_logs")
    .delete()
    .eq("id", id)
    .eq("action_type", "feedback");
  if (error) {
    console.error("[admin/feedback] delete failed", error.message);
    return NextResponse.json({ error: "删除失败" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function GET(req: Request) {
  const authError = checkAccessPassword(req);
  if (authError) return authError;

  try {
    const url = new URL(req.url);
    const limit = Math.min(parseInt(url.searchParams.get("limit") || "100"), 300);

    const { data, error } = await getSupabaseAdmin()
      .from("action_logs")
      .select("id, created_at, metadata, client_id, source")
      .eq("action_type", "feedback")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;

    const items = (data || []).map((row: Record<string, unknown>) => {
      const meta = (row.metadata || {}) as Record<string, unknown>;
      return {
        id: row.id,
        createdAt: row.created_at,
        message: typeof meta.message === "string" ? meta.message : "",
        contact: typeof meta.contact === "string" ? meta.contact : null,
        page: typeof meta.page === "string" ? meta.page : null,
        clientId: row.client_id || null,
        source: row.source || null,
      };
    });

    return NextResponse.json({ items });
  } catch (e) {
    console.error("[admin/feedback]", e);
    return NextResponse.json({ error: "读取失败" }, { status: 500 });
  }
}
