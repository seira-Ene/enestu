import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TestDb, type Actor } from "./test-db";

/** 管理②：メンテナンスとお知らせ。だれでも読め、管理者だけが切り替えられること。 */

let db: TestDb;
let admin: string;
let alice: string;

beforeAll(async () => {
  db = await TestDb.create();
});

beforeEach(async () => {
  await db.clear();
  admin = await db.createUser();
  alice = await db.createUser();
  await db.asOwner("insert into app_admins (user_id) values ($1)", [admin]);
  // clear は表を空にするので、最初の1行を入れ直す（本番ではマイグレーションが入れる）。
  await db.asOwner("insert into app_status (id) values (1) on conflict (id) do nothing");
});

afterAll(async () => {
  await db.close();
});

async function errorOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const read = (actor: Actor) => db.as(actor, "select maintenance, notice from read_app_status()");
const set = (actor: Actor, maintenance: boolean, notice: string | null) =>
  db.as(actor, "select admin_set_status($1, $2) as ok", [maintenance, notice]);

describe("読む", () => {
  it("最初はメンテナンスでなく、お知らせもない。未ログインの人も読める", async () => {
    for (const actor of ["anon", "service_role", { user: alice }] as const) {
      expect(await read(actor)).toEqual([{ maintenance: false, notice: null }]);
    }
  });

  it("表は、だれも直接は読めず、書けない", async () => {
    for (const actor of ["anon", "service_role", { user: admin }] as const) {
      expect(await errorOf(() => db.as(actor, "select * from app_status"))).toMatch(
        /permission denied/,
      );
      expect(
        await errorOf(() => db.as(actor, "update app_status set maintenance = true where id = 1")),
      ).toMatch(/permission denied/);
    }
  });

  it("設定は1行だけ", async () => {
    expect(await errorOf(() => db.asOwner("insert into app_status (id) values (2)"))).toMatch(
      /app_status_single/,
    );
  });
});

describe("切り替える", () => {
  it("管理者は、メンテナンスとお知らせを切り替えられ、全員に見える。変えた人と日時が残る", async () => {
    expect(await set({ user: admin }, true, "  21時から30分ほど止めます  ")).toEqual([
      { ok: true },
    ]);
    for (const actor of ["anon", { user: alice }] as const) {
      expect(await read(actor)).toEqual([
        { maintenance: true, notice: "21時から30分ほど止めます" },
      ]);
    }
    const [row] = await db.asOwner(
      "select updated_by, updated_at > now() - interval '1 minute' as fresh from app_status",
    );
    expect(row).toEqual({ updated_by: admin, fresh: true });

    // 空のお知らせは、出さない（null）。
    await set({ user: admin }, false, " \n ");
    expect(await read("anon")).toEqual([{ maintenance: false, notice: null }]);
  });

  it("管理者でない人は断られ、何も変わらない", async () => {
    expect(await errorOf(() => set({ user: alice }, true, "x"))).toBe("forbidden");
    expect(await errorOf(() => set("anon", true, "x"))).toMatch(/permission denied/);
    expect(await errorOf(() => set("service_role", true, "x"))).toMatch(/permission denied/);
    expect(await read("anon")).toEqual([{ maintenance: false, notice: null }]);
  });

  it("お知らせは200文字まで", async () => {
    expect(await set({ user: admin }, false, "あ".repeat(200))).toEqual([{ ok: true }]);
    expect(await errorOf(() => set({ user: admin }, false, "あ".repeat(201)))).toMatch(
      /check constraint/,
    );
  });

  it("管理者の利用者を消しても、設定は残る（変えた人だけ空になる）", async () => {
    await set({ user: admin }, true, "止めます");
    await db.asOwner("delete from auth.users where id = $1", [admin]);
    expect(await db.asOwner("select maintenance, updated_by from app_status")).toEqual([
      { maintenance: true, updated_by: null },
    ]);
  });
});
