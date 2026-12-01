import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  EXCHANGE_DAILY_LIMIT,
  EXCHANGES,
  SPECIAL_TITLE_COST,
  XP_DAILY_LIMIT,
  XP_EXCHANGES,
} from "@/domain/exchange";
import { TestDb, type Actor, type Row } from "./test-db";

/** 素材の交換が、決めたレートで、持っている分だけ、二重にならずにできること。 */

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

type Owner = { readonly device: string } | { readonly user: string };
const columnOf = (owner: Owner) =>
  "user" in owner ? ["user_id", owner.user] : ["device_id", owner.device];

/** 景品を引いたことにする。{ "cafe-n1": 3 } なら3回。 */
async function give(owner: Owner, items: Readonly<Record<string, number>>): Promise<void> {
  const [column, id] = columnOf(owner);
  for (const [item, count] of Object.entries(items)) {
    await db.asOwner(
      `insert into gacha_pulls (${column}, batch_id, seq, item_id)
       select $1, gen_random_uuid(), 1, $2 from generate_series(1, $3::int)`,
      [id, item, count],
    );
  }
}

async function attempt(
  actor: Actor,
  sql: string,
  params: unknown[] = [],
): Promise<{ rows: Row[]; error: string | null }> {
  try {
    return { rows: await db.as(actor, sql, params), error: null };
  } catch (error) {
    if (error instanceof Error) return { rows: [], error: error.message };
    throw error;
  }
}

const exchange = (kind: string, world = "cafe", id: string = device) =>
  attempt("service_role", "select * from material_exchange($1, $2, $3)", [id, kind, world]);
const userExchange = (user: string, kind: string, world = "cafe") =>
  attempt({ user }, "select * from my_material_exchange($1, $2)", [kind, world]);

/** 端末の図鑑（景品ごとの持っている数）。 */
async function collection(id: string = device): Promise<Record<string, number>> {
  const rows = await db.as("service_role", "select * from gacha_collection($1)", [id]);
  return Object.fromEntries(rows.map((row) => [String(row.item_id), Number(row.copies)]));
}

const earned = async (id: string = device) =>
  Number(
    (await db.as("service_role", "select earned from gacha_status($1)", [id]))[0]?.earned,
  );

const allMaterials = (world: string, count: number) =>
  Object.fromEntries(
    ["n1", "n2", "n3", "r1", "r2", "r3"].map((slot) => [`${world}-${slot}`, count]),
  );

describe("券と交換", () => {
  it("ノーマル10個で券1枚。種類を混ぜて、多く持っている種類から使う", async () => {
    const { count } = EXCHANGES.ticket_n;
    await give({ device }, { "cafe-n1": 7, "cafe-n2": count - 8 });
    expect((await exchange("ticket_n")).error).toBe("not_enough");

    await give({ device }, { "cafe-n2": 1, "cafe-n3": 1 });
    // n1 が7、n2 が3、n3 が1。多い順に n1 を7、n2 を3 使う。
    const { rows } = await exchange("ticket_n");
    expect(rows).toEqual([{ kind: "ticket_n", tickets: 1, title_id: null }]);
    expect(await collection()).toEqual({ "cafe-n1": 0, "cafe-n2": 0, "cafe-n3": 1 });
    expect(await earned()).toBe(1);
  });

  it("同じ数なら景品の順に使い、余りは残す", async () => {
    await give({ device }, { "cafe-n3": 6, "cafe-n2": 6 });
    await exchange("ticket_n");
    expect(await collection()).toEqual({ "cafe-n2": 0, "cafe-n3": 2 });
  });

  it("レア5個で券1枚。ノーマルでは代わりにならない", async () => {
    const { count } = EXCHANGES.ticket_r;
    await give({ device }, { "live-r1": count - 1, "live-n1": 20 });
    expect((await exchange("ticket_r", "live")).error).toBe("not_enough");
    await give({ device }, { "live-r3": 1 });
    expect((await exchange("ticket_r", "live")).rows[0]).toMatchObject({ tickets: 1 });
    expect(await collection()).toMatchObject({ "live-r1": 0, "live-r3": 0, "live-n1": 20 });
  });

  it("ほかの世界線の素材や、報酬でもらった素材も数える。景品は使わない", async () => {
    await give({ device }, { "dungeon-n1": 10, "cafe-sr1": 3, "cafe-ssr1": 3 });
    expect((await exchange("ticket_n")).error).toBe("not_enough");
    await db.asOwner(
      `insert into daily_claims (device_id, day, kind, tickets, item_id)
       select $1, current_date - g, 'answers', 0, 'cafe-n2' from generate_series(1, 10) g`,
      [device],
    );
    expect((await exchange("ticket_n")).error).toBeNull();
    expect(await collection()).toMatchObject({ "cafe-n2": 0, "dungeon-n1": 10, "cafe-ssr1": 3 });
  });

  it("使い切ったあとは、もう交換できない", async () => {
    await give({ device }, { "cafe-n1": 19 });
    expect((await exchange("ticket_n")).error).toBeNull();
    expect((await exchange("ticket_n")).error).toBe("not_enough");
    expect(await earned()).toBe(1);
  });
});

