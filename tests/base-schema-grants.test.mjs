import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const baseMigration = readFileSync(new URL("../lib/migrations.sql", import.meta.url), "utf8");
const phase1Migration = readFileSync(new URL("../lib/migrations-phase1.sql", import.meta.url), "utf8");

async function database() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(baseMigration);
  await db.exec(phase1Migration);
  return db;
}

test("service_role 拥有三张基础表的读写权限（RLS bypassrls 不替代 GRANT）", async () => {
  const db = await database();
  try {
    await db.exec("set role service_role");
    const inserted = await db.query(
      "insert into public.generation_logs (input_length) values (12) returning id",
    );
    assert.equal(typeof inserted.rows[0].id, "number");
    await db.query("insert into public.action_logs (generation_id, action_type) values ($1, $2)",
      [inserted.rows[0].id, "understanding_submit"]);
    await db.query("insert into public.subject_terms (subject, terms) values ($1, $2)", ["物理", "牛顿"]);
    const logs = await db.query("select count(*)::integer as count from public.generation_logs");
    assert.equal(logs.rows[0].count, 1);
    await db.query("update public.generation_logs set completed = true where id = $1", [inserted.rows[0].id]);
    await db.query("delete from public.action_logs where generation_id = $1", [inserted.rows[0].id]);
    await db.exec("reset role");
  } finally {
    await db.close();
  }
});

test("anon 不能读写基础表（未配置 policy 时应被拒绝）", async () => {
  const db = await database();
  try {
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select 1 from public.generation_logs"));
    await assert.rejects(() =>
      db.query("insert into public.subject_terms (subject, terms) values ('物理', 'x')"));
    await db.exec("reset role");
  } finally {
    await db.close();
  }
});
