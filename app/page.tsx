'use client';

import Navbar from '@/components/Navbar';
import Hero from '@/components/Hero';
import Features from '@/components/Features';
import Footer from '@/components/Footer';

export default function LandingPage() {
  // 移除 pageview tracking - 只在查看特定清單時追蹤

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-grow pt-24">
        <Hero />
        <Features />
      </main>
      <Footer />
    </div>
  );
}
