import type { Metadata } from "next";
import { AdminScreen } from "@/components/AdminScreen";

// 検索に出さない。管理者でなければ、画面の中で「ページが見つかりません」を出す。
export const metadata: Metadata = {
  title: "管理 | エネスタ",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminScreen />;
}
