import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  SUPPORT_BUSY_MESSAGE,
  SUPPORT_DAILY_LIMIT,
  SUPPORT_TOTAL_DAILY_LIMIT,
} from "@/domain/support";
import { TestDb } from "./test-db";

/** お問い合わせ：足すだけ・上限・形の確かめ・管理者の書き換え。 */

let db: TestDb;
let alice: string;
let device: string;

beforeAll(async () => {
  db = await TestDb.create();
});

beforeEach(async () => {
  await db.clear();
  alice = await db.createUser();
  device = randomUUID();
});

afterAll(async () => {
  await db.close();
});

/** ログインした人が送る。 */
const sendAsUser = (user: string, body = "ボタンが押せません", email: string | null = null) =>
  db.as(
    { user },
    `insert into support_messages (user_id, kind, body, reply_email, page)
     values ($1, 'bug', $2, $3, '/account')`,
    [user, body, email],
  );

/** 未ログインの端末の分を、サーバーが送る。 */
const sendAsDevice = (id: string = device, body = "ログインできません") =>
  db.as(
    "service_role",
    `insert into support_messages (device_id, kind, body) values ($1, 'other', $2)`,
    [id, body],
  );

async function errorOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const count = async () =>
  Number((await db.asOwner("select count(*)::int as n from support_messages"))[0]?.n);

/** 上限を試すため、トリガーを通さずに件数を入れる。 */
async function fill(column: "user_id" | "device_id" | null, owner: string | null, rows: number) {
  await db.asOwner("alter table support_messages disable trigger user");
  try {
    await db.asOwner(
      `insert into support_messages (device_id, user_id, kind, body, created_at)
       select case when $1 = 'user_id' then null else coalesce($2::uuid, gen_random_uuid()) end,
              case when $1 = 'user_id' then $2::uuid else null end,
              'other', 'x', now() - interval '1 hour'
       from generate_series(1, $3::int)`,
      [column, owner, rows],
    );
  } finally {
    await db.asOwner("alter table support_messages enable trigger user");
  }
}

describe("送る", () => {
  it("ログインした人も、未ログインの端末も送れる。最初は未対応", async () => {
    await sendAsUser(alice, "画面が真っ白になります", "hanako@example.com");
    await sendAsDevice();
    const rows = await db.asOwner(
      "select kind, body, reply_email, page, status, admin_note from support_messages order by id",
    );
    expect(rows).toEqual([
      {
        kind: "bug",
        body: "画面が真っ白になります",
        reply_email: "hanako@example.com",
        page: "/account",
        status: "new",
        admin_note: null,
      },
      {
        kind: "other",
        body: "ログインできません",
        reply_email: null,
        page: null,
        status: "new",
        admin_note: null,
      },
    ]);
  });

  it("上限を数える列だけ、本人の行だけ読める", async () => {
    const bob = await db.createUser();
    await sendAsUser(alice);
    await sendAsDevice();
    expect(
      await db.as({ user: alice }, "select id, created_at from support_messages"),
    ).toHaveLength(1);
    expect(await db.as({ user: bob }, "select id from support_messages")).toEqual([]);
    for (const column of ["body", "reply_email", "page", "kind", "status", "admin_note"]) {
      expect(
        await errorOf(() => db.as({ user: alice }, `select ${column} from support_messages`)),
      ).toMatch(/permission denied/);
    }
  });

  it("送った人は、読めず、変えられず、消せない", async () => {
    await sendAsUser(alice);
    for (const sql of [
      "select * from support_messages",
      "update support_messages set body = 'x' where true",
      "delete from support_messages where true",
    ]) {
      expect(await errorOf(() => db.as({ user: alice }, sql))).toMatch(/permission denied/);
    }
    for (const sql of [
      "select * from support_messages",
      "delete from support_messages where true",
    ]) {
      expect(await errorOf(() => db.as("service_role", sql))).toMatch(/permission denied/);
    }
  });

  it("状態とメモは、送るときに入れられない", async () => {
    for (const column of ["status", "admin_note"]) {
      const value = column === "status" ? "done" : "メモ";
      expect(
        await errorOf(() =>
          db.as(
            { user: alice },
            `insert into support_messages (user_id, kind, body, ${column}) values ($1, 'bug', 'x', $2)`,
            [alice, value],
          ),
        ),
      ).toMatch(/permission denied/);
    }
  });

  it("ほかの人や端末になりすまして送れない", async () => {
    const bob = await db.createUser();
    expect(
      await errorOf(() =>
        db.as(
          { user: alice },
          "insert into support_messages (user_id, kind, body) values ($1, 'bug', 'x')",
          [bob],
        ),
      ),
    ).toMatch(/row-level security/);
    // 端末の列は、ログインした人には入れられない。
    expect(
      await errorOf(() =>
        db.as(
          { user: alice },
          "insert into support_messages (device_id, kind, body) values ($1, 'bug', 'x')",
          [device],
        ),
      ),
    ).toMatch(/permission denied/);
    // 未ログインの人（anon）は、直接は送れない。
    expect(
      await errorOf(() =>
        db.as(
          "anon",
          "insert into support_messages (device_id, kind, body) values ($1, 'bug', 'x')",
          [device],
        ),
      ),
    ).toMatch(/permission denied/);
  });
});

