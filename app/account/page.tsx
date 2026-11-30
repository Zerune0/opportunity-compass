import type { Metadata } from "next";
import { AccountPage } from "./AccountPage";

export const metadata: Metadata = {
  title: "Account · Opportunity Compass",
};

export default function Account() {
  return <AccountPage />;
}
