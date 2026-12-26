import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "DIY 線上轉蛋機", template: "%s｜DIY 線上轉蛋機" },
  description: "設定自己的轉蛋機，用 QR code 邀請朋友或同事來抽。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant-TW" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
