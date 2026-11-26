const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");

function loadTypeScript(relativePath, stubs = {}) {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: filename,
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  const originalRequire = loaded.require.bind(loaded);
  loaded.require = (id) => stubs[id] || originalRequire(id);
  loaded._compile(compiled, filename);
  return loaded.exports;
}

// 预算调小，便于验证越限行为
process.env.SUBJECT_MODEL_PER_MIN = "3";
process.env.SUBJECT_MODEL_DAILY = "100";
process.env.RATE_LIMIT_PER_MIN = "5";

const ratelimit = loadTypeScript("lib/ratelimit.ts");
const subjectDetection = loadTypeScript("lib/subject-detection.ts");

let modelCalls = 0;
const { POST } = loadTypeScript("app/api/detect-subject/route.ts", {
  openai: class OpenAI {},
  "@/lib/openai": {
    DEFAULT_MODEL: "deepseek-v4-flash",
    getModelRequestError: () => null,
    getNonThinkingParams: () => ({}),
    createClient: () => ({
      chat: {
        completions: {
          create: async () => {
            modelCalls++;
            return { choices: [{ message: { content: "语文" } }] };
          },
        },
      },
    }),
  },
  "@/lib/ratelimit": ratelimit,
  "@/lib/subject-detection": subjectDetection,
});

function request(text, ip) {
  return POST(new Request("http://test/api/detect-subject", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ text }),
  }));
}

const KEYWORD_TEXT = "今天讲了牛顿第二定律和受力分析。";
const UNKNOWN_TEXT = "今天我们聊了聊作文开头可以怎么写。";

(async () => {
  // 1. 关键词命中：高频调用也不触发预算，且不消耗生成侧额度
  for (let index = 0; index < 30; index++) {
    const res = await request(KEYWORD_TEXT, "10.1.1.1");
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.subject, "物理", `第 ${index + 1} 次关键词检测应命中物理`);
  }
  assert.equal(modelCalls, 0, "关键词命中不应调用模型");
  assert.equal(ratelimit.checkIpRateLimit("10.1.1.1").allowed, true, "学科检测不应占用 5 次/分钟生成额度");

  // 2. 模型兜底：每 IP 每分钟 3 次，越限静默返回空学科（不是 429）
  const seen = [];
  for (let index = 0; index < 5; index++) {
    const res = await request(UNKNOWN_TEXT, "10.2.2.2");
    assert.equal(res.status, 200, "越限也必须返回 200，不能让徽标请求报错");
    const body = await res.json();
    seen.push(body.subject);
  }
  assert.equal(modelCalls, 3, `模型只应被调用 3 次，实际 ${modelCalls}`);
  assert.deepEqual(seen.slice(0, 3), ["语文", "语文", "语文"]);
  assert.deepEqual(seen.slice(3), ["", ""], "越限后应静默降级为空学科");

  // 3. 另一个 IP 不受影响
  const other = await (await request(UNKNOWN_TEXT, "10.3.3.3")).json();
  assert.equal(other.subject, "语文");
  assert.equal(modelCalls, 4);

  // 4. 生成侧额度仍独立可用
  assert.equal(ratelimit.checkIpRateLimit("10.2.2.2").allowed, true);

  console.log("Detect-subject budget checks passed.");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
