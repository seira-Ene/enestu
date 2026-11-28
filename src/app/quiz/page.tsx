import type { Metadata } from "next";
import { Suspense } from "react";
import { QuizScreen } from "@/components/QuizScreen";
import { LoadingBlock } from "@/components/LoadingBlock";

export const metadata: Metadata = { title: "テスト | エネスタ" };

export default function QuizPage() {
  // URLの ?subject= はサーバーでは分からないため、Suspense で待つ。
  return (
    <Suspense
      fallback={
        <main className="flex-1 p-6">
          <LoadingBlock />
        </main>
      }
    >
      <QuizScreen />
    </Suspense>
  );
}
