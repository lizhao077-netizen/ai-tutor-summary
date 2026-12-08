const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const endpoint = process.env.TRANSCRIPT_API_URL || "http://127.0.0.1:3000/api/understand";
const cases = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/transcript-quality-cases.json"), "utf8"));

function expandTranscript(item) {
  if (!item.targetChars) return item.transcript;
  const tail = item.tail || "";
  const repeated = `${item.transcript}\n`.repeat(Math.ceil(item.targetChars / (item.transcript.length + 1)));
  return `${repeated.slice(0, Math.max(0, item.targetChars - tail.length - 2))}\n${tail}`;
}

function fieldText(result, field) {
  if (field === "classContent") return (result.classContent || []).join("；");
  // 表现事实由「标签 + 说明」共同表达，两者任一命中即视为抽到；都为空时返回空串。
  if (field === "performance") {
    return [(result.performanceTags || []).join("；"), result.performanceNote || ""].filter(Boolean).join("；");
  }
  return result[field] || "";
}

function checkCase(item, result) {
  const failures = [];
  for (const field of ["subject", "classContent", "performance", "homework", "nextClass"]) {
    const expected = item.expect[field];
    if (!expected) continue;
    const actual = fieldText(result, field);
    if (!expected.every((term) => actual.includes(term))) failures.push(`${field} missing ${expected.join("/")}`);
  }
  for (const field of ["performance", "homework", "nextClass"]) {
    if (!item.expect[`${field}Null`]) continue;
    if (fieldText(result, field)) failures.push(`${field} should be null`);
  }
  const serialized = JSON.stringify(result);
  for (const forbidden of item.expect.mustNotContain || []) {
    if (serialized.includes(forbidden)) failures.push(`contains forbidden text ${forbidden}`);
  }
  return failures;
}

(async () => {
  let passed = 0;
  const durations = [];
  for (const item of cases) {
    const input = expandTranscript(item);
    const started = Date.now();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input }),
    });
    const duration = Date.now() - started;
    durations.push(duration);
    if (!response.ok) {
      console.log(`FAIL ${item.id}: HTTP ${response.status} (${duration}ms)`);
      continue;
    }
    const result = await response.json();
    const failures = checkCase(item, result);
    if (failures.length) {
      console.log(`FAIL ${item.id}: ${failures.join("; ")} (${duration}ms)`);
    } else {
      passed += 1;
      console.log(`PASS ${item.id} (${duration}ms)`);
    }
  }
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.max(0, Math.ceil(durations.length * 0.95) - 1)] || 0;
  console.log(`\nResult: ${passed}/${cases.length} passed; p95=${p95}ms; endpoint=${endpoint}`);
  if (passed !== cases.length) process.exitCode = 1;
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
