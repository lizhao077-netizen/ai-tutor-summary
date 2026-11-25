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

const { extractSearchMetadata } = loadTypeScript("lib/search-sources.ts");
const calls = [{ calls: [{
  type: "deepseek_web_search",
  kind: "search",
  status: "completed",
  sources: [
    { title: "B", url: "https://university.example.edu/physics", site_name: "大学" },
    { title: "教材说明", url: "https://school.example.edu/guide", site_name: "学校" },
    { title: "bad", url: "javascript:alert(1)", site_name: "bad" },
  ],
}] }];
assert.deepEqual(extractSearchMetadata([], []), { attempted: false, sources: [] });
assert.deepEqual(extractSearchMetadata([{ calls: [{ type: "deepseek_web_search", status: "failed" }] }], []), {
  attempted: true,
  sources: [],
});
const cited = extractSearchMetadata(calls, [{ url_citation: { url: "https://school.example.edu/guide" } }]);
assert.equal(cited.attempted, true);
assert.deepEqual(cited.sources.map((source) => source.url), ["https://school.example.edu/guide"]);
assert.equal(extractSearchMetadata(calls, []).sources[0].title, "university.example.edu");
assert.equal(extractSearchMetadata(calls, []).sources.length, 2);

const route = fs.readFileSync(path.join(root, "app/api/generate/route.ts"), "utf8");
assert.match(route, /deepseek_web_search/);
assert.match(route, /nativeSearchEnabled/);
assert.match(route, /type: "sources"/);
assert.match(route, /type: "search_warning"/);
assert.match(route, /type: "error"/);

function mockGenerateRoute(chunks, calls) {
  return loadTypeScript("app/api/generate/route.ts", {
    "@/lib/prompt": { SYSTEM_PROMPT: "system", CONFIRMED_FACTS_SYSTEM_PROMPT: "facts", REVISION_PROMPT: "revise", QUICK_ACTION_REVISIONS: {} },
    "@/lib/ratelimit": { checkIpRateLimit: () => ({ allowed: true }), checkDailyQuota: () => ({ allowed: true }) },
    "@/lib/openai": {
      DEFAULT_BASE_URL: "https://api.deepseek.com/v1", DEFAULT_MODEL: "deepseek-v4-flash",
      getNonThinkingParams: () => ({}),
      getModelRequestError: () => null,
      isDefaultDeepSeekBase: () => true,
      createClient: () => ({ chat: { completions: { create: async (params) => {
        calls.push(params);
        return (async function* () {
          for (const chunk of chunks) {
            if (chunk instanceof Error) throw chunk;
            yield chunk;
          }
        })();
      } } } }),
    },
    "@/lib/search-sources": { extractSearchMetadata },
    "@/lib/credits": {
      creditsEnabled: () => false,
      reserveCredit: async () => null,
      finishCredit: async () => {},
      getClientId: () => "test-client",
      getCodeHash: () => null,
      hashGenerationFacts: () => "test-facts",
      isOperationId: () => false,
    },
    "@/lib/writing-styles": { isValidStyleId: () => false, buildStyleInstruction: () => "" },
    "@/lib/input-mode": { QUICK_INPUT_MAX_CHARS: 3000 },
    "@/lib/understanding": {
      sanitizeUnderstanding: () => null, hasUnderstandingFacts: () => false,
      isFocusId: () => false, buildFocusInstruction: () => "",
    },
  }).POST;
}

const config = { CONFIG: { API: { generate: "https://test.invalid/api/generate" } } };
// utils/credits 是 .ts 副本，脚本加载器不做扩展名解析，这里直接桩掉计费头。
const creditsStub = { creditHeaders: () => ({}), setCreditCode: () => {}, __esModule: true };
const { streamGenerate } = loadTypeScript("ai-tutor-miniapp/services/api.ts", {
  "../utils/config": config,
  "../utils/credits": creditsStub,
});


async function receiveSse(parts) {
  const chunks = [];
  global.wx = {
    request(options) {
      let onChunkReceived;
      const request = {
        onChunkReceived(callback) { onChunkReceived = callback; },
        abort() {},
      };
      setTimeout(() => {
        for (const part of parts) {
          const bytes = Buffer.from(part);
          onChunkReceived({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
        }
        options.success({ statusCode: 200 });
      }, 0);
      return request;
    },
  };
  const text = await streamGenerate({}, (value) => chunks.push(value));
  return { text, chunks };
}

(async () => {
  const modelCalls = [];
  const failureRoute = mockGenerateRoute([
    { choices: [{ delta: { content: "已生成的文字" } }] },
    new Error("search connection lost"),
  ], modelCalls);
  const failureResponse = await failureRoute(new Request("http://localhost/api/generate", {
    method: "POST", body: JSON.stringify({ input: "请核实机械能守恒条件" }),
  }));
  const failureEvents = await failureResponse.text();
  assert.equal(modelCalls.length, 1, "search must not add a separate model request");
  assert.deepEqual(modelCalls[0].tools, [{ type: "deepseek_web_search" }]);
  assert.match(failureEvents, /已生成的文字/);
  assert.match(failureEvents, /"type":"error"/);
  assert.doesNotMatch(failureEvents, /"type":"sources"/);

  const source = { title: "高校教材", url: "https://school.example.edu/guide", siteName: "学校" };
  const full = `data: ${JSON.stringify({ content: "牛顿第二定律。" })}\n\n`
    + `data: ${JSON.stringify({ type: "sources", sources: [source] })}\n\n`
    + "data: [DONE]\n\n";
  const bytes = Buffer.from(full);
  const chineseStart = bytes.indexOf(Buffer.from("牛"));
  const result = await receiveSse([bytes.subarray(0, chineseStart + 1), bytes.subarray(chineseStart + 1)]);
  assert.equal(result.text, "牛顿第二定律。");
  assert.ok(!result.text.includes(source.url), "reference links must stay outside copied feedback");

  const plain = await receiveSse([`data: ${JSON.stringify({ content: "正常生成" })}\n\ndata: [DONE]\n\n`]);
  assert.equal(plain.text, "正常生成");

  const failed = await receiveSse([`data: ${JSON.stringify({ content: "请核对知识" })}\n\n`
    + `data: ${JSON.stringify({ type: "search_warning", message: "联网查证未取得可用来源" })}\n\ndata: [DONE]\n\n`]);
  assert.equal(failed.text, "请核对知识");

  const miniView = fs.readFileSync(path.join(root, "ai-tutor-miniapp/components/draft-view/draft-view.wxml"), "utf8");
  const webView = fs.readFileSync(path.join(root, "app/components/DraftView.tsx"), "utf8");
  assert.doesNotMatch(miniView, /searchSources|searchWarning|知识参考来源/);
  assert.doesNotMatch(webView, /searchSources|searchWarning|知识参考来源/);
  assert.match(webView, /props\.onCopy}/);
  console.log("Native search and hidden-source SSE checks passed.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
