'use client';

import Navbar from '@/components/Navbar';
import Hero from '@/components/Hero';
import Features from '@/components/Features';
import Instructions from '@/components/Instructions';

export default function LandingPage() {
  // 移除 pageview tracking - 只在查看特定清單時追蹤

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-grow">
        <Hero />
        <Instructions />
      </main>
    </div>
  );
}
