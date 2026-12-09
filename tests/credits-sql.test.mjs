import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../lib/migrations-credits.sql", import.meta.url), "utf8");

async function database() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(migration);
  return db;
}

test("billing migration applies to an isolated PostgreSQL database", async () => {
  const db = await database();
  try {
    const result = await db.query("select count(*)::integer as count from public.credit_codes");
    assert.equal(result.rows[0].count, 0);
  } finally {
    await db.close();
  }
});

/** 让设备回到「试用已过期」状态，用于测试免费额度/卡密逻辑。 */
async function expireTrial(db, clientId = client) {
  await db.query(
    "insert into public.credit_devices(client_id, trial_ends_at) values($1, now() - interval '1 minute') " +
    "on conflict (client_id) do update set trial_ends_at = now() - interval '1 minute'",
    [clientId],
  );
}

const client = "11111111-1111-4111-8111-111111111111";
const otherClient = "22222222-2222-4222-8222-222222222222";
const facts = "a".repeat(64);
const changedFacts = "b".repeat(64);
const cardHash = "c".repeat(64);

async function reserve(db, id, user = client, code = null, content = facts) {
  const result = await db.query(
    "select * from public.reserve_generation_credit($1::uuid, $2::uuid, $3::text, $4::text)",
    [id, user, code, content],
  );
  return result.rows[0];
}

async function finish(db, id, user = client, success = true) {
  const result = await db.query(
    "select public.finish_generation_credit($1::uuid, $2::uuid, $3::boolean) as settled",
    [id, user, success],
  );
  return result.rows[0].settled;
}

test("successful generation charges once; same facts can be rewritten free", async () => {
  const db = await database();
  await expireTrial(db);
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  try {
    assert.deepEqual(await reserve(db, id), { allowed: true, reason: "RESERVED", payment_source: "free" });
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 4);
    assert.equal(await finish(db, id), true);
    assert.deepEqual(await reserve(db, id), { allowed: true, reason: "ALREADY_PAID", payment_source: "free" });
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 4);
    assert.equal((await reserve(db, id, client, null, changedFacts)).reason, "FACTS_CHANGED");
    assert.equal((await reserve(db, id, otherClient)).reason, "OPERATION_OWNER_MISMATCH");
  } finally { await db.close(); }
});

test("failed generation refunds once and permits retry", async () => {
  const db = await database();
  await expireTrial(db);
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  try {
    assert.equal((await reserve(db, id)).allowed, true);
    assert.equal(await finish(db, id, client, false), true);
    assert.equal(await finish(db, id, client, false), false);
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 5);
    assert.equal((await reserve(db, id)).allowed, true);
    assert.equal(await finish(db, id), true);
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 4);
  } finally { await db.close(); }
});

test("free credits are consumed before a credits card", async () => {
  const db = await database();
  await expireTrial(db);
  const uuid = (prefix, n) => `${prefix}-cccc-4ccc-8ccc-${String(n).padStart(12, "0")}`;
  try {
    await db.query("insert into public.credit_codes(code_hash,reward_type,reward_value,remaining_credits) values($1,'credits',3,3)", [cardHash]);
    await db.query("select * from public.activate_credit_code($1)", [cardHash]);
    const first = await reserve(db, uuid("aaaaaaaa", 1), client, cardHash);
    assert.equal(first.payment_source, "free");
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 4);
    assert.equal((await db.query("select remaining_credits from public.credit_codes where code_hash=$1", [cardHash])).rows[0].remaining_credits, 3);
    for (let index = 2; index <= 5; index++) {
      assert.equal((await reserve(db, uuid("aaaaaaaa", index), client, cardHash)).payment_source, "free");
    }
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 0);
    const sixth = await reserve(db, uuid("aaaaaaaa", 6), client, cardHash);
    assert.equal(sixth.payment_source, "card");
    assert.equal((await db.query("select remaining_credits from public.credit_codes where code_hash=$1", [cardHash])).rows[0].remaining_credits, 2);
  } finally { await db.close(); }
});

