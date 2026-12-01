import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  BLOCK_LIMIT,
  FRIEND_ATTEMPT_DAILY_LIMIT,
  FRIEND_CODE_CHARS,
  FRIEND_LIMIT,
  PENDING_REQUEST_LIMIT,
} from "@/domain/friends";
import { TestDb, type Row } from "./test-db";

/** フレンド：コード・申請・承認・断る・やめる・ブロックが、本人の分だけ、上限の中でできること。 */

let db: TestDb;
let alice: string;
let bob: string;

beforeAll(async () => {
  db = await TestDb.create();
});

beforeEach(async () => {
  await db.clear();
  alice = await named("アリス");
  bob = await named("ボブ");
});

afterAll(async () => {
  await db.close();
});

/** 主人公の名前を決めた利用者を作る。 */
async function named(name: string): Promise<string> {
  const user = await db.createUser();
  await db.asOwner(
    "insert into user_settings (user_id, world_id, hero_name) values ($1, 'cafe', $2)",
    [user, name],
  );
  return user;
}

async function attempt(
  user: string,
  sql: string,
  params: unknown[] = [],
): Promise<{ rows: Row[]; error: string | null }> {
  try {
    return { rows: await db.as({ user }, sql, params), error: null };
  } catch (error) {
    if (error instanceof Error) return { rows: [], error: error.message };
    throw error;
  }
}

const one = async (user: string, sql: string, params: unknown[] = []) => {
  const { rows, error } = await attempt(user, sql, params);
  if (error !== null) throw new Error(error);
  return Object.values(rows[0] ?? {})[0];
};

const codeOf = async (user: string, renew = false) =>
  String(await one(user, "select my_friend_code($1)", [renew]));
const request = async (user: string, code: string) =>
  String(await one(user, "select my_friend_request($1)", [code]));
const respond = async (user: string, link: number, accept: boolean) =>
  String(await one(user, "select my_friend_respond($1, $2)", [link, accept]));
const remove = async (user: string, link: number) =>
  Boolean(await one(user, "select my_friend_remove($1)", [link]));
const block = async (user: string, link: number) =>
  Boolean(await one(user, "select my_friend_block($1)", [link]));

/** 一覧（行の番号・状態・名前）。 */
async function list(user: string): Promise<{ id: number; state: string; name: unknown }[]> {
  const rows = await db.as({ user }, "select * from my_friend_list()");
  return rows.map((row) => ({ id: Number(row.link_id), state: String(row.state), name: row.name }));
}

/** alice が bob に申請し、その行の番号を返す。 */
async function aliceAsksBob(): Promise<number> {
  expect(await request(alice, await codeOf(bob))).toBe("sent");
  const [link] = await list(bob);
  if (link === undefined) throw new Error("申請がない");
  return link.id;
}

/** 名前を決めた利用者を count 人作り、全員を alice のフレンドにする（上限を試すため、表に直接入れる）。 */
async function befriendMany(user: string, count: number): Promise<void> {
  await db.asOwner(
    `with made as (
       insert into auth.users (id) select gen_random_uuid() from generate_series(1, $2::int)
       returning id
     )
     insert into friend_links (user_a, user_b, requested_by, status, accepted_at)
     select least($1::uuid, id), greatest($1::uuid, id), $1, 'accepted', now() from made`,
    [user, count],
  );
}

