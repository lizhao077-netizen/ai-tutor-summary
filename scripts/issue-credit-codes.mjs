#!/usr/bin/env node

import { existsSync } from "node:fs";
import { join } from "node:path";

const PROD_ORIGIN = "https://aikehou.top";
const DEFAULT_ORIGIN = "http://localhost:3000";

function usage() {
  return [
    "用法：node scripts/issue-credit-codes.mjs --kind credits|days --value 数量 --count 张数 [--note 备注] [--url 地址] [--issue] [--production]",
    "不带 --issue 只预览参数，不创建卡密。生产地址必须同时指定 --production 和 --issue。",
  ].join("\n");
}

function parseArgs(argv) {
  const options = { url: DEFAULT_ORIGIN, count: 1, note: "", issue: false, production: false };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--issue" || arg === "--production") {
      options[arg.slice(2)] = true;
      continue;
    }
    if (!["--kind", "--value", "--count", "--note", "--url"].includes(arg) || !argv[index + 1]) {
      throw new Error(`未知或不完整的参数：${arg}\n${usage()}`);
    }
    options[arg.slice(2)] = argv[++index];
  }

  if (!["credits", "days"].includes(options.kind)) throw new Error(`请选择卡种。\n${usage()}`);
  for (const key of ["value", "count"]) {
    const value = Number(options[key]);
    if (!Number.isInteger(value) || value < 1 || value > (key === "count" ? 100 : 3650)) {
      throw new Error(`${key} 必须是有效的正整数。`);
    }
    options[key] = value;
  }
  if (options.note.length > 120) throw new Error("备注不能超过 120 字符。");

  const url = new URL(options.url);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("发卡地址只能填写网站根地址，不能包含账号、路径或参数。");
  }
  if (url.origin === PROD_ORIGIN) {
    if (options.issue && !options.production) throw new Error("生产发卡需要明确添加 --production。");
  } else if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error(`只允许本机测试地址或 ${PROD_ORIGIN}。`);
  }
  options.url = url.origin;
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const summary = `${options.count} 张${options.kind === "credits" ? `${options.value} 次` : `${options.value} 天`}卡`;
  if (!options.issue) {
    process.stdout.write(`预览：${summary}；目标 ${options.url}；备注 ${options.note || "无"}。未创建卡密。\n`);
    return;
  }

  const localEnv = join(process.cwd(), ".env.local");
  if (!process.env.ACCESS_PASSWORD && existsSync(localEnv)) process.loadEnvFile(localEnv);
  const password = process.env.ACCESS_PASSWORD;
  if (!password) throw new Error("未找到 ACCESS_PASSWORD。请在本机环境变量或 .env.local 配置后台密码，不要把密码写进命令或聊天。");

  const statusResponse = await fetch(`${options.url}/api/admin/codes`, {
    headers: { "x-access-password": password },
    signal: AbortSignal.timeout(15_000),
  });
  const status = await statusResponse.json().catch(() => null);
  if (!statusResponse.ok || status?.enabled !== true) {
    throw new Error("计费未启用或数据库尚未准备好，未创建卡密。");
  }

  const response = await fetch(`${options.url}/api/admin/codes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-access-password": password,
    },
    body: JSON.stringify({ kind: options.kind, value: options.value, count: options.count, note: options.note }),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(result?.codes) || result.codes.length !== options.count) {
    throw new Error(`发卡未确认成功（HTTP ${response.status}）。请先检查后台记录，不要盲目重试。${result?.error ? ` ${result.error}` : ""}`);
  }
  process.stdout.write(`已创建${summary}，卡密仅此一次显示：\n${result.codes.join("\n")}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : "发卡失败"}\n`);
  process.exitCode = 1;
});
