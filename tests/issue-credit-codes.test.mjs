import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";

function run(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/issue-credit-codes.mjs", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (part) => { stdout += part; });
    child.stderr.setEncoding("utf8").on("data", (part) => { stderr += part; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test("preview never creates a card", async () => {
  const result = await run(["--kind", "credits", "--value", "10", "--count", "1"]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /未创建卡密/);
});

test("production requires explicit production flag", async () => {
  const result = await run(["--kind", "days", "--value", "30", "--count", "1", "--url", "https://aikehou.top", "--issue"]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /--production/);
});

test("disabled billing prevents issuing; enabled billing uses the authenticated API", async () => {
  let enabled = false;
  let posts = 0;
  const server = createServer(async (request, response) => {
    assert.equal(request.headers["x-access-password"], "test-only-password");
    response.setHeader("Content-Type", "application/json");
    if (request.method === "GET") {
      response.end(JSON.stringify({ enabled, codes: [] }));
      return;
    }
    posts++;
    let body = "";
    for await (const part of request) body += part;
    assert.deepEqual(JSON.parse(body), { kind: "credits", value: 10, count: 1, note: "test" });
    response.end(JSON.stringify({ codes: ["AK-TEST2-TEST2-TEST2-TEST2"] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}`;
  const args = ["--kind", "credits", "--value", "10", "--count", "1", "--note", "test", "--url", url, "--issue"];
  try {
    const blocked = await run(args, { ACCESS_PASSWORD: "test-only-password" });
    assert.notEqual(blocked.code, 0);
    assert.match(blocked.stderr, /未创建卡密/);
    assert.equal(posts, 0);

    enabled = true;
    const issued = await run(args, { ACCESS_PASSWORD: "test-only-password" });
    assert.equal(issued.code, 0);
    assert.match(issued.stdout, /AK-TEST2-TEST2-TEST2-TEST2/);
    assert.equal(posts, 1);
  } finally {
    server.close();
  }
});
