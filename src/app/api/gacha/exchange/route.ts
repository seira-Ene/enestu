import { EXCHANGE_DAILY_LIMIT, parseExchangeRequest, XP_DAILY_LIMIT } from "@/domain/exchange";
import {
  alreadyExchanged,
  badRequest,
  isRowLimit,
  limitReached,
  notEnoughMaterials,
  readJson,
  serverError,
  success,
  xpLimitReached,
} from "@/lib/api-response";
import { resolveOwner } from "@/lib/owner";

/** 素材を、券・経験値・特別な称号と交換する。足りるか・どれを使うかはDBの関数が決める。 */
export async function POST(request: Request): Promise<Response> {
  const owner = await resolveOwner(request);
  if (!owner.ok) return owner.response;

  const input = parseExchangeRequest(await readJson(request));
  if (!input.ok) return badRequest(input.error);

  const action = "素材の交換";
  try {
    const { kind, world } = input.value;
    const { data, error } =
      owner.value.kind === "user"
        ? await owner.value.db.rpc("my_material_exchange", {
            p_kind: kind,
            p_world_id: world,
          })
        : await owner.value.db.rpc("material_exchange", {
            p_device_id: owner.value.id,
            p_kind: kind,
            p_world_id: world,
          });
    if (error?.message === "not_enough") return notEnoughMaterials();
    if (error?.message === "already_exchanged") return alreadyExchanged();
    if (error?.message === "xp_limit") return xpLimitReached(XP_DAILY_LIMIT);
    if (isRowLimit(error)) {
      return limitReached(
        `素材の交換は24時間で${EXCHANGE_DAILY_LIMIT}回までです。時間をおいてから試してください。`,
      );
    }
    if (error) return serverError(action, error);
    const row = data[0];
    if (row === undefined) return serverError(action, "行がない");
    return success({
      exchange: { kind, tickets: row.tickets, titleId: row.title_id },
    });
  } catch (error) {
    return serverError(action, error);
  }
}
