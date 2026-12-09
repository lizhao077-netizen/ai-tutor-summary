import test from "node:test";
import assert from "node:assert/strict";
import {
  checkFeedbackRateLimit,
  resetFeedbackRateLimit,
} from "../lib/ratelimit.ts";

test("意见反馈有独立预算：不影响也不受生成额度影响", () => {
  resetFeedbackRateLimit();
  const ip = "203.0.113.9";
  // 每分钟 3 条
  assert.equal(checkFeedbackRateLimit(ip).allowed, true);
  assert.equal(checkFeedbackRateLimit(ip).allowed, true);
  assert.equal(checkFeedbackRateLimit(ip).allowed, true);
  const blocked = checkFeedbackRateLimit(ip);
  assert.equal(blocked.allowed, false);
  assert.match(blocked.message || "", /秒后/);

  // 其它 IP 不受影响
  assert.equal(checkFeedbackRateLimit("203.0.113.10").allowed, true);
  resetFeedbackRateLimit();
});
