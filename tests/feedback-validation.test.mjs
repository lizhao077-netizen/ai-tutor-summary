import test from "node:test";
import assert from "node:assert/strict";
import { normalizeFeedback, FEEDBACK_MESSAGE_MAX } from "../lib/feedback.ts";

test("正常意见原样保留，换行不被打乱", () => {
  const r = normalizeFeedback({ message: "改完之后还要再点一次才能复制，有点麻烦。\n希望能直接复制。", page: "result" });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.match(r.payload.message, /有点麻烦/);
    assert.equal(r.payload.message.split("\n").length, 2);
    assert.equal(r.payload.page, "result");
    assert.equal(r.payload.contact, null);
  }
});

test("太短的意见被拒绝", () => {
  const r = normalizeFeedback({ message: "好" });
  assert.equal(r.ok, false);
});

test("超过上限被拒绝", () => {
  const r = normalizeFeedback({ message: "很".repeat(FEEDBACK_MESSAGE_MAX + 1) });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /600/);
});

test("控制字符被清掉，首尾空白被去掉", () => {
  const r = normalizeFeedback({ message: "  这里\u0000有个\u0007问题  " });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.payload.message, "这里有个问题");
});

test("未知页面归为 home，联系方式过长被拒绝", () => {
  const ok = normalizeFeedback({ message: "按钮太小", page: "hacked" });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.payload.page, "home");

  const bad = normalizeFeedback({ message: "按钮太小", contact: "1".repeat(61) });
  assert.equal(bad.ok, false);
});

test("非对象入参不会抛异常", () => {
  assert.equal(normalizeFeedback(null).ok, false);
  assert.equal(normalizeFeedback("文本").ok, false);
  assert.equal(normalizeFeedback([]).ok, false);
});
