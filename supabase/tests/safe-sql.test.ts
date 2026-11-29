import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestDb } from "./test-db";

/**
 * 本番の API 接続には pg-safeupdate が入っていて、WHERE のない DELETE と UPDATE を止める。
 * PGlite には入っていないので、関数の本文を読んで、そうした文がないことを確かめる。
 * 一時表も、作り直すたびに DELETE が要るので使わない。
 */

let db: TestDb;

beforeAll(async () => {
  db = await TestDb.create();
});

afterAll(async () => {
  await db.close();
});

/** 本文から、WHERE のない DELETE・UPDATE と、一時表を作る文を探す。 */
export function unsafeStatements(source: string): string[] {
  // 行の終わりまでのコメントと、文字列の中身は見ない。
  const code = source.replace(/--[^\n]*/g, "").replace(/'(?:[^']|'')*'/g, "''");
  const found: string[] = [];
  for (const match of code.matchAll(/\b(delete\s+from|update)\b/gi)) {
    // 文の終わり（; か RETURNING）までに、WHERE があるか。
    const rest = code.slice(match.index);
    const end = rest.search(/;|\breturning\b/i);
    const statement = end === -1 ? rest : rest.slice(0, end);
    if (!/\bwhere\b/i.test(statement)) found.push(statement.trim().split(/\s+/).join(" "));
  }
  for (const match of code.matchAll(/\bcreate\s+(temporary|temp)\b[^;]*/gi)) {
    found.push(match[0].trim().split(/\s+/).join(" "));
  }
  return found;
}

describe("unsafeStatements", () => {
  it.each([
    "delete from pg_temp.stock;",
    "begin\n  update public.t set a = 1;\nend",
    "create temporary table if not exists pg_temp.x (id int) on commit drop;",
    "with moved as (update public.t set a = 1 returning 1) select 1",
  ])("%j を見つける", (source) => {
    expect(unsafeStatements(source)).toHaveLength(1);
  });

  it.each([
    "delete from public.t where id = 1;",
    "update public.t s set a = 1 where s.id = p_id returning 1",
    "-- delete from t;\nselect 1",
    "raise exception 'delete from t';",
    "select 'update' from t where true;",
  ])("%j は問題にしない", (source) => {
    expect(unsafeStatements(source)).toEqual([]);
  });
});

describe("DBの関数", () => {
  it("WHERE のない DELETE・UPDATE と、一時表を作る文を使わない", async () => {
    const rows = await db.asOwner(
      `select p.proname as name, p.prosrc as source
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'`,
    );
    expect(rows.length).toBeGreaterThan(20);
    const unsafe = rows.flatMap((row) =>
      unsafeStatements(String(row.source)).map((statement) => `${String(row.name)}: ${statement}`),
    );
    expect(unsafe).toEqual([]);
  });
});
