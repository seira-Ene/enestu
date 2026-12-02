import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TestDb, type Actor } from "./test-db";

/** 管理①：管理者だけが、お問い合わせを一覧し、状態とメモを変えられること。 */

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

/** お問い合わせを count 件入れる（上限を通さない）。古い順に body が「1件目」「2件目」…。 */
async function seed(count: number, owner: "device" | "user" = "device"): Promise<void> {
  await db.asOwner("alter table support_messages disable trigger user");
  try {
    await db.asOwner(
      `insert into support_messages (device_id, user_id, kind, body, reply_email, page)
       select case when $2 = 'device' then gen_random_uuid() end,
              case when $2 = 'user' then $3::uuid end,
              'bug', g || '件目', 'reply@example.com', '/account'
       from generate_series(1, $1::int) g`,
      [count, owner, alice],
    );
  } finally {
    await db.asOwner("alter table support_messages enable trigger user");
  }
}

const list = (actor: Actor, status: string | null = null, before: number | null = null) =>
  db.as(actor, "select * from admin_support_list($1, $2)", [status, before]);
const update = (actor: Actor, id: unknown, status: string, note: string | null) =>
  db.as(actor, "select admin_support_update($1, $2, $3) as ok", [id, status, note]);

describe("管理者かどうか", () => {
  it("is_admin は、呼んだ本人が管理者かだけを答える", async () => {
    expect(await db.as({ user: admin }, "select is_admin() as yes")).toEqual([{ yes: true }]);
    expect(await db.as({ user: alice }, "select is_admin() as yes")).toEqual([{ yes: false }]);
  });

  it("管理者の表は、だれも直接は読めず、足せない", async () => {
    for (const actor of [{ user: admin }, { user: alice }, "service_role", "anon"] as const) {
      expect(await errorOf(() => db.as(actor, "select * from app_admins"))).toMatch(
        /permission denied/,
      );
    }
    expect(
      await errorOf(() =>
        db.as({ user: alice }, "insert into app_admins (user_id) values ($1)", [alice]),
      ),
    ).toMatch(/permission denied/);
  });

  it("管理者でない人は、一覧も件数も更新も断られる", async () => {
    await seed(1);
    const [row] = await db.asOwner("select id from support_messages");
    for (const run of [
      () => list({ user: alice }),
      () => db.as({ user: alice }, "select * from admin_support_counts()"),
      () => update({ user: alice }, row?.id, "done", "x"),
    ]) {
      expect(await errorOf(run)).toBe("forbidden");
    }
    for (const actor of ["anon", "service_role"] as const) {
      expect(await errorOf(() => list(actor))).toMatch(/permission denied/);
    }
    // 断られたあとも、行は変わらない。
    expect(await db.asOwner("select status, admin_note from support_messages")).toEqual([
      { status: "new", admin_note: null },
    ]);
  });

  it("管理者の利用者を消すと、管理者でなくなる", async () => {
    await db.asOwner("delete from auth.users where id = $1", [admin]);
    expect(await db.asOwner("select count(*)::int as n from app_admins")).toEqual([{ n: 0 }]);
  });
});

describe("一覧", () => {
  it("新しい順に50件ずつ。続きは、最後の番号より前を返す", async () => {
    await seed(55);
    const first = await list({ user: admin });
    expect(first).toHaveLength(50);
    expect(first[0]?.body).toBe("55件目");
    expect(first[49]?.body).toBe("6件目");
    const rest = await list({ user: admin }, null, Number(first[49]?.id));
    expect(rest.map((row) => row.body)).toEqual(["5件目", "4件目", "3件目", "2件目", "1件目"]);
  });

  it("本文・返信先・画面・送った人の種類も返し、状態で絞り込める", async () => {
    await seed(2, "user");
    await seed(1, "device");
    const rows = await list({ user: admin });
    expect(rows[0]).toMatchObject({
      kind: "bug",
      body: "1件目",
      reply_email: "reply@example.com",
      page: "/account",
      status: "new",
      admin_note: null,
      by_user: false,
    });
    expect(rows.filter((row) => row.by_user === true)).toHaveLength(2);

    await update({ user: admin }, rows[0]?.id, "done", "直しました");
    expect((await list({ user: admin }, "done")).map((row) => row.admin_note)).toEqual([
      "直しました",
    ]);
    expect(await list({ user: admin }, "new")).toHaveLength(2);
  });

  it("状態ごとの件数", async () => {
    await seed(3);
    const [row] = await list({ user: admin });
    await update({ user: admin }, row?.id, "in_progress", null);
    const counts = await db.as(
      { user: admin },
      "select status, count::int from admin_support_counts() order by status",
    );
    expect(counts).toEqual([
      { status: "in_progress", count: 1 },
      { status: "new", count: 2 },
    ]);
  });
});

describe("更新", () => {
  it("状態とメモを変え、空のメモは null にする。変えた日時が新しくなる", async () => {
    await seed(1);
    await db.asOwner(
      "update support_messages set updated_at = now() - interval '1 day' where true",
    );
    const [row] = await list({ user: admin });
    expect(await update({ user: admin }, row?.id, "in_progress", "  調べています  ")).toEqual([
      { ok: true },
    ]);
    expect(
      await db.asOwner(
        "select status, admin_note, updated_at > now() - interval '1 minute' as touched from support_messages",
      ),
    ).toEqual([{ status: "in_progress", admin_note: "調べています", touched: true }]);
    await update({ user: admin }, row?.id, "done", "   ");
    expect(await db.asOwner("select admin_note from support_messages")).toEqual([
      { admin_note: null },
    ]);
  });

  it("ない番号は false。知らない状態と、長すぎるメモは断る", async () => {
    await seed(1);
    const [row] = await list({ user: admin });
    expect(await update({ user: admin }, 999_999, "done", null)).toEqual([{ ok: false }]);
    expect(await errorOf(() => update({ user: admin }, row?.id, "closed", null))).toMatch(
      /check constraint/,
    );
    expect(
      await errorOf(() => update({ user: admin }, row?.id, "done", "あ".repeat(2001))),
    ).toMatch(/check constraint/);
    expect(await update({ user: admin }, row?.id, "done", "あ".repeat(2000))).toEqual([
      { ok: true },
    ]);
  });

  it("送った人は、今までどおり本文を読めない", async () => {
    await seed(1, "user");
    expect(
      await errorOf(() => db.as({ user: alice }, "select body from support_messages")),
    ).toMatch(/permission denied/);
  });
});
