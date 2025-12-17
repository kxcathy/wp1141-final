'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Navbar() {
  const pathname = usePathname();
  const isDashboard = pathname === '/monitor';

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-sm border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <Link href="/" className="flex items-center space-x-2">
            <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-sm">TO</span>
            </div>
            <span className="text-xl font-semibold text-gray-900">Tab Organizer</span>
          </Link>

          {/* Navigation Links */}
          <div className="flex items-center space-x-6">
            {!isDashboard && (
              <Link
                href="/monitor"
                className="text-gray-600 hover:text-gray-900 transition-colors font-medium"
              >
                Dashboard
              </Link>
            )}
            {isDashboard && (
              <Link
                href="/"
                className="text-gray-600 hover:text-gray-900 transition-colors font-medium"
              >
                Home
              </Link>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
