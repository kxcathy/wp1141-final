'use client';

import { useEffect } from 'react';
import Navbar from '@/components/Navbar';
import Hero from '@/components/Hero';
import Features from '@/components/Features';
import Footer from '@/components/Footer';

export default function LandingPage() {
  // 頁面瀏覽追蹤
  useEffect(() => {
    const trackPageview = async () => {
      try {
        // 檢查是否已經追蹤過（使用 sessionStorage 避免重複追蹤）
        const tracked = sessionStorage.getItem('pageview_tracked');
        if (tracked) {
          console.log('[Landing Page] 頁面瀏覽已追蹤，跳過');
          return;
        }

        console.log('[Landing Page] 開始追蹤頁面瀏覽...');
        const response = await fetch('/api/track/pageview', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
        });

        const data = await response.json();
        if (data.success) {
          console.log('[Landing Page] 頁面瀏覽追蹤成功:', data.data);
          sessionStorage.setItem('pageview_tracked', 'true');
        } else {
          console.error('[Landing Page] 頁面瀏覽追蹤失敗:', data.error);
        }
      } catch (error) {
        // 靜默失敗，不影響用戶體驗
        console.error('[Landing Page] 頁面瀏覽追蹤錯誤:', error);
      }
    };

    trackPageview();
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-grow">
        <Hero />
        <Features />
      </main>
      <Footer />
    </div>
  );
}
