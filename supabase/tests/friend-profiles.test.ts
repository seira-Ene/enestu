import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TestDb, type Row } from "./test-db";

/** フレンド F2：自分と承認済みのフレンドだけを、見せてよい項目だけ返すこと。 */

let db: TestDb;
let alice: string;
let bob: string;

beforeAll(async () => {
  db = await TestDb.create();
});

beforeEach(async () => {
  await db.clear();
  alice = await named("アリス", "cafe", "rank:cafe:1");
  bob = await named("ボブ", "live", "rank:live:2");
});

afterAll(async () => {
  await db.close();
});

async function named(name: string, world: string, title: string | null): Promise<string> {
  const user = await db.createUser();
  await db.asOwner(
    "insert into user_settings (user_id, world_id, hero_name, title_id) values ($1, $2, $3, $4)",
    [user, world, name, title],
  );
  return user;
}

async function link(a: string, b: string, status = "accepted"): Promise<void> {
  await db.asOwner(
    `insert into friend_links (user_a, user_b, requested_by, status, accepted_at)
     values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, $3,
             case when $3 = 'accepted' then now() end)`,
    [a, b, status],
  );
}

/** 学習の記録。ago は、記録した（created_at）のがどれだけ前か。 */
async function study(user: string, seconds: number, ago = "0 seconds"): Promise<void> {
  await db.asOwner(
    `insert into study_logs (id, user_id, subject, started_at, ended_at, created_at)
     values (gen_random_uuid(), $1, '数学', now() - make_interval(secs => $2), now(),
             now() - $3::interval)`,
    [user, seconds, ago],
  );
}

const profiles = (user: string): Promise<Row[]> =>
  db.as({ user }, "select * from my_friend_profiles()");

describe("返す人", () => {
  it("自分を先頭に、承認済みのフレンドだけ。申請中・断った相手は返さない", async () => {
    const carol = await named("キャロル", "otome", null);
    const dave = await named("デイブ", "detective", null);
    await link(alice, bob);
    await link(carol, alice, "pending");
    await link(dave, alice, "declined");
    const rows = await profiles(alice);
    expect(rows.map((row) => [row.name, row.is_me, row.link_id === null])).toEqual([
      ["アリス", true, true],
      ["ボブ", false, false],
    ]);
    // 相手から見ても、同じつながり。
    expect((await profiles(bob)).map((row) => row.name)).toEqual(["ボブ", "アリス"]);
    expect((await profiles(carol)).map((row) => row.name)).toEqual(["キャロル"]);
  });

  it("未ログインとサーバーの鍵は呼べない", async () => {
    for (const actor of ["anon", "service_role"] as const) {
      await expect(db.as(actor, "select * from my_friend_profiles()")).rejects.toThrow(
        /permission denied/,
      );
    }
  });
});

describe("返す項目", () => {
  it("世界線・称号・レベル用の合計・今日・連続日数・今週を返す", async () => {
    await link(alice, bob);
    await study(bob, 600);
    const [card] = await db.asOwner(
      `insert into quiz_cards (id, user_id, subject, question, answer)
       values (gen_random_uuid(), $1, '数学', 'q', 'a') returning id`,
      [bob],
    );
    await db.asOwner(
      `insert into answer_logs (id, user_id, card_id, user_answer, is_correct, answered_at)
       values (gen_random_uuid(), $1, $2, 'x', true, now())`,
      [bob, card?.id],
    );
    await db.asOwner(
      "insert into daily_claims (user_id, day, kind, tickets) values ($1, daily_day(now()), 'login', 1)",
      [bob],
    );
    const [, friend] = await profiles(alice);
    expect(friend).toMatchObject({
      name: "ボブ",
      world_id: "live",
      title_id: "rank:live:2",
      study_seconds: 600,
      correct_count: 1,
      material_xp: 0,
      today_seconds: 600,
      streak: 1,
      week_seconds: 600,
    });
  });

  it("相手が隠した項目は null。レベルを隠すと、合計と称号の両方を返さない", async () => {
    await link(alice, bob);
    await study(bob, 300);
    await db.asOwner(
      `update user_settings set friend_show_world = false, friend_show_level = false,
         friend_show_today = false, friend_show_streak = false, friend_show_week = false
       where user_id = $1`,
      [bob],
    );
    const [me, friend] = await profiles(alice);
    expect(friend).toMatchObject({
      name: "ボブ",
      world_id: null,
      title_id: null,
      study_seconds: null,
      correct_count: null,
      material_xp: null,
      today_seconds: null,
      streak: null,
      week_seconds: null,
    });
    // 自分の分は、自分の設定に関係なく、いつもすべて返す。
    expect(me).toMatchObject({ world_id: "cafe", title_id: "rank:cafe:1" });
    const [self] = await profiles(bob);
    expect(self).toMatchObject({ world_id: "live", study_seconds: 300, week_seconds: 300 });
  });

  it("1つだけ隠せば、その項目だけ null", async () => {
    await link(alice, bob);
    await db.asOwner("update user_settings set friend_show_week = false where user_id = $1", [bob]);
    const [, friend] = await profiles(alice);
    expect(friend).toMatchObject({ world_id: "live", week_seconds: null, today_seconds: 0 });
  });

  it("設定の行がない人は、すべて見せる", async () => {
    const eve = await db.createUser();
    await link(alice, eve);
    const [, friend] = await profiles(alice);
    expect(friend).toMatchObject({ name: null, world_id: null, study_seconds: 0, week_seconds: 0 });
  });

  it("今週は、月曜の朝4時（日本時間）から数える", async () => {
    await link(alice, bob);
    const [{ monday }] = (await db.asOwner(
      "select date_trunc('week', daily_day(now()))::date::text as monday",
    )) as [{ monday: string }];
    // 月曜の朝4時ちょうどは今週、その1秒前は先週。
    const start = `('${monday}'::timestamp + interval '4 hours') at time zone 'Asia/Tokyo'`;
    await db.asOwner(
      `insert into study_logs (id, user_id, subject, started_at, ended_at, created_at)
       values (gen_random_uuid(), $1, '数学', ${start} - interval '100 seconds', ${start}, ${start}),
              (gen_random_uuid(), $1, '数学', ${start} - interval '200 seconds', ${start}, ${start} - interval '1 second')`,
      [bob],
    );
    const [, friend] = await profiles(alice);
    expect(friend?.week_seconds).toBe(100);
    expect(friend?.study_seconds).toBe(300);
  });
});

describe("見せる項目の設定", () => {
  it("本人は自分の行だけ書き換えられ、ほかの人の行は変わらない", async () => {
    await db.as(
      { user: alice },
      "update user_settings set friend_show_week = false where user_id = $1",
      [alice],
    );
    await db.as(
      { user: alice },
      "update user_settings set friend_show_week = false where user_id = $1",
      [bob],
    );
    const rows = await db.asOwner(
      "select user_id, friend_show_week from user_settings where user_id in ($1, $2)",
      [alice, bob],
    );
    expect(Object.fromEntries(rows.map((row) => [row.user_id, row.friend_show_week]))).toEqual({
      [alice]: false,
      [bob]: true,
    });
  });

  it("最初は、すべて見せる", async () => {
    const [row] = await db.asOwner(
      `select friend_show_world, friend_show_level, friend_show_today, friend_show_streak,
              friend_show_week from user_settings where user_id = $1`,
      [alice],
    );
    expect(Object.values(row ?? {})).toEqual([true, true, true, true, true]);
  });
});
