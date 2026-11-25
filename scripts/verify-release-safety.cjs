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

const model = loadTypeScript("lib/openai.ts", { openai: class OpenAI {
  constructor(options) { this.options = options; }
} });
assert.equal(model.getModelRequestError(null, "https://attacker.example/v1", model.DEFAULT_MODEL) !== null, true);
assert.equal(model.getModelRequestError(null, "http://127.0.0.1/v1", model.DEFAULT_MODEL) !== null, true);
assert.equal(model.getModelRequestError(null, "https://api.openai.com/v1", model.DEFAULT_MODEL) !== null, true);
assert.equal(model.getModelRequestError("own-key", "https://api.openai.com/v1", "gpt-4o"), null);
assert.equal(model.getModelRequestError(null, null, model.DEFAULT_MODEL), null);
assert.throws(() => model.createClient(null, "https://attacker.example/v1"));
assert.throws(() => model.createClient(null, "https://api.openai.com/v1"));
assert.equal(model.createClient("own-key", "https://api.openai.com/v1").options.apiKey, "own-key");

const privacy = loadTypeScript("lib/log-privacy.ts");
assert.equal(privacy.isKnownActionType("generate"), true);
assert.equal(privacy.isKnownActionType("secret classroom recording"), false);
const unconsented = privacy.sanitizeLogMetadata("generate_complete", {
  inputText: "classroom", transcript: "recording", outputText: "feedback",
  generationMs: 2000,
}, false);
assert.deepEqual(unconsented, { generationMs: 2000 });
assert.deepEqual(privacy.sanitizeLogMetadata("generate", { inputText: "classroom" }, true), {});
assert.deepEqual(privacy.sanitizeLogMetadata("copy", {
  generatedText: "before", copiedText: "after", edited: true,
}, true), { generatedText: "before", copiedText: "after", edited: true });
assert.deepEqual(privacy.sanitizeLogMetadata("copy", {
  generatedText: "before", copiedText: "after", edited: true,
}, false), { edited: true });
const logRoute = fs.readFileSync(path.join(root, "app/api/log/route.ts"), "utf8");
assert.match(logRoute, /sanitizeLogMetadata\(actionType, rawMetadata, contentConsent === true\)/);
assert.equal((logRoute.match(/input_text: ""/g) || []).length, 2);
assert.doesNotMatch(logRoute, /input_text: \(metadata\.inputText/);
console.log("Release safety checks passed.");
