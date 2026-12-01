import type { Metadata } from "next";
import { Suspense } from "react";
import { FriendsScreen } from "@/components/FriendsScreen";
import { LoadingBlock } from "@/components/LoadingBlock";

export const metadata: Metadata = { title: "フレンド | エネスタ" };

export default function FriendsPage() {
  // 共有リンクの ?code= はサーバーでは分からないため、Suspense で待つ。
  return (
    <Suspense
      fallback={
        <main className="flex-1 p-6">
          <LoadingBlock />
        </main>
      }
    >
      <FriendsScreen />
    </Suspense>
  );
}
