'use client';

import Link from 'next/link';
import { Download, BarChart3 } from 'lucide-react';

export default function Hero() {
  return (
    <section className="h-screen bg-white flex items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-4xl mx-auto">
        <div className="flex flex-col items-center text-center gap-8">
          {/* Tab Organizer */}
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold text-gray-900">
            Tab Organizer
          </h1>

          {/* Tame Your Tabs, Reclaim Your Memory. */}
          <p className="text-3xl bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            Tame Your Tabs, Reclaim Your Memory.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link
              href="https://chromewebstore.google.com/detail/tab-organizer/eoepdfbcbbpbolmllkakjephaknonnkj?utm_source=item-share-cb"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center bg-gradient-to-r from-blue-600 to-purple-600 font-semibold rounded-lg shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 transition-all duration-200"
              style={{ 
                color: 'white',
                padding: '8px 16px'
              }}
            >
              <Download className="w-5 h-5" style={{ marginRight: '6px' }} />
              Download Extension
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
