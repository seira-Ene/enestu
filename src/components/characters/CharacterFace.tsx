import Image from "next/image";
import { useHydrated } from "@/lib/use-hydrated";
import type { CharacterMood } from "@/themes/types";

/**
 * 画像の丸い顔。心配な表情は色と汗で表す。
 * expression があれば、喜んでいる絵か泣いている絵の顔の部分を重ねる。
 * 泣いている絵は、涙を1粒落とし、しばらくしたら消える（動きを減らす設定では消さない）。
 */
export function CharacterFace({
  src,
  mood,
  expression = null,
}: {
  src: string;
  mood: CharacterMood;
  expression?: { kind: "happy" | "sad"; src: string } | null;
}) {
  const isHydrated = useHydrated();
  const isWorried = mood === "worried";
  return (
    <span aria-hidden="true" className="relative block size-full">
      {isHydrated && (
        <Image
          key={src}
          src={src}
          alt=""
          width={320}
          height={320}
          unoptimized
          className={`size-full rounded-full object-cover ${
            isWorried ? "brightness-90 saturate-50" : ""
          }`}
        />
      )}
      {isWorried && (
        <svg
          viewBox="0 0 20 28"
          className="absolute top-0 right-0 h-1/4 w-auto"
        >
          <path
            d="M10 1c5 8 8 12 8 17a8 8 0 0 1-16 0c0-5 3-9 8-17z"
            fill="#8fd3ff"
            stroke="#ffffff"
            strokeWidth="2"
          />
        </svg>
      )}
      {/* 表情の絵は、汗の上に重ねる（泣き顔が消えたら、汗が見える）。 */}
      {isHydrated && expression !== null && (
        <span
          key={expression.src}
          data-face={expression.kind}
          className="face-expression absolute inset-0 overflow-hidden rounded-full"
        >
          <Image
            src={expression.src}
            alt=""
            width={640}
            height={700}
            unoptimized
            // 縦長の絵の、顔のあたりを大きく見せる。
            className="size-full origin-[50%_24%] scale-[1.9] object-cover object-top"
          />
          {expression.kind === "sad" && <span className="face-tear" />}
        </span>
      )}
    </span>
  );
}