describe("フレンドコード", () => {
  it("8文字で、読み間違えやすい文字を使わない。同じ人には同じコード", async () => {
    const code = await codeOf(alice);
    expect(code).toMatch(new RegExp(`^[${FRIEND_CODE_CHARS}]{8}$`));
    expect(code).not.toMatch(/[01OIL]/);
    expect(await codeOf(alice)).toBe(code);
    expect(await codeOf(bob)).not.toBe(code);
  });

  it("作り直すと、古いコードでは申請できない", async () => {
    const old = await codeOf(bob);
    const renewed = await codeOf(bob, true);
    expect(renewed).not.toBe(old);
    expect(await codeOf(bob)).toBe(renewed);
    expect(await request(alice, old)).toBe("not_found");
    expect(await request(alice, renewed)).toBe("sent");
  });

  it("たくさん作っても形がそろい、重ならない", async () => {
    const codes = await db.asOwner("select friend_code_new() as code from generate_series(1, 300)");
    const values = codes.map((row) => String(row.code));
    for (const code of values) expect(code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
    expect(new Set(values).size).toBe(values.length);
  });

  it("主人公の名前を決めていなければ、使えない", async () => {
    const nameless = await db.createUser();
    for (const sql of [
      "select my_friend_code(false)",
      "select my_friend_request('ABCDEFGH')",
      "select my_friend_respond(1, true)",
    ]) {
      expect((await attempt(nameless, sql)).error).toBe("no_name");
    }
  });

  it("形の違うコードは、表に入らない", async () => {
    await expect(
      db.asOwner("insert into friend_codes (user_id, code) values ($1, 'ABCDEFG0')", [alice]),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("申請と承認", () => {
  it("申請して承認すると、2人ともフレンドになる", async () => {
    const link = await aliceAsksBob();
    expect(await list(alice)).toEqual([{ id: link, state: "outgoing", name: "ボブ" }]);
    expect(await list(bob)).toEqual([{ id: link, state: "incoming", name: "アリス" }]);
    // 申請した側は、自分で承認できない。
    expect(await respond(alice, link, true)).toBe("not_found");

    expect(await respond(bob, link, true)).toBe("accepted");
    expect(await list(alice)).toEqual([{ id: link, state: "friend", name: "ボブ" }]);
    expect(await list(bob)).toEqual([{ id: link, state: "friend", name: "アリス" }]);
    expect(await request(alice, await codeOf(bob))).toBe("friends");
  });

  it("自分のコード・ない・申請済みは、それぞれ知らせる", async () => {
    expect(await request(alice, await codeOf(alice))).toBe("self");
    expect(await request(alice, "ZZZZZZZZ")).toBe("not_found");
    await aliceAsksBob();
    expect(await request(alice, await codeOf(bob))).toBe("already");
  });

  it("相手からも申請が来ていれば、その場でフレンドになる", async () => {
    const link = await aliceAsksBob();
    expect(await request(bob, await codeOf(alice))).toBe("accepted");
    expect(await list(alice)).toEqual([{ id: link, state: "friend", name: "ボブ" }]);
  });

  it("断ると、断った人の一覧から消え、申請した人には承認待ちのまま見える", async () => {
    const link = await aliceAsksBob();
    expect(await respond(bob, link, false)).toBe("declined");
    expect(await list(bob)).toEqual([]);
    expect(await list(alice)).toEqual([{ id: link, state: "outgoing", name: "ボブ" }]);
    expect(await request(alice, await codeOf(bob))).toBe("already");
    expect(await respond(bob, link, true)).toBe("not_found");
    // 断った人が、あとからコードで申請すれば、フレンドになれる。
    expect(await request(bob, await codeOf(alice))).toBe("accepted");
  });

  it("名前を変えると、相手の一覧の名前も変わる。消したら null", async () => {
    await aliceAsksBob();
    await db.asOwner("update user_settings set hero_name = null where user_id = $1", [bob]);
    expect((await list(alice))[0]?.name).toBeNull();
  });
});

describe("やめる・取り消す・ブロック", () => {
  it("フレンドはどちらからでもやめられ、送った申請は取り消せる。届いた申請は消せない", async () => {
    const link = await aliceAsksBob();
    expect(await remove(bob, link)).toBe(false);
    expect(await remove(alice, link)).toBe(true);
    expect(await list(bob)).toEqual([]);

    const again = await aliceAsksBob();
    await respond(bob, again, true);
    expect(await remove(bob, again)).toBe(true);
    expect(await list(alice)).toEqual([]);
  });

  it("ブロックするとつながりが消え、どちらから申請しても見つからない", async () => {
    const link = await aliceAsksBob();
    expect(await block(bob, link)).toBe(true);
    expect(await list(alice)).toEqual([]);
    expect(await request(alice, await codeOf(bob))).toBe("not_found");
    expect(await request(bob, await codeOf(alice))).toBe("not_found");

    const blocks = await db.as({ user: bob }, "select * from my_friend_blocks()");
    expect(blocks.map((row) => row.name)).toEqual(["アリス"]);
    // ブロックされた側には、ブロックの一覧に何も出ない。
    expect(await db.as({ user: alice }, "select * from my_friend_blocks()")).toEqual([]);
    // 解除は、ブロックした本人だけ。
    const blockId = blocks[0]?.block_id;
    expect(await one(alice, "select my_friend_unblock($1)", [blockId])).toBe(false);
    expect(await one(bob, "select my_friend_unblock($1)", [blockId])).toBe(true);
    expect(await request(alice, await codeOf(bob))).toBe("sent");
  });

  it("ほかの人のつながりは、操作できない", async () => {
    const carol = await named("キャロル");
    const link = await aliceAsksBob();
    expect(await respond(carol, link, true)).toBe("not_found");
    expect(await remove(carol, link)).toBe(false);
    expect(await block(carol, link)).toBe(false);
    expect(await list(carol)).toEqual([]);
    expect(await list(bob)).toHaveLength(1);
  });
});

describe("上限", () => {
  it(`コードでの申請は24時間で${FRIEND_ATTEMPT_DAILY_LIMIT}回まで。見つからなかった分も数える`, async () => {
    for (let i = 0; i < FRIEND_ATTEMPT_DAILY_LIMIT; i++) {
      expect(await request(alice, "ZZZZZZZZ")).toBe("not_found");
    }
    const over = await attempt(alice, "select my_friend_request($1)", [await codeOf(bob)]);
    expect(over.error).toBe("row_limit");
    // 24時間より前の分は数えない。
    await db.asOwner(
      "update friend_code_attempts set created_at = now() - interval '25 hours' where user_id = $1",
      [alice],
    );
    expect(await request(alice, await codeOf(bob))).toBe("sent");
  });

  it(`承認待ちの申請は${PENDING_REQUEST_LIMIT}件まで`, async () => {
    await db.asOwner(
      `with made as (
         insert into auth.users (id) select gen_random_uuid() from generate_series(1, $2::int)
         returning id
       )
       insert into friend_links (user_a, user_b, requested_by)
       select least($1::uuid, id), greatest($1::uuid, id), $1 from made`,
      [alice, PENDING_REQUEST_LIMIT],
    );
    expect(await request(alice, await codeOf(bob))).toBe("too_many");
  });

  it(`フレンドは${FRIEND_LIMIT}人まで。承認するときも、相手の人数を確かめる`, async () => {
    const link = await aliceAsksBob();
    await befriendMany(alice, FRIEND_LIMIT);
    expect(await respond(bob, link, true)).toBe("too_many");
    expect((await list(bob))[0]?.state).toBe("incoming");
    const carol = await named("キャロル");
    expect(await request(alice, await codeOf(carol))).toBe("too_many");
    // 上限の人への申請は届くが、承認するときに断られる。
    expect(await request(carol, await codeOf(alice))).toBe("sent");
    const incoming = (await list(alice)).find((link) => link.state === "incoming");
    expect(await respond(alice, Number(incoming?.id), true)).toBe("too_many");
  });

  it(`ブロックは${BLOCK_LIMIT}人まで`, async () => {
    await db.asOwner(
      `with made as (
         insert into auth.users (id) select gen_random_uuid() from generate_series(1, $2::int)
         returning id
       )
       insert into friend_blocks (blocker, blocked) select $1, id from made`,
      [bob, BLOCK_LIMIT],
    );
    const link = await aliceAsksBob();
    expect((await attempt(bob, "select my_friend_block($1)", [link])).error).toBe("row_limit");
    expect(await list(bob)).toHaveLength(1);
  });
});

describe("表と持ち主", () => {
  it("表は、本人もアプリの鍵も直接は読み書きできない", async () => {
    await aliceAsksBob();
    for (const table of ["friend_codes", "friend_links", "friend_blocks", "friend_code_attempts"]) {
      for (const sql of [`select * from ${table}`, `delete from ${table} where true`]) {
        expect((await attempt(alice, sql)).error).toMatch(/permission denied/);
        await expect(db.as("service_role", sql)).rejects.toThrow(/permission denied/);
      }
    }
  });

  it("未ログイン（anon）と端末の鍵は、関数を呼べない", async () => {
    for (const actor of ["anon", "service_role"] as const) {
      await expect(db.as(actor, "select * from my_friend_list()")).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("アカウントを消すと、コード・つながり・ブロック・記録も消える", async () => {
    const link = await aliceAsksBob();
    await codeOf(alice);
    await block(alice, link);
    await db.asOwner("delete from auth.users where id = $1", [alice]);
    for (const table of ["friend_codes", "friend_links", "friend_blocks", "friend_code_attempts"]) {
      const [row] = await db.asOwner(`select count(*)::int as n from ${table}`);
      expect(row?.n, table).toBe(table === "friend_codes" ? 1 : 0);
    }
  });
});
