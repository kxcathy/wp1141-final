'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Navbar() {
  const pathname = usePathname();

  return (
    <nav className="fixed top-0 left-0 right-0 h-16 bg-white border-b border-slate-200 shadow-sm z-50">
      {/* 恢復左右留白，讓 Navbar 視覺上更平衡 */}
      <div className="h-full w-full flex items-center justify-between" style={{ paddingLeft: '2rem', paddingRight: '2rem' }}>
        {/* 左側：Logo 和服務名稱 */}
        <div className="flex items-center gap-3">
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
                d="M576-96v-113l210-209q7.26-7.41 16.13-10.71Q811-432 819.76-432q9.55 0 18.31 3.5Q846.83-425 854-418l44 45q6.59 7.26 10.29 16.13Q912-348 912-339.24t-3.29 17.92q-3.3 9.15-10.71 16.32L689-96H576Zm243-197 45-46-45-45-45 46 45 45ZM168-192q-29 0-50.5-21.16T96-264.04v-432.24Q96-726 117.15-747T168-768h216l96 96h312q29.7 0 50.85 21.15Q864-629.7 864-600v105q-17-7-35.5-9t-36.5 3q-16 4-30.5 12T735-469L504-239v47H168Z"
                fill="url(#logoGradient)"
              />
            </svg>
            <div className="text-2xl font-bold tracking-tight bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              <span className="inline sm:hidden">Tab Org</span>
              <span className="hidden sm:inline">Tab Organizer</span>
            </div>
          </div>
        </div>

        {/* 右側：導航按鈕 */}
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className={`text-md transition-all duration-200 px-3 py-2 rounded-md ${
              pathname === '/'
                ? '!text-[#1d4ed8] font-bold'
                : 'text-slate-600 font-medium'
            }`}
          >
            Home
          </Link>
          <Link
            href="/dashboard"
            className={`text-md transition-all duration-200 px-3 py-2 rounded-md ${
              pathname === '/dashboard'
                ? '!text-[#1d4ed8] font-bold'
                : 'text-slate-600 font-medium'
            }`}
          >
            <span className="inline sm:hidden">Dash</span>
            <span className="hidden sm:inline">Dashboard</span>
          </Link>
          <Link
            href="/pages"
            className={`text-md transition-all duration-200 px-3 py-2 rounded-md ${
              pathname === '/pages'
                ? '!text-[#1d4ed8] font-bold'
                : 'text-slate-600 font-medium'
            }`}
          >
            <span className="inline sm:hidden">Search</span>
            <span className="hidden sm:inline">List Search</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}
