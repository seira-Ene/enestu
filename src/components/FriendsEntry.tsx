import Link from "next/link";
import { incomingCount } from "@/domain/friends";
import { fetchFriends } from "@/lib/friends-api";
import { useRemote } from "@/lib/use-remote";
import { useAccount } from "./AccountProvider";
import { SECONDARY_BUTTON } from "./form-styles";

/** ホームの、フレンドの画面への入り口。ログインした人だけに出し、届いた申請の数を添える。 */
export function FriendsEntry() {
  const { data } = useAccount();
  // 未ログインの人には、フレンドを読みに行かない。
  if (data?.kind !== "signed_in") return null;
  return <SignedInEntry />;
}

function SignedInEntry() {
  const { data } = useRemote(fetchFriends);
  const count = data === null ? 0 : incomingCount(data);
  return (
    <Link href="/friends" className={`${SECONDARY_BUTTON} flex items-center justify-center gap-2`}>
      フレンド
      {count > 0 && (
        <span
          data-friend-requests={count}
          className="rounded-full border-2 border-primary px-2 text-sm"
        >
          申請{count}件
        </span>
      )}
    </Link>
  );
}