test("a redeemed card has one shared balance across devices", async () => {
  const db = await database();
  await expireTrial(db);
  await expireTrial(db, otherClient);
  const uuid = (prefix, n) => `${prefix}-dddd-4ddd-8ddd-${String(n).padStart(12, "0")}`;
  try {
    await db.query("insert into public.credit_codes(code_hash,reward_type,reward_value,remaining_credits) values($1,'credits',2,2)", [cardHash]);
    const activated = await db.query("select * from public.activate_credit_code($1)", [cardHash]);
    assert.equal(activated.rows[0].valid, true);
    for (let index = 1; index <= 5; index++) {
      assert.equal((await reserve(db, uuid("aaaaaaaa", index), client, cardHash)).payment_source, "free");
    }
    const first = await reserve(db, uuid("aaaaaaaa", 9), client, cardHash);
    assert.equal(first.payment_source, "card");
    assert.equal((await db.query("select remaining_credits from public.credit_codes where code_hash=$1", [cardHash])).rows[0].remaining_credits, 1);
    const second = await reserve(db, uuid("bbbbbbbb", 1), otherClient, cardHash);
    assert.equal(second.payment_source, "free");
    await db.query("update public.credit_devices set credits=0 where client_id=$1", [otherClient]);
    const third = await reserve(db, uuid("bbbbbbbb", 2), otherClient, cardHash);
    assert.equal(third.payment_source, "card");
    assert.equal((await db.query("select remaining_credits from public.credit_codes where code_hash=$1", [cardHash])).rows[0].remaining_credits, 0);
    const exhausted = await reserve(db, uuid("bbbbbbbb", 3), otherClient, cardHash);
    assert.equal(exhausted.reason, "INSUFFICIENT_CREDITS");
  } finally { await db.close(); }
});

test("a day card activates once and grants access without consuming credits", async () => {
  const db = await database();
  await expireTrial(db);
  try {
    await db.query("insert into public.credit_codes(code_hash,reward_type,reward_value) values($1,'days',30)", [cardHash]);
    const first = (await db.query("select * from public.activate_credit_code($1)", [cardHash])).rows[0];
    const second = (await db.query("select * from public.activate_credit_code($1)", [cardHash])).rows[0];
    assert.equal(first.expires_at.toISOString(), second.expires_at.toISOString());
    assert.equal((await reserve(db, "ffffffff-ffff-4fff-8fff-ffffffffffff", client, cardHash)).payment_source, "days");
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 5);
  } finally { await db.close(); }
});

test("free credits stop at zero and expired day cards fall back to free credits", async () => {
  const db = await database();
  await expireTrial(db);
  try {
    await db.query("insert into public.credit_codes(code_hash,reward_type,reward_value,activated_at,expires_at) values($1,'days',1,now()-interval '2 days',now()-interval '1 day')", [cardHash]);
    const first = await reserve(db, "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa", client, cardHash);
    assert.equal(first.payment_source, "free");
    for (let index = 1; index < 5; index++) {
      const id = `11111111-bbb${index}-4aaa-8aaa-aaaaaaaaaaaa`;
      assert.equal((await reserve(db, id)).payment_source, "free");
    }
    const exhausted = await reserve(db, "11111111-cccc-4aaa-8aaa-aaaaaaaaaaaa", client, cardHash);
    assert.equal(exhausted.reason, "INSUFFICIENT_CREDITS");
  } finally { await db.close(); }
});

test("stale reservations are refunded before the next request", async () => {
  const db = await database();
  await expireTrial(db);
  const oldId = "22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  try {
    await reserve(db, oldId);
    await db.query("update public.credit_operations set reserved_at=now()-interval '11 minutes' where id=$1", [oldId]);
    const next = await reserve(db, "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    assert.equal(next.allowed, true);
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 4);
    assert.equal((await db.query("select status from public.credit_operations where id=$1", [oldId])).rows[0].status, "released");
  } finally { await db.close(); }
});

test("anonymous role cannot read card balances or call billing functions", async () => {
  const db = await database();
  try {
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from public.credit_codes"), /permission denied/);
    await assert.rejects(reserve(db, "33333333-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), /permission denied/);
  } finally { await db.close(); }
});

test("service role can reserve and settle through granted functions", async () => {
  const db = await database();
  await expireTrial(db);
  await expireTrial(db);
  const id = "44444444-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  try {
    await db.exec("set role service_role");
    assert.equal((await reserve(db, id)).allowed, true);
    assert.equal(await finish(db, id), true);
  } finally { await db.close(); }
});

test("new device gets a 7-day unlimited trial that consumes nothing", async () => {
  const db = await database();
  const uuid = (n) => `99999999-9999-4999-8999-${String(n).padStart(12, "0")}`;
  try {
    const first = await reserve(db, uuid(1));
    assert.equal(first.payment_source, "trial", "新设备应走试用");
    const second = await reserve(db, uuid(2));
    assert.equal(second.payment_source, "trial");
    // 试用期不消耗免费次数
    assert.equal((await db.query("select credits from public.credit_devices where client_id=$1", [client])).rows[0].credits, 5);
    // 落库来源记为 trial
    assert.equal((await db.query("select source from public.credit_operations where id=$1", [uuid(1)])).rows[0].source, "trial");
    assert.equal(await finish(db, uuid(1)), true);
    // 到期后回落到免费次数
    await db.query("update public.credit_devices set trial_ends_at = now() - interval '1 minute' where client_id=$1", [client]);
    assert.equal((await reserve(db, uuid(3))).payment_source, "free");
  } finally { await db.close(); }
});
