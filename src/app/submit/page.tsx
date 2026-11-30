import type { Metadata } from "next";
import { SubmitForm } from "@/components/SubmitForm";
import { getCategories } from "@/lib/data";

export const metadata: Metadata = { title: "投稿する" };

export default async function SubmitPage() {
  const categories = await getCategories();
  return (
    <>
      <h1>投稿する</h1>
      <SubmitForm mode="new" categories={categories} />
    </>
  );
}