describe("経験値と交換", () => {
  /** 今日の始まり（朝4時、日本時間）。 */
  const TODAY_START =
    "((daily_day(now())::timestamp + interval '4 hours') at time zone 'Asia/Tokyo')";

  const materialXp = async (id: string = device) =>
    Number(
      (await db.as("service_role", "select material_xp from progress_totals($1)", [id]))[0]
        ?.material_xp,
    );

  it("ノーマル5個で25、レア2個で30。レベル用の合計に入り、券は増えない", async () => {
    await give({ device }, { "cafe-n1": XP_EXCHANGES.xp_n.count + 1, "cafe-r2": 1, "cafe-r3": 1 });
    expect((await exchange("xp_n")).rows).toEqual([
      { kind: "xp_n", tickets: 0, title_id: null },
    ]);
    expect((await exchange("xp_r")).rows).toEqual([
      { kind: "xp_r", tickets: 0, title_id: null },
    ]);
    expect(await collection()).toEqual({ "cafe-n1": 1, "cafe-r2": 0, "cafe-r3": 0 });
    expect(await materialXp()).toBe(55);
    expect(await earned()).toBe(0);
    expect(
      await db.as(
        "service_role",
        "select study_seconds::int, correct_count::int, material_xp::int from progress_totals($1)",
        [device],
      ),
    ).toEqual([{ study_seconds: 0, correct_count: 0, material_xp: 55 }]);
  });

  it("足りなければ断る。ノーマルはレアの代わりにならない", async () => {
    await give({ device }, { "cafe-n1": 20, "cafe-r1": XP_EXCHANGES.xp_r.count - 1 });
    expect((await exchange("xp_r")).error).toBe("not_enough");
    expect(await materialXp()).toBe(0);
  });

  it("1日100まで。超える交換は断り、素材は減らない", async () => {
    await give({ device }, { "cafe-r1": 20, "cafe-n1": 30 });
    for (let i = 0; i < 3; i++) expect((await exchange("xp_r")).error).toBeNull();
    // 90 のあとは、25 でも超える。
    expect((await exchange("xp_n")).error).toBe("xp_limit");
    expect((await exchange("xp_r")).error).toBe("xp_limit");
    expect(await collection()).toEqual({ "cafe-r1": 14, "cafe-n1": 30 });
    expect(await materialXp()).toBe(90);
    // 券との交換は、上限と関係なくできる。
    expect((await exchange("ticket_n")).error).toBeNull();
  });

  it("ちょうど100までは交換できる。少しでも超えるなら断る", async () => {
    await give({ device }, { "cafe-n1": 30, "cafe-r1": 2 });
    for (let i = 0; i < 3; i++) expect((await exchange("xp_n")).error).toBeNull();
    // 75 のあとの 30 は、105 になるので断る。
    expect((await exchange("xp_r")).error).toBe("xp_limit");
    expect((await exchange("xp_n")).error).toBeNull();
    expect(await materialXp()).toBe(XP_DAILY_LIMIT);
    expect((await exchange("xp_n")).error).toBe("xp_limit");
  });

  it("上限は朝4時（日本時間）で戻る", async () => {
    await give({ device }, { "cafe-n1": 30 });
    for (let i = 0; i < 4; i++) await exchange("xp_n");
    // 今日の始まりちょうどは、今日の分。
    await db.asOwner(
      `update material_exchanges set created_at = ${TODAY_START} where device_id = $1`,
      [device],
    );
    expect((await exchange("xp_n")).error).toBe("xp_limit");
    // その1秒前は、昨日の分。
    await db.asOwner(
      `update material_exchanges set created_at = ${TODAY_START} - interval '1 second'
       where device_id = $1`,
      [device],
    );
    expect((await exchange("xp_n")).error).toBeNull();
    expect(await materialXp()).toBe(XP_DAILY_LIMIT + XP_EXCHANGES.xp_n.xp);
  });

  it("上限は持ち主ごと。ほかの人や端末の分は数えない", async () => {
    const other = randomUUID();
    await give({ device: other }, { "cafe-n1": 30 });
    for (let i = 0; i < 4; i++) await exchange("xp_n", "cafe", other);
    await give({ device }, { "cafe-n1": 5 });
    expect((await exchange("xp_n")).error).toBeNull();
  });

  it("ログインした人の分は my_progress_totals に入り、引き継いだ分も上限に数える", async () => {
    await give({ device }, { "cafe-n1": 15 });
    for (let i = 0; i < 3; i++) await exchange("xp_n");
    await db.as("service_role", "select * from claim_device_records($1, $2)", [device, alice]);
    expect(
      await db.as({ user: alice }, "select material_xp::int from my_progress_totals()"),
    ).toEqual([{ material_xp: 75 }]);
    expect(await materialXp()).toBe(0);

    await give({ user: alice }, { "cafe-n1": 10 });
    expect((await userExchange(alice, "xp_n")).error).toBeNull();
    expect((await userExchange(alice, "xp_n")).error).toBe("xp_limit");
    const bob = await db.createUser();
    expect(
      await db.as({ user: bob }, "select material_xp::int from my_progress_totals()"),
    ).toEqual([{ material_xp: 0 }]);
  });

  it("記録の経験値は、0から30まで", async () => {
    const insert = (xp: number) =>
      db.asOwner(
        `insert into material_exchanges (device_id, kind, world_id, tickets, xp)
         values ($1, 'xp_r', 'cafe', 0, $2)`,
        [device, xp],
      );
    await expect(insert(-1)).rejects.toThrow(/check constraint/);
    await expect(insert(31)).rejects.toThrow(/check constraint/);
    await expect(insert(30)).resolves.toEqual([]);
  });
});

