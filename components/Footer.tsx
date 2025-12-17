'use client';

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-gray-900 text-gray-400 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="text-center">
          <p className="text-sm">
            © {currentYear} Tab Organizer. All rights reserved.
          </p>
          <p className="text-xs mt-2 text-gray-500">
            Made with ❤️ for power users who value productivity
          </p>
        </div>
      </div>
    </footer>
  );
}
