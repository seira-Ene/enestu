import "server-only";
import { decideOwner } from "@/domain/account";
import { isWriteMethod, MAINTENANCE_MESSAGE } from "@/domain/app-status";
import {
  accountChanged,
  badRequest,
  serverError,
  signedOut,
  underMaintenance,
} from "./api-response";
import { readAppStatus } from "./app-status-server";
import { createSupabaseAdminClient } from "./supabase/server";
import {
  createSessionClient,
  readSession,
  saveAccountMarker,
  type Session,
  type SessionClient,
} from "./supabase/session";

/** 記録の持ち主。読み取りと変更は、必ず column と id で絞り込む。 */
export type Owner =
  | {
      readonly kind: "device";
      readonly column: "device_id";
      readonly id: string;
      /** 追加する行に入れる、持ち主の列。 */
      readonly columns: { readonly device_id: string };
      /** RLSを迂回するため、絞り込みを忘れると他人の記録に触れる。 */
      readonly db: ReturnType<typeof createSupabaseAdminClient>;
    }
  | {
      readonly kind: "user";
      readonly column: "user_id";
      readonly id: string;
      readonly columns: { readonly user_id: string };
      /** 本人のトークンで接続する。RLSも効く。 */
      readonly db: SessionClient;
    };

export type OwnerResult =
  | { readonly ok: true; readonly value: Owner }
  | { readonly ok: false; readonly response: Response };

export type ResolveOptions = {
  /** メンテナンス中でも保存を受け付けるか（お問い合わせだけ）。 */
  readonly allowDuringMaintenance?: boolean;
};

/**
 * リクエストの持ち主を決める。決められなければ、返すべき応答を渡す。
 * メンテナンス中は、管理者のほかの保存（POST など）を断る。
 */
export async function resolveOwner(
  request: Request,
  options: ResolveOptions = {},
): Promise<OwnerResult> {
  // ビルド時の事前生成はここで中断される。try の中に入れないこと。
  const accountId = request.headers.get("x-account-id");
  const deviceId = request.headers.get("x-device-id");
  try {
    const session = await readSession();
    const decision = decideOwner({
      accountId,
      deviceId,
      sessionUserId: session?.account.id ?? null,
    });
    if (decision.kind === "invalid") return reject(badRequest(decision.error));
    if (decision.kind === "device") {
      return guardMaintenance(
        request,
        {
          kind: "device",
          column: "device_id",
          id: decision.id,
          columns: { device_id: decision.id },
          db: createSupabaseAdminClient(),
        },
        session,
        options,
      );
    }
    if (decision.kind === "signed_out" || session === null) {
      return reject(signedOut());
    }
    if (decision.kind === "account_changed") {
      // 読み込み直せば直るように、画面用の印を実際のログインに合わせる。
      await saveAccountMarker(session.account.id);
      return reject(accountChanged());
    }
    return guardMaintenance(
      request,
      {
        kind: "user",
        column: "user_id",
        id: decision.id,
        columns: { user_id: decision.id },
        db: session.client,
      },
      session,
      options,
    );
  } catch (error) {
    return reject(serverError("ログインの確認", error));
  }
}

/**
 * メンテナンス中の保存を断る。読むだけの操作と、お問い合わせと、管理者は通す。
 * 状態は秘密の鍵を使わずに読む（ログイン中は本人の接続、未ログインは公開の鍵の接続）。
 */
async function guardMaintenance(
  request: Request,
  owner: Owner,
  session: Session | null,
  options: ResolveOptions,
): Promise<OwnerResult> {
  if (options.allowDuringMaintenance === true || !isWriteMethod(request.method)) {
    return accept(owner);
  }
  const status = await readAppStatus(session?.client ?? (await createSessionClient()));
  if (!status.maintenance) return accept(owner);
  if (owner.kind === "user") {
    const { data, error } = await owner.db.rpc("is_admin");
    if (error) throw error;
    if (data === true) return accept(owner);
  }
  return reject(underMaintenance(MAINTENANCE_MESSAGE));
}

function accept(value: Owner): OwnerResult {
  return { ok: true, value };
}

function reject(response: Response): OwnerResult {
  return { ok: false, response };
}
