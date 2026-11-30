import type { Metadata } from "next";
import { MyPage } from "./MyPage";

export const metadata: Metadata = { title: "管理画面" };

export default function Me() {
  return (
    <>
      <h1>管理画面</h1>
      <MyPage />
    </>
  );
}