describe("特別な称号", () => {
  it("6種を3個ずつで、世界線ごとに1回だけ", async () => {
    await give({ device }, { ...allMaterials("otome", SPECIAL_TITLE_COST), "otome-r2": 2 });
    // r2 だけ2個。
    expect(await collection()).toMatchObject({ "otome-r2": 2 });
    expect((await exchange("title", "otome")).error).toBe("not_enough");

    await give({ device }, { "otome-r2": 1, "otome-n1": 4 });
    const { rows } = await exchange("title", "otome");
    expect(rows).toEqual([{ kind: "title", tickets: 0, title_id: "craft:otome" }]);
    expect(await collection()).toEqual({
      ...allMaterials("otome", 0),
      "otome-n1": 4,
    });
    expect(await earned()).toBe(0);

    await give({ device }, allMaterials("otome", SPECIAL_TITLE_COST));
    expect((await exchange("title", "otome")).error).toBe("already_exchanged");
    // ほかの世界線は別。
    await give({ device }, allMaterials("live", SPECIAL_TITLE_COST));
    expect((await exchange("title", "live")).rows[0]).toMatchObject({ title_id: "craft:live" });
  });

  it("セットできる称号の形に、特別な称号が入る", async () => {
    await db.asOwner(
      "insert into user_settings (user_id, title_id) values ($1, 'craft:cafe')",
      [alice],
    );
    expect(
      await db.errorCode(
        { user: alice },
        "update user_settings set title_id = 'craft:mars' where user_id = $1",
        [alice],
      ),
    ).not.toBeNull();
  });
});

describe("断る", () => {
  it("知らない種類・世界線は断る", async () => {
    await give({ device }, { "cafe-n1": 20 });
    expect((await exchange("ticket_sr")).error).toBe("invalid_kind");
    expect((await exchange("ticket_n", "mars")).error).toBe("invalid_world");
  });
});

