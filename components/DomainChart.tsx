'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface DomainItem {
  domain: string;
  count: number;
}

interface DomainChartProps {
  data: DomainItem[];
}

export function DomainChart({ data }: DomainChartProps) {
  if (!data || data.length === 0) {
    return <p className="text-xs text-slate-500">No domain data yet.</p>;
  }

  const chartData = data.map((d) => ({ ...d }));

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 10, right: 20, left: 80, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E5E7EB" />
          <XAxis type="number" tick={{ fontSize: 10 }} axisLine={{ stroke: '#E5E7EB' }} />
          <YAxis
            type="category"
            dataKey="domain"
            tick={{ fontSize: 10 }}
            axisLine={{ stroke: '#E5E7EB' }}
          />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Bar dataKey="count" name="Saves" fill="#3B82F6" radius={4} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

