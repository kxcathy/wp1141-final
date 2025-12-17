'use client';

interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
}

export function StatCard({ label, value, helper }: StatCardProps) {
  return (
    <div className="bg-white/80 backdrop-blur rounded-2xl px-6 py-5 shadow-sm border border-slate-200 flex flex-col justify-between min-h-[110px]">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase mb-1.5">
        {label}
      </p>
      <p className="text-3xl font-semibold text-slate-900 mb-1 break-all leading-tight">
        {value}
      </p>
      {helper && <p className="text-[11px] text-slate-400 mt-1">{helper}</p>}
    </div>
  );
}
