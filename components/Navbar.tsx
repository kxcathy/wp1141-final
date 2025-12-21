'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Navbar() {
  const pathname = usePathname();

  return (
    <nav className="fixed top-0 left-0 right-0 bg-white border-b border-slate-200 shadow-sm z-50" style={{ height: '4rem' }}>
      <div className="h-full w-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        {/* 左側：Logo 和服務名稱 */}
        <div className="flex items-center gap-3" style={{ marginLeft: '2rem' }}>
          <div className="flex items-center gap-3">
            <svg
              width="40"
              height="40"
              viewBox="0 -960 960 960"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="flex-shrink-0"
            >
              <defs>
                <linearGradient id="logoGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#2563eb" />
                  <stop offset="100%" stopColor="#9333ea" />
                </linearGradient>
              </defs>
              <path
                d="M160-240v-480 480Zm0 80q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h240l80 80h320q33 0 56.5 23.5T880-640v132q-19-8-39.5-10.5t-40.5.5v-122H447l-80-80H160v480h324l-4 4v76H160Zm400 80v-123l221-220q9-9 20-13t22-4q12 0 23 4.5t20 13.5l37 37q8 9 12.5 20t4.5 22q0 11-4 22.5T903-300L683-80H560Zm300-263-37-37 37 37ZM620-140h38l121-122-18-19-19-18-122 121v38Zm141-141-19-18 37 37-18-19Z"
                fill="url(#logoGradient)"
              />
            </svg>
            <div className="text-2xl font-bold tracking-tight bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              Tab Organizer
            </div>
          </div>
        </div>

        {/* 右側：導航按鈕 */}
        <div className="flex items-center gap-6" style={{ marginRight: '2rem' }}>
          <Link
            href="/"
            className={`text-xl transition-all duration-200 px-3 py-2 rounded-md ${
              pathname === '/'
                ? '!text-[#1d4ed8] font-bold'
                : 'text-slate-600 font-medium'
            }`}
          >
            首頁
          </Link>
          <Link
            href="/monitor"
            className={`text-xl transition-all duration-200 px-3 py-2 rounded-md ${
              pathname === '/monitor'
                ? '!text-[#1d4ed8] font-bold'
                : 'text-slate-600 font-medium'
            }`}
          >
            系統監控
          </Link>
          <Link
            href="/pages"
            className={`text-xl transition-all duration-200 px-3 py-2 rounded-md ${
              pathname === '/pages' || pathname?.startsWith('/pages/')
                ? '!text-[#1d4ed8] font-bold'
                : 'text-slate-600 font-medium'
            }`}
          >
            清單搜尋
          </Link>
        </div>
      </div>
    </nav>
  );
}
