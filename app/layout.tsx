import type { Metadata } from "next";
import { Noto_Sans_TC } from "next/font/google";
import "./globals.css";

// 建置時下載並由本站提供；中文字依使用範圍分段載入，因此不預先載入
const noto = Noto_Sans_TC({
  preload: false,
  display: "swap",
  variable: "--font-noto",
});

export const metadata: Metadata = {
  title: { default: "DIY 線上轉蛋機", template: "%s｜DIY 線上轉蛋機" },
  description: "設定自己的轉蛋機，用 QR code 邀請朋友或同事來抽。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant-TW" className={`${noto.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
