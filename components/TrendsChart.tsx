'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface TrendPoint {
  date: string;
  cumulativeUsers: number;
  cumulativeLists: number;
  websiteVisitors: number;
  websitePageViews: number;
}

interface TrendsChartProps {
  data: TrendPoint[];
}

export function TrendsChart({ data }: TrendsChartProps) {
  if (!data || data.length === 0) {
    return <p className="text-xs text-slate-500">No trend data yet.</p>;
  }

  // 只顯示最近 30 天，並精簡 X 軸標籤
  const chartData = data.map((d) => ({
    ...d,
    label: d.date.slice(5), // 只顯示 MM-DD
  }));

  return (
    <div className="w-full h-72 md:h-80">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
          <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#E5E7EB' }} />
          <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#E5E7EB' }} />
          <Tooltip
            contentStyle={{ fontSize: 12 }}
            labelFormatter={(label) => `Date: ${label}`}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Area
            type="monotone"
            dataKey="cumulativeUsers"
            name="Total Users"
            stroke="#3B82F6"
            fill="#BFDBFE"
            strokeWidth={2}
            dot={false}
          />
          <Area
            type="monotone"
            dataKey="cumulativeLists"
            name="Total Lists"
            stroke="#F97316"
            fill="#FED7AA"
            strokeWidth={2}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

