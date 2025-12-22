import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f8fafc]">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-slate-900 mb-4">404</h1>
        <p className="text-lg text-slate-500 mb-8">Page Not Found</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium rounded-lg hover:bg-indigo-700 active:scale-95 transition-all shadow-sm"
          style={{ 
            paddingLeft: '1.5rem', 
            paddingRight: '1.5rem', 
            paddingTop: '0.375rem', 
            paddingBottom: '0.375rem',
            backgroundColor: '#4f46e5',
            color: '#ffffff'
          }}
        >
          Return to Home
        </Link>
      </div>
    </div>
  );
}

