import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "阿力课后反馈",
  description: "帮助老师整理课后反馈，方便发送给家长",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
