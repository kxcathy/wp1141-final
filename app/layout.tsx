import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Tab Organizer - 分享清單',
  description: '分享和管理你的分頁清單',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}

