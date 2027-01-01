import type { Metadata } from "next";

// The pages below run in the browser, so their tab title lives here.
export const metadata: Metadata = { title: "Reset password" };

export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
