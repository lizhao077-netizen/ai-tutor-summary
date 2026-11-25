const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");

function loadTypeScriptModule(relativePath) {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(output, filename);
  return loaded.exports;
}

const {
  isMissingAnalyticsColumnError,
  runWithLegacySchemaFallback,
} = loadTypeScriptModule("lib/analytics-compat.ts");

assert.equal(isMissingAnalyticsColumnError({ code: "42703" }), true);
assert.equal(isMissingAnalyticsColumnError({ code: "PGRST204" }), true);
assert.equal(
  isMissingAnalyticsColumnError({
    message: "Could not find the 'status' column of 'generation_logs' in the schema cache",
  }),
  true,
);
assert.equal(
  isMissingAnalyticsColumnError({ message: 'column "completed_at" does not exist' }),
  true,
);
assert.equal(isMissingAnalyticsColumnError({ code: "42501", message: "permission denied" }), false);
assert.equal(isMissingAnalyticsColumnError({ message: "network request failed" }), false);

(async () => {
  let fallbackCalls = 0;
  const richSuccess = await runWithLegacySchemaFallback(
    async () => ({ data: { id: 12 }, error: null }),
    async () => {
      fallbackCalls += 1;
      return { data: { id: 13 }, error: null };
    },
  );
  assert.deepEqual(richSuccess, { data: { id: 12 }, error: null, degraded: false });
  assert.equal(fallbackCalls, 0, "rich schema success must not call legacy fallback");

  const schemaFallback = await runWithLegacySchemaFallback(
    async () => ({ data: null, error: { code: "PGRST204", message: "missing column" } }),
    async () => {
      fallbackCalls += 1;
      return { data: { id: 14 }, error: null };
    },
  );
  assert.deepEqual(schemaFallback, { data: { id: 14 }, error: null, degraded: true });
  assert.equal(fallbackCalls, 1, "missing-column errors must call legacy fallback exactly once");

  const permissionError = { code: "42501", message: "permission denied" };
  const nonSchemaFailure = await runWithLegacySchemaFallback(
    async () => ({ data: null, error: permissionError }),
    async () => {
      fallbackCalls += 1;
      return { data: { id: 15 }, error: null };
    },
  );
  assert.deepEqual(nonSchemaFailure, { data: null, error: permissionError, degraded: false });
  assert.equal(fallbackCalls, 1, "non-schema errors must never be hidden by legacy fallback");

  console.log("Analytics compatibility checks passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
