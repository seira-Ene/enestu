"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * スマホの見出しに置く、ガチャへの入口。PC版では左メニューにあるため出さない。
 * ガチャの画面にいるときは、塗りつぶして「今ここ」と分かるようにする。
 */
export function GachaLink() {
  const isHere = usePathname() === "/gacha";
  return (
    <Link
      href="/gacha"
      aria-current={isHere ? "page" : undefined}
      className={`shrink-0 rounded-full border border-accent px-3 py-1 text-xs ${
        isHere ? "bg-primary text-background" : "bg-background"
      }`}
    >
      ガチャ
    </Link>
  );
}
