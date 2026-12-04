"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { showsMaintenanceScreen } from "@/domain/app-status";
import { APP_STATUS_CHANGED_EVENT, fetchAppStatus } from "@/lib/app-status-api";
import { useRemote } from "@/lib/use-remote";
import { HEADING, PANEL, SECONDARY_BUTTON } from "./form-styles";

/**
 * お知らせの帯と、メンテナンスの案内。
 * メンテナンス中は、一般の人には画面の代わりに案内を出す（アカウント画面と管理の画面は除く）。
 * 読み込めるまでは、いつもどおりの画面を出す。
 */
export function AppStatusGate({ children }: { children: ReactNode }) {
  const { data, reload } = useRemote(fetchAppStatus);
  const path = usePathname();

  // 画面に戻ってきたときと、管理者が切り替えたときに、読み直す。
  useEffect(() => {
    const refresh = () => void reload();
    window.addEventListener("focus", refresh);
    window.addEventListener(APP_STATUS_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener(APP_STATUS_CHANGED_EVENT, refresh);
    };
  }, [reload]);

  if (data === null) return children;
  const isBlocked = showsMaintenanceScreen(path, data);
  return (
    <>
      {data.maintenance && data.isAdmin && (
        <p
          data-admin-maintenance
          className="bg-primary px-4 py-2 text-center text-sm font-bold text-background"
        >
          メンテナンス中（管理者なので使えます）
        </p>
      )}
      {data.notice !== null && !isBlocked && (
        <aside
          aria-label="お知らせ"
          className="border-b-2 border-primary bg-surface px-4 py-2 text-center text-sm break-words"
        >
          📢 {data.notice}
        </aside>
      )}
      {isBlocked ? <MaintenanceScreen notice={data.notice} /> : children}
    </>
  );
}

function MaintenanceScreen({ notice }: { notice: string | null }) {
  return (
    <main className="flex flex-1 flex-col justify-center p-4">
      <section aria-labelledby="maintenance-title" className={`${PANEL} mx-auto w-full max-w-md`}>
        <h1 id="maintenance-title" className={HEADING}>
          メンテナンス中です
        </h1>
        <p className="leading-relaxed break-words">
          {notice ?? "ただいまメンテナンス中です。終わるまで、しばらくお待ちください。"}
        </p>
        <p className="text-sm">記録は消えていません。終わったら、いつもどおり使えます。</p>
        <Link href="/account" className={SECONDARY_BUTTON}>
          お問い合わせ・ログインへ
        </Link>
      </section>
    </main>
  );
}
