import type { Metadata } from "next";
import { NotificationsPage } from "./NotificationsPage";

export const metadata: Metadata = { title: "通知" };

export default function Notifications() {
  return (
    <>
      <h1>通知</h1>
      <NotificationsPage />
    </>
  );
}
