import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountScreen } from "@/components/AccountScreen";
import { LoadingBlock } from "@/components/LoadingBlock";

export const metadata: Metadata = { title: "アカウント | エネスタ" };

export default function AccountPage() {
  // URLの ?login= はサーバーでは分からないため、Suspense で待つ。
  return (
    <Suspense
      fallback={
        <main className="flex-1 p-6">
          <LoadingBlock />
        </main>
      }
    >
      <AccountScreen />
    </Suspense>
  );
}
