import type { Metadata } from "next";
import Link from "next/link";
import "katex/dist/katex.min.css";
import "./globals.css";
import { UserMenu } from "@/components/UserMenu";
import { supabaseConfigured } from "@/lib/env";

export const metadata: Metadata = {
  title: { default: "davixiv", template: "%s — davixiv" },
  description: "数学の原稿置き場",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja">
      <body>
        <header className="site-header">
          <div className="wrap bar">
            <Link className="brand" href="/">
              davixiv
            </Link>
            <span className="brand-sub">数学の原稿置き場</span>
            <nav>
              <Link href="/list">分野</Link>
              <Link href="/guide">使い方</Link>
              <UserMenu />
            </nav>
          </div>
        </header>
        {!supabaseConfigured && (
          <div className="wrap notice">
            Supabase の接続先が未設定である. <code>.env.local</code> に <code>NEXT_PUBLIC_SUPABASE_URL</code> と{" "}
            <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> を書く (README を参照).
          </div>
        )}
        <main className="wrap">{children}</main>
        <footer className="site-footer">
          <div className="wrap">davixiv · 原稿の著作権は各投稿者にある · <Link href="/rules">投稿の決まりと個人情報</Link></div>
        </footer>
      </body>
    </html>
  );
}
