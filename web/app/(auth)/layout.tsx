import type { Metadata } from "next";

import { COMPETITION_PRODUCT_NAME } from "@/lib/competition-mode";
import AuthShowcase, { AuthBackdrop } from "./AuthShowcase";
import styles from "./auth.module.css";

// This layout is a server component, which is the only place a route segment
// may declare `metadata` — the login/register pages themselves are client
// components and cannot. Without it these routes fall back to the root
// layout's title ("DeepTutor"), which is the upstream codename rather than the
// branded product name this deployment ships as.
export const metadata: Metadata = {
  title: {
    default: "登录",
    template: `%s | ${COMPETITION_PRODUCT_NAME}`,
  },
};

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className={styles.layout}>
      <AuthBackdrop />
      <div className={styles.shell}>
        <AuthShowcase />
        <main className={styles.access}>{children}</main>
      </div>
    </div>
  );
}