describe("上限", () => {
  it("24時間の回数を超えると断り、素材は減らない", async () => {
    await give({ device }, { "cafe-n1": 10 });
    await db.asOwner("alter table material_exchanges disable trigger material_exchanges_limit");
    try {
      await db.asOwner(
        `insert into material_exchanges (device_id, kind, world_id, tickets, created_at)
         select $1, 'ticket_n', 'dungeon', 0, now() - interval '1 hour'
         from generate_series(1, $2::int)`,
        [device, EXCHANGE_DAILY_LIMIT],
      );
    } finally {
      await db.asOwner("alter table material_exchanges enable trigger material_exchanges_limit");
    }
    expect((await exchange("ticket_n")).error).toBe("row_limit");
    expect(await collection()).toEqual({ "cafe-n1": 10 });
    // 24時間より前の分は数えない。
    await db.asOwner(
      "update material_exchanges set created_at = now() - interval '25 hours' where device_id = $1",
      [device],
    );
    expect((await exchange("ticket_n")).error).toBeNull();
  });
});

describe("持ち主", () => {
  it("ログインした人は、本人の素材だけで交換し、本人の記録だけを読める", async () => {
    const bob = await db.createUser();
    await give({ user: bob }, { "cafe-n1": 10 });
    expect((await userExchange(alice, "ticket_n")).error).toBe("not_enough");
    await give({ user: alice }, { "cafe-n1": 10 });
    expect((await userExchange(alice, "ticket_n")).error).toBeNull();
    expect(await db.as({ user: alice }, "select kind from material_exchanges")).toEqual([
      { kind: "ticket_n" },
    ]);
    expect(await db.as({ user: bob }, "select * from material_exchanges")).toEqual([]);
    expect(await db.as({ user: bob }, "select * from material_spends")).toEqual([]);
    expect(await db.as({ user: alice }, "select * from my_gacha_collection()")).toEqual([
      { item_id: "cafe-n1", copies: 0 },
    ]);
    expect(
      Number((await db.as({ user: alice }, "select earned from my_gacha_status()"))[0]?.earned),
    ).toBe(1);
  });

  it("記録を直接は足せず、書き換えも消すこともできない", async () => {
    await give({ user: alice }, { "cafe-n1": 10 });
    await userExchange(alice, "ticket_n");
    for (const actor of [{ user: alice }, "service_role"] as const) {
      const insert = await attempt(
        actor,
        `insert into material_exchanges (user_id, kind, world_id, tickets)
         values ($1, 'ticket_n', 'cafe', 1)`,
        [alice],
      );
      expect(insert.error).toMatch(/permission denied/);
      for (const table of ["material_exchanges", "material_spends"]) {
        expect((await attempt(actor, `delete from ${table}`)).error).toMatch(/permission denied/);
        expect((await attempt(actor, `update ${table} set created_at = now()`)).error).toMatch(
          /permission denied/,
        );
      }
    }
  });

  it("引き継ぐと、交換と使った素材も利用者に移る", async () => {
    await give({ device }, { "cafe-n1": 12, ...allMaterials("live", SPECIAL_TITLE_COST) });
    await exchange("ticket_n");
    await exchange("title", "live");
    await db.as("service_role", "select * from claim_device_records($1, $2)", [device, alice]);

    expect(await db.as({ user: alice }, "select * from my_gacha_collection()")).toEqual(
      expect.arrayContaining([
        { item_id: "cafe-n1", copies: 2 },
        { item_id: "live-r1", copies: 0 },
      ]),
    );
    expect(
      await db.as({ user: alice }, "select world_id from material_exchanges where kind = 'title'"),
    ).toEqual([{ world_id: "live" }]);
    expect(
      Number((await db.as({ user: alice }, "select earned from my_gacha_status()"))[0]?.earned),
    ).toBe(1);
    expect(await collection()).toEqual({});
    // 移ったあとも、同じ世界線の称号は2回目にならない。
    await give({ user: alice }, allMaterials("live", SPECIAL_TITLE_COST));
    expect((await userExchange(alice, "title", "live")).error).toBe("already_exchanged");
  });
});
