import type { Metadata } from "next";
import { LoginButton } from "./LoginButton";

export const metadata: Metadata = { title: "ログイン" };

export default function LoginPage() {
  return (
    <div className="login">
      <h1>ログイン</h1>
      <p className="muted">Google アカウントでログインすると, 原稿を投稿できる. 閲覧にログインは要らない.</p>
      <LoginButton />
    </div>
  );
}
