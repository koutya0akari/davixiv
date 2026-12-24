"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { UserMenu, useAccount } from "@/components/UserMenu";

/** ヘッダーのメニュー. 広い画面では横に並べ, 狭い画面ではボタンで開く (切り替えの幅は globals.css). */
export function SiteNav() {
  const { account, unread } = useAccount();
  const pathname = usePathname();
  // 開いたときのパスを覚えておき, 「戻る」などで別のページへ移ったら閉じた扱いにする.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenAt(null);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenAt(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div className="site-nav" ref={root}>
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-expanded={open}
        aria-controls="site-menu"
        onClick={() => setOpenAt(open ? null : pathname)}
      >
        <span className="menu-icon" aria-hidden="true" />
        <span className="sr-only">メニュー</span>
        {unread > 0 && (
          <span className="menu-unread">
            {unread}
            <span className="sr-only"> 件の未読</span>
          </span>
        )}
      </button>
      <nav
        id="site-menu"
        className={open ? "open" : undefined}
        onClick={(e) => {
          // 今いるページへのリンクではパスが変わらないので, ここで閉じる.
          if ((e.target as Element).closest("a")) setOpenAt(null);
        }}
      >
        <Link href="/list">分野</Link>
        <Link href="/guide">使い方</Link>
        <UserMenu account={account} unread={unread} />
      </nav>
    </div>
  );
}
