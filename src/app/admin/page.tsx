import type { Metadata } from "next";
import { AdminPage } from "./AdminPage";

export const metadata: Metadata = { title: "通報と非表示", robots: { index: false } };

export default function Admin() {
  return (
    <>
      <h1>通報と非表示</h1>
      <AdminPage />
    </>
  );
}