describe("形の確かめ", () => {
  it.each([
    ["空の内容", "kind, body", "'bug', ''"],
    ["空白だけの内容", "kind, body", `'bug', E' \\n\\t '`],
    ["長すぎる内容", "kind, body", `'bug', repeat('あ', 1001)`],
    ["知らない種類", "kind, body", "'praise', 'x'"],
    ["形の違うメール", "kind, body, reply_email", "'bug', 'x', 'hanako@example'"],
    ["空白の入ったメール", "kind, body, reply_email", "'bug', 'x', 'hana ko@example.com'"],
    ["長すぎるメール", "kind, body, reply_email", `'bug', 'x', repeat('a', 250) || '@x.jp'`],
    ["形の違う画面の場所", "kind, body, page", "'bug', 'x', 'https://evil.example'"],
  ])("%s は断る", async (_label, columns, values) => {
    expect(
      await errorOf(() =>
        db.asOwner(`insert into support_messages (device_id, ${columns}) values ($1, ${values})`, [
          device,
        ]),
      ),
    ).toMatch(/check constraint/);
  });

  it("1000文字ちょうどと、改行を含む内容は受け付ける", async () => {
    await sendAsDevice(device, "あ".repeat(1000));
    await sendAsDevice(randomUUID(), "1行目\n2行目");
    expect(await count()).toBe(2);
  });

  it("持ち主は、端末か利用者のどちらか1つ", async () => {
    expect(
      await errorOf(() =>
        db.asOwner(
          "insert into support_messages (device_id, user_id, kind, body) values ($1, $2, 'bug', 'x')",
          [device, alice],
        ),
      ),
    ).toMatch(/support_messages_one_owner/);
    expect(
      await errorOf(() =>
        db.asOwner("insert into support_messages (kind, body) values ('bug', 'x')"),
      ),
    ).toMatch(/support_messages_one_owner/);
  });
});

describe("上限", () => {
  it(`持ち主ごとに24時間で${SUPPORT_DAILY_LIMIT}件まで。24時間より前は数えない`, async () => {
    for (let i = 0; i < SUPPORT_DAILY_LIMIT; i++) await sendAsUser(alice);
    expect(await errorOf(() => sendAsUser(alice))).toBe("row_limit");
    // ほかの持ち主は別に数える。
    await sendAsDevice();
    await db.asOwner(
      "update support_messages set created_at = now() - interval '25 hours' where user_id = $1",
      [alice],
    );
    expect(await errorOf(() => sendAsUser(alice))).toBeNull();
  });

  it(`端末も${SUPPORT_DAILY_LIMIT}件まで`, async () => {
    await fill("device_id", device, SUPPORT_DAILY_LIMIT);
    expect(await errorOf(() => sendAsDevice())).toBe("row_limit");
    expect(await errorOf(() => sendAsDevice(randomUUID()))).toBeNull();
  });

  it(`全体でも24時間で${SUPPORT_TOTAL_DAILY_LIMIT}件まで`, async () => {
    await fill(null, null, SUPPORT_TOTAL_DAILY_LIMIT - 1);
    expect(await errorOf(() => sendAsDevice())).toBeNull();
    expect(await errorOf(() => sendAsUser(alice))).toBe(SUPPORT_BUSY_MESSAGE);
    await db.asOwner(
      "update support_messages set created_at = now() - interval '25 hours' where true",
    );
    expect(await errorOf(() => sendAsUser(alice))).toBeNull();
  });
});

describe("管理者と持ち主", () => {
  it("管理者が状態やメモを変えると、変えた日時が新しくなる", async () => {
    await sendAsDevice();
    await db.asOwner(
      "update support_messages set updated_at = now() - interval '1 day' where true",
    );
    await db.asOwner(
      "update support_messages set status = 'done', admin_note = '直しました' where true",
    );
    const [row] = await db.asOwner(
      "select status, admin_note, updated_at > now() - interval '1 minute' as touched from support_messages",
    );
    expect(row).toEqual({ status: "done", admin_note: "直しました", touched: true });
    await expect(
      db.asOwner("update support_messages set status = 'closed' where true"),
    ).rejects.toThrow(/check constraint/);
  });

  it("アカウントを消すと、その人のお問い合わせも消える。端末の分は残る", async () => {
    await sendAsUser(alice);
    await sendAsDevice();
    await db.asOwner("delete from auth.users where id = $1", [alice]);
    expect(await count()).toBe(1);
  });

  it("引き継いでも、端末のお問い合わせは移さない", async () => {
    await sendAsDevice();
    await db.as("service_role", "select * from claim_device_records($1, $2)", [device, alice]);
    const [row] = await db.asOwner("select device_id, user_id from support_messages");
    expect(row).toEqual({ device_id: device, user_id: null });
  });
});
