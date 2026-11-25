import { NextResponse } from "next/server";

export function checkAccessPassword(req: Request): NextResponse | null {
  const expected = process.env.ACCESS_PASSWORD;
  if (!expected) {
    return NextResponse.json({ error: "服务器未配置访问密码" }, { status: 500 });
  }
  const provided = req.headers.get("x-access-password");
  if (!provided || provided !== expected) {
    return NextResponse.json({ error: "密码错误或未提供" }, { status: 401 });
  }
  return null;
}
