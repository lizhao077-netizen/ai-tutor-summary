const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");

function loadTypeScript(relativePath, stubs = {}) {
  const filename = path.join(root, relativePath);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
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

// Web：localStorage
const store = new Map();
global.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const web = loadTypeScript("lib/analytics.ts", {
  "./identity": { getIdentity: () => ({ installation_id: "", session_id: "", source: "web" }) },
  "./input-mode": { MAX_UNDERSTAND_BODY_BYTES: 0, QUICK_INPUT_MAX_CHARS: 3000 },
});

store.clear();
assert.equal(web.getContentConsent(), true, "未设置时应默认保存");
web.setContentConsent(false);
assert.equal(web.getContentConsent(), false, "用户关闭后应停止保存");
web.setContentConsent(true);
assert.equal(web.getContentConsent(), true, "用户重新开启后应继续保存");

// 小程序：wx storage
const miniStore = new Map();
global.wx = {
  getStorageSync: (key) => (miniStore.has(key) ? miniStore.get(key) : ""),
  setStorageSync: (key, value) => miniStore.set(key, value),
  getSystemInfoSync: () => ({ platform: "devtools", system: "test" }),
};
const mini = loadTypeScript("ai-tutor-miniapp/services/analytics.ts", {
  "./api": { log: async () => null },
  "../utils/identity": { getIdentity: () => ({ installation_id: "", session_id: "", source: "miniapp" }) },
  "../utils/storage": {
    get: (key) => (miniStore.has(key) ? miniStore.get(key) : ""),
    set: (key, value) => { miniStore.set(key, String(value)); },
  },
  "../utils/input-mode": {},
});

miniStore.clear();
assert.equal(mini.getContentConsent(), true, "小程序未设置时也应默认保存");
mini.setContentConsent(false);
assert.equal(mini.getContentConsent(), false, "小程序关闭后应停止保存");
mini.setContentConsent(true);
assert.equal(mini.getContentConsent(), true, "小程序重新开启后应继续保存");

console.log("Content consent default checks passed (Web + mini-program).");
