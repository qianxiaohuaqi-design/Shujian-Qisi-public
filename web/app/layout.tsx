import type { Metadata } from "next";
import { Geist, Lora } from "next/font/google";
import "./globals.css";
import ThemeScript from "@/components/ThemeScript";
import ToastViewport from "@/components/common/ToastViewport";
import { TeachingNavigationProvider } from "@/features/teaching/navigation-context";
import { I18nClientBridge } from "@/i18n/I18nClientBridge";
import {
  COMPETITION_MODE,
  COMPETITION_PRODUCT_NAME,
} from "@/lib/competition-mode";

// Geist matches the public site (deeptutor.info) and stays crisp at the
// small UI sizes the composer/toolbars use, unlike the rounder Jakarta.
const fontSans = Geist({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

const fontSerif = Lora({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-serif",
});

export const metadata: Metadata = {
  title: COMPETITION_MODE
    ? {
        default: COMPETITION_PRODUCT_NAME,
        template: `%s | ${COMPETITION_PRODUCT_NAME}`,
      }
    : "DeepTutor",
  description: COMPETITION_MODE
    ? "面向空间解析几何出题、过程诊断、启发式辅导、动态课件与学情分析的教学辅助智能体"
    : "Agent-native intelligent learning companion",
  icons: {
    icon: [
      COMPETITION_MODE
        ? { url: "/shujian-mark.svg", type: "image/svg+xml" }
        : { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: COMPETITION_MODE ? undefined : "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang={COMPETITION_MODE ? "zh-CN" : "en"}
      data-product={COMPETITION_MODE ? "shujian" : undefined}
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${fontSans.variable} ${fontSerif.variable}`}
    >
      <head>
        <ThemeScript />
      </head>
      <body
        className="font-sans bg-[var(--background)] text-[var(--foreground)]"
        suppressHydrationWarning
      >
        <I18nClientBridge>
          <TeachingNavigationProvider>
            {children}
          </TeachingNavigationProvider>
          <ToastViewport />
        </I18nClientBridge>
      </body>
    </html>
  );
}
