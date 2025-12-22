'use client';

import { useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { 
  Users, Download, Globe, List, 
  RotateCcw, Eye, HardDrive
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, Legend
} from 'recharts';

interface OverviewStats {
  totalInstalls: number;
  weeklyActiveUsers: number;
  totalPageViews: number;
  totalLists: number;
  totalPublishedLists: number;
  estimatedMemorySavedGB: number;
  estimatedMemorySavedMB: number;
  totalTabs: number;
}

interface TrendPoint {
  date: string;
  installs: number;
  lists: number | null;
  webVisitors: number;
  webPageViews: number;
}

interface GeoData {
  totalUsers: number;
  taiwanCount: number;
  taiwanPercentage: number;
  isTaiwanMajority: boolean;
  countryDistribution: { country: string; count: number }[];
  cityDistribution: { city: string; country: string; count: number }[];
}

interface DomainData {
  topDomains: { domain: string; count: number }[];
  totalDomains: number;
}

export default function MonitorPage() {
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [geo, setGeo] = useState<GeoData | null>(null);
  const [domains, setDomains] = useState<DomainData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [trendDays, setTrendDays] = useState<number>(7);

  // 移除 pageview tracking - 只在查看特定清單時追蹤

  useEffect(() => {
    const loadData = async () => {
      try {
        console.log('[Monitor] 開始載入統計資料...');
        setLoading(true);
        setError(null);

        // 加入 cache-busting 參數，確保取得最新資料
        const timestamp = Date.now();
        
        // 禁用所有緩存的 fetch 選項
        const fetchOptions: RequestInit = {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
          },
        };
        
        // 使用 Promise.allSettled 來處理部分失敗的情況
        const [overviewRes, trendsRes, geoRes, domainsRes] = await Promise.allSettled([
          fetch(`/api/stats/overview?t=${timestamp}`, fetchOptions).catch(err => {
            console.error('[Monitor] Overview fetch failed:', err);
            return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
          }),
          fetch(`/api/stats/trends?days=${trendDays}&t=${timestamp}`, fetchOptions).catch(err => {
            console.error('[Monitor] Trends fetch failed:', err);
            return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
          }),
          fetch(`/api/stats/geo?t=${timestamp}`, fetchOptions).catch(err => {
            console.error('[Monitor] Geo fetch failed:', err);
            return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
          }),
          fetch(`/api/stats/domains?t=${timestamp}`, fetchOptions).catch(err => {
            console.error('[Monitor] Domains fetch failed:', err);
            return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
          }),
        ]);

        // 處理結果
        const overviewResult = overviewRes.status === 'fulfilled' ? overviewRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };
        const trendsResult = trendsRes.status === 'fulfilled' ? trendsRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };
        const geoResult = geoRes.status === 'fulfilled' ? geoRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };
        const domainsResult = domainsRes.status === 'fulfilled' ? domainsRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };

        const [overviewJson, trendsJson, geoJson, domainsJson] = await Promise.all([
          overviewResult.json(),
          trendsResult.json(),
          geoResult.json(),
          domainsResult.json(),
        ]);

        console.log('[Monitor] overview:', overviewJson);
        console.log('[Monitor] trends:', trendsJson);
        console.log('[Monitor] geo:', geoJson);
        console.log('[Monitor] domains:', domainsJson);

        // 允許部分 API 失敗，只顯示錯誤訊息但不阻止其他資料顯示
        const errors: string[] = [];
        if (!overviewJson.success) errors.push(`Overview: ${overviewJson.error || '失敗'}`);
        if (!trendsJson.success) errors.push(`Trends: ${trendsJson.error || '失敗'}`);
        if (!geoJson.success) errors.push(`Geo: ${geoJson.error || '失敗'}`);
        if (!domainsJson.success) errors.push(`Domains: ${domainsJson.error || '失敗'}`);
        
        if (errors.length > 0) {
          console.warn('[Monitor] 部分 API 失敗:', errors);
          // 不拋出錯誤，只記錄警告，讓部分資料可以顯示
        }

        // 只有成功的 API 才更新資料
        if (overviewJson.success) setOverview(overviewJson.data);
        if (trendsJson.success) setTrends(trendsJson.data || []);
        if (geoJson.success) setGeo(geoJson.data);
        if (domainsJson.success) setDomains(domainsJson.data);
        setLastUpdated(new Date());
        
        // 如果有錯誤，顯示警告但不阻止頁面顯示
        if (errors.length > 0) {
          setError(`部分資料載入失敗: ${errors.join(', ')}`);
        }
      } catch (err: any) {
        console.error('[Monitor] 載入統計資料錯誤:', err);
        setError(err.message || '載入統計資料失敗');
      } finally {
        setLoading(false);
      }
    };

    loadData();
    
    // 每 10 秒自動刷新資料（更頻繁的更新）
    const interval = setInterval(loadData, 10000);
    
    return () => clearInterval(interval);
  }, [trendDays]);

  // 格式化日期為 MM/DD（使用台灣時間）
  const formatDate = (dateStr: string) => {
    const [year, month, day] = dateStr.split('-');
    const date = new Date(`${year}-${month}-${day}T00:00:00+08:00`);
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Taipei',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  };

  // 準備圖表數據
  const chartData = trends.map((t) => ({
    date: formatDate(t.date),
    fullDate: t.date,
    Installs: t.installs,
    'Web Visitors': t.webVisitors,
  }));

  // 手動刷新函數
  const handleRefresh = async () => {
                        setLoading(true);
                        try {
                          const timestamp = Date.now();
                          
                          const fetchOptions: RequestInit = {
                            cache: 'no-store',
                            headers: {
                              'Cache-Control': 'no-cache, no-store, must-revalidate',
                              'Pragma': 'no-cache',
                            },
                          };
                          
                          const [overviewRes, trendsRes, geoRes, domainsRes] = await Promise.allSettled([
                            fetch(`/api/stats/overview?t=${timestamp}`, fetchOptions).catch(err => {
                              console.error('[Monitor] Overview fetch failed:', err);
                              return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
                            }),
        fetch(`/api/stats/trends?days=${trendDays}&t=${timestamp}`, fetchOptions).catch(err => {
                              console.error('[Monitor] Trends fetch failed:', err);
                              return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
                            }),
                            fetch(`/api/stats/geo?t=${timestamp}`, fetchOptions).catch(err => {
                              console.error('[Monitor] Geo fetch failed:', err);
                              return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
                            }),
                            fetch(`/api/stats/domains?t=${timestamp}`, fetchOptions).catch(err => {
                              console.error('[Monitor] Domains fetch failed:', err);
                              return { ok: false, status: 0, json: async () => ({ success: false, error: 'Network error' }) };
                            }),
                          ]);

                          const overviewResult = overviewRes.status === 'fulfilled' ? overviewRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };
                          const trendsResult = trendsRes.status === 'fulfilled' ? trendsRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };
                          const geoResult = geoRes.status === 'fulfilled' ? geoRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };
                          const domainsResult = domainsRes.status === 'fulfilled' ? domainsRes.value : { ok: false, json: async () => ({ success: false, error: 'Request failed' }) };

                          const [overviewJson, trendsJson, geoJson, domainsJson] = await Promise.all([
                            overviewResult.json(),
                            trendsResult.json(),
                            geoResult.json(),
                            domainsResult.json(),
                          ]);

                          if (overviewJson.success) setOverview(overviewJson.data);
                          if (trendsJson.success) setTrends(trendsJson.data || []);
                          if (geoJson.success) setGeo(geoJson.data);
                          if (domainsJson.success) setDomains(domainsJson.data);
                          setLastUpdated(new Date());
                        } catch (err: any) {
                          console.error('[Monitor] 手動刷新錯誤:', err);
                        } finally {
                          setLoading(false);
                        }
  };

  // === TEMP: simplified layout for debugging Navbar overlap ===
  // === TEMP: simplified layout for debugging Navbar overlap + Button & Card spacing ===
// return (
//   <div className="min-h-screen flex flex-col bg-[#f8fafc]">
//     <Navbar />

//     <main
//       className="flex-grow w-full"
//       style={{ paddingTop: 'calc(4rem + 16px)', paddingBottom: '3rem' }}
//     >
//       <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        
//         {/* --- Header Section --- */}
//         <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
//           <div className="space-y-1">
//             <div className="flex items-center gap-3">
//               <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
//                 Dashboard
//               </h1>
//               <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
//                 <span className="relative flex h-2 w-2">
//                   <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
//                   <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
//                 </span>
//                 Live
//               </span>
//             </div>
//             <p className="text-sm text-slate-500">
//               Real-time usage statistics from extension &amp; web
//             </p>
//           </div>

//           <div className="flex flex-wrap items-center gap-3">
//             {lastUpdated && (
//               <span className="hidden sm:inline-block text-xs font-medium text-slate-400 tabular-nums bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
//                 Updated{' '}
//                 {lastUpdated.toLocaleString('en-US', {
//                   timeZone: 'Asia/Taipei',
//                   hour: '2-digit',
//                   minute: '2-digit',
//                   second: '2-digit',
//                 })}
//               </span>
//             )}
            
//             {/* === 測試按鈕範例：改進版 Refresh Data === */}
//             <button
//               onClick={handleRefresh}
//               disabled={loading}
//               className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 active:scale-95 transition-all shadow-sm disabled:opacity-70 disabled:cursor-not-allowed"
//             >
//               <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
//               {loading ? 'Refreshing...' : 'Refresh Data'}
//             </button>
//           </div>
//         </header>

//         {/* === 測試區域：按鈕和卡片範例 === */}
//         {/* === 測試區域：按鈕和卡片範例（使用 inline styles） === */}
//         <div className="space-y-8">
          
//           {/* 按鈕測試區 */}
//           <section className="bg-slate-50 p-6 rounded-lg border border-slate-200">
//             <h2 className="text-lg font-bold text-slate-900 mb-4">按鈕測試（Inline Styles）</h2>
//             <div className="flex flex-wrap gap-4">
              
//               {/* 原始按鈕（對照組）- 使用 Tailwind */}
//               <button className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-all shadow-sm">
//                 <RotateCcw className="w-4 h-4" />
//                 原始按鈕 (Tailwind px-4 py-2)
//               </button>
              
//               {/* 改進按鈕（測試組）- 使用 inline style */}
//               <button 
//                 className="inline-flex items-center gap-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-all shadow-sm"
//                 style={{ paddingLeft: '1.5rem', paddingRight: '1.5rem', paddingTop: '0.625rem', paddingBottom: '0.625rem' }}
//               >
//                 <RotateCcw className="w-4 h-4" />
//                 改進按鈕 (Inline px-6 py-2.5)
//               </button>
              
//               {/* Trends 切換按鈕範例 - 使用 inline style */}
//               <div className="flex bg-slate-100 p-1 rounded-lg">
//                 <button 
//                   className="text-sm font-medium rounded-md transition-all bg-white text-slate-900 shadow-sm ring-1 ring-black/5"
//                   style={{ paddingLeft: '1.25rem', paddingRight: '1.25rem', paddingTop: '0.625rem', paddingBottom: '0.625rem' }}
//                 >
//                   7d (Inline px-5 py-2.5)
//                 </button>
//                 <button 
//                   className="text-sm font-medium rounded-md transition-all text-slate-500 hover:text-slate-700"
//                   style={{ paddingLeft: '1.25rem', paddingRight: '1.25rem', paddingTop: '0.625rem', paddingBottom: '0.625rem' }}
//                 >
//                   14d
//                 </button>
//                 <button 
//                   className="text-sm font-medium rounded-md transition-all text-slate-500 hover:text-slate-700"
//                   style={{ paddingLeft: '1.25rem', paddingRight: '1.25rem', paddingTop: '0.625rem', paddingBottom: '0.625rem' }}
//                 >
//                   30d
//                 </button>
//               </div>
//             </div>
//           </section>

//           {/* 卡片測試區 */}
//           <section className="bg-slate-50 p-6 rounded-lg border border-slate-200">
//             <h2 className="text-lg font-bold text-slate-900 mb-4">卡片測試（Inline Styles）</h2>
//             <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              
//               {/* 原始卡片（對照組）- 使用 Tailwind */}
//               <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow h-full min-h-[110px] flex flex-col justify-between">
//                 <div className="flex items-start justify-between gap-3 mb-3">
//                   <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider leading-tight flex-shrink-0">
//                     TOTAL INSTALLS
//                   </h4>
//                   <div className="p-1.5 bg-slate-50 rounded border border-slate-100 flex-shrink-0">
//                     <Download className="w-5 h-5 text-indigo-600" />
//                   </div>
//                 </div>
//                 <div className="mt-auto">
//                   <div className="flex items-baseline gap-2 flex-wrap">
//                     <span className="text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
//                       1,247
//                     </span>
//                     <span className="text-sm font-medium text-slate-500 whitespace-nowrap">
//                       Unique IDs
//                     </span>
//                   </div>
//                 </div>
//               </div>

//               {/* 改進卡片（測試組）- 使用 inline style */}
//               <div 
//                 className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow h-full flex flex-col justify-between"
//                 style={{ 
//                   paddingLeft: '1.5rem', 
//                   paddingRight: '1.5rem', 
//                   paddingTop: '1.25rem', 
//                   paddingBottom: '1.25rem',
//                   minHeight: '120px'
//                 }}
//               >
//                 <div className="flex items-start justify-between gap-3" style={{ marginBottom: '1rem' }}>
//                   <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider leading-tight flex-shrink-0">
//                     TOTAL INSTALLS
//                   </h4>
//                   <div className="p-1.5 bg-slate-50 rounded border border-slate-100 flex-shrink-0">
//                     <Download className="w-5 h-5 text-indigo-600" />
//                   </div>
//                 </div>
//                 <div className="mt-auto">
//                   <div className="flex items-baseline gap-2 flex-wrap">
//                     <span 
//                       className="font-bold text-slate-900 tracking-tight tabular-nums"
//                       style={{ fontSize: '1.875rem' }}
//                     >
//                       1,247
//                     </span>
//                     <span className="text-sm font-medium text-slate-500 whitespace-nowrap">
//                       Unique IDs
//                     </span>
//                   </div>
//                 </div>
//               </div>

//               {/* 使用 StatCard 組件的範例 */}
//               <StatCard 
//                 label="Weekly Active" 
//                 value={10} 
//                 sub="Last 7 days"
//                 icon={<Users className="w-5 h-5 text-emerald-600" />}
//               />
              
//             </div>
//           </section>

//         </div>
//       </div>
//     </main>
//   </div>
// );

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc]">
      <Navbar />
      
      {/* 使用與極簡版相同的 padding 策略：Navbar 高度 (4rem) + 額外間距 (16px) */}
      <main
        className="flex-grow w-full"
        style={{ paddingTop: 'calc(4rem + 16px)', paddingBottom: '1rem' }}
      >
        <div className="mx-auto" style={{ paddingLeft: '2rem', paddingRight: '2rem' }}>
          
          {/* --- Header Section - Fixed --- */}
          <header 
            className="fixed z-40 flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 bg-[#f8fafc] flex-shrink-0" 
            style={{ 
              top: '4rem',
              left: '2rem',
              right: '2rem',
              gap: '1rem', 
              paddingTop: '1rem', 
              paddingBottom: '1rem'
            }}
          >
            <div className="flex items-center" style={{ gap: '1rem' }}>
              <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Dashboard</h1>
              <span 
                className="inline-flex items-center rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200"
                style={{ gap: '0.5rem', paddingLeft: '0.75rem', paddingRight: '0.75rem', paddingTop: '0.375rem', paddingBottom: '0.375rem' }}
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                Live
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
            {lastUpdated && (
              <span 
                className="hidden sm:inline-block text-xs font-medium text-slate-400 tabular-nums bg-slate-50 rounded-lg border border-slate-200"
                style={{ paddingLeft: '0.75rem', paddingRight: '0.75rem', paddingTop: '0.375rem', paddingBottom: '0.375rem' }}
              >
                Updated {lastUpdated.toLocaleString('en-US', { 
                  timeZone: 'Asia/Taipei',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            )}
              <button
                onClick={handleRefresh}
                disabled={loading}
                className="inline-flex items-center gap-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 active:scale-95 transition-all shadow-sm disabled:opacity-70 disabled:cursor-not-allowed"
                style={{ paddingLeft: '1.5rem', paddingRight: '1.5rem', paddingTop: '0.375rem', paddingBottom: '0.375rem' }}
              >
                <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                {loading ? 'Refreshing...' : 'Refresh Data'}
              </button>
            </div>
          </header>

          {/* Spacer for fixed header */}
          <div style={{ height: '4rem' }}></div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-center gap-3 flex-shrink-0" style={{ marginBottom: '1rem' }}>
               <div className="w-2 h-2 rounded-full bg-red-500 flex-shrink-0" />
               <p>{error}</p>
              </div>
          )}

          {/* --- First Screen Section: Overview Cards, Growth Trends Chart --- */}
          <div className="flex flex-col" style={{ height: 'calc(100vh - 4rem - 16px - 5rem)' }}>
            
            {/* --- Overview Cards (KPIs) --- */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 flex-shrink-0" style={{ marginBottom: '1rem' }}>
            {overview ? (
              <>
                <StatCard 
                  label="Total Installs" 
                  value={overview.totalInstalls} 
                  sub="Unique IDs"
                  icon={<Download className="w-5 h-5 text-indigo-600" />}
                />
                <StatCard 
                  label="Weekly Active" 
                  value={overview.weeklyActiveUsers} 
                  sub="Last 7 days"
                  icon={<Users className="w-5 h-5 text-emerald-600" />}
                />
                <StatCard 
                  label="Total Page Views" 
                  value={overview.totalPageViews} 
                  sub="All '/pages/[id]' views"
                  icon={<Globe className="w-5 h-5 text-indigo-600" />}
                />
                <StatCard 
                  label="Total Lists" 
                  value={overview.totalLists} 
                  sub="All created"
                  icon={<List className="w-5 h-5 text-emerald-600" />}
                />
                <StatCard 
                  label="Published Lists" 
                  value={overview.totalPublishedLists} 
                  sub="Shared publicly"
                  icon={<Eye className="w-5 h-5 text-indigo-600" />}
                />
                <StatCard 
                  label="Est. Memory Saved" 
                  value={`${overview.estimatedMemorySavedGB.toFixed(2)} GB`}
                  sub={`Assumes ~75 MB saved per tab`}
                  icon={<HardDrive className="w-5 h-5 text-emerald-600" />}
                />
              </>
            ) : (
              <>
                <StatCard 
                  label="Total Installs" 
                  value={loading ? "..." : "0"} 
                  sub="Unique IDs"
                  icon={<Download className="w-5 h-5 text-indigo-600" />}
                />
                <StatCard 
                  label="Weekly Active" 
                  value={loading ? "..." : "0"} 
                  sub="Last 7 days"
                  icon={<Users className="w-5 h-5 text-emerald-600" />}
                />
                <StatCard 
                  label="Total Page Views" 
                  value={loading ? "..." : "0"} 
                  sub="All '/pages/[id]' views"
                  icon={<Globe className="w-5 h-5 text-indigo-600" />}
                />
                <StatCard 
                  label="Total Lists" 
                  value={loading ? "..." : "0"} 
                  sub="All created"
                  icon={<List className="w-5 h-5 text-emerald-600" />}
                />
                <StatCard 
                  label="Published Lists" 
                  value={loading ? "..." : "0"} 
                  sub="Shared publicly"
                  icon={<Eye className="w-5 h-5 text-indigo-600" />}
                />
                <StatCard 
                  label="Est. Memory Saved" 
                  value={loading ? "..." : "0.00 GB"}
                  sub="Assumes ~75 MB saved per tab"
                  icon={<HardDrive className="w-5 h-5 text-emerald-600" />}
                />
              </>
            )}
          </section>

            {/* 1. Growth Trends Chart - 全寬，佔據剩餘空間 */}
            <section 
              className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col flex-1 min-h-0"
              style={{ padding: '1rem 1.75rem', marginBottom: '1rem' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-4 flex-shrink-0" style={{ marginBottom: '1rem' }}>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Growth Trends</h3>
                </div>
                
                {/* Legend */}
                <div className="flex items-center gap-4" style={{ flex: '1', justifyContent: 'center', minWidth: '300px' }}>
                  <div className="flex items-center gap-2">
                    <div style={{ width: '12px', height: '3px', backgroundColor: '#6366f1', borderRadius: '2px' }}></div>
                    <span className="text-xs text-slate-600">Cumulative install count</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div style={{ width: '12px', height: '3px', backgroundColor: '#10b981', borderRadius: '2px' }}></div>
                    <span className="text-xs text-slate-600">Daily web visitors (unique devices)</span>
                  </div>
                </div>
                
                <div className="flex bg-slate-100 p-1 rounded-lg">
                  {[7, 14, 30].map((days) => (
                    <button
                      key={days}
                      onClick={() => setTrendDays(days)}
                      className={`text-sm font-medium rounded-md transition-all ${
                        trendDays === days
                          ? 'bg-white text-slate-900 shadow-sm ring-1 ring-black/5'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                      style={{ paddingLeft: '1rem', paddingRight: '1rem', paddingTop: '0.5rem', paddingBottom: '0.5rem' }}
                    >
                      {days}d
                    </button>
                  ))}
                </div>
              </div>

              <div className="w-full flex-1 min-h-0" style={{ minHeight: '300px' }}>
                {trends.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient id="colorInstalls" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.1}/>
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="colorVisitors" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.1}/>
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="date" tick={{fontSize: 11, fill: '#64748b'}} tickLine={false} axisLine={false} dy={10} minTickGap={30} />
                      <YAxis tick={{fontSize: 11, fill: '#64748b'}} tickLine={false} axisLine={false} />
                      <Tooltip 
                        contentStyle={{backgroundColor: '#fff', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}} 
                        itemStyle={{fontSize: '12px', fontWeight: 500}}
                      />
                      <Area type="monotone" dataKey="Installs" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#colorInstalls)" activeDot={{r: 4, strokeWidth: 0}} />
                      <Area type="monotone" dataKey="Web Visitors" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorVisitors)" activeDot={{r: 4, strokeWidth: 0}} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-slate-400 text-sm bg-slate-50/50 rounded-lg border border-dashed border-slate-200">
                    {loading ? 'Loading trend data...' : 'No trend data available'}
                  </div>
                )}
              </div>
            </section>
            
          </div>

          {/* --- Second Screen Section: Top Countries and Top Domains --- */}
          <div className="flex flex-col" style={{ height: 'calc(100vh - 4rem - 16px - 5rem)', marginTop: '3rem' }}>
            
            {/* 2. Top Countries and Top Domains - 各佔一半 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1 min-h-0">
              
              {/* Geo Card */}
              <section 
                className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col"
                style={{ padding: '1.75rem', height: '100%' }}
              >
                <div className="flex items-center justify-between gap-2" style={{ marginBottom: '1.5rem' }}>
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg">
                      <Globe className="w-5 h-5 text-indigo-600" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">Top Cities</h3>
                  </div>
                  <p className="text-xs text-slate-500">User distribution by last active location</p>
                </div>
                
                <div className="flex-1 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
                  {geo?.cityDistribution?.map((c, idx) => {
                    const items = geo.cityDistribution;
                    const max = items[0]?.count || 1;
                    const percentage = (c.count / max) * 100;
                    const displayCountry = c.country === 'TW' ? 'Taiwan' : c.country;
                    // Decode URL-encoded city names (e.g., %20 -> space)
                    const decodedCity = c.city ? decodeURIComponent(c.city.replace(/\+/g, ' ')) : c.city;
                    const label = `${displayCountry}/${decodedCity}`;
                    return (
                      <div key={`${c.country}-${c.city}`} className="group" style={{ marginBottom: '1rem' }}>
                        <div className="flex justify-between items-center text-sm" style={{ marginBottom: '0.375rem' }}>
                          <div className="flex items-center" style={{ gap: '0.875rem' }}>
                            <span className="flex items-center justify-center w-6 h-6 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-600 group-hover:bg-indigo-100 group-hover:text-indigo-700 transition-colors">
                              {idx + 1}
                            </span>
                            <span
                              className="font-medium text-slate-700 group-hover:text-slate-900 transition-colors"
                              title={label}
                            >
                              {label}
                            </span>
                          </div>
                          <span className="font-bold text-slate-900 tabular-nums">{c.count}</span>
                        </div>
                        <div className="relative h-2.5 w-full bg-slate-100 rounded-full overflow-hidden shadow-inner">
                          <div
                            className="absolute inset-y-0 left-0 bg-gradient-to-r from-indigo-500 to-indigo-400 rounded-full transition-all duration-500 ease-out shadow-sm"
                            style={{
                              width: `${percentage}%`,
                              minWidth: percentage > 0 ? '4px' : '0',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {(!geo?.cityDistribution || geo.cityDistribution.length === 0) && (
                    <div className="flex flex-col items-center justify-center h-full text-slate-400 text-sm">
                      <Globe className="w-12 h-12 mb-2 opacity-20" />
                      <p>{loading ? 'Loading...' : 'No data yet'}</p>
                    </div>
                  )}
                </div>
              </section>

              {/* Domains Card */}
              <section 
                className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col"
                style={{ padding: '1.75rem', height: '100%' }}
              >
                <div className="flex items-center justify-between gap-2" style={{ marginBottom: '1.5rem' }}>
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg">
                      <List className="w-5 h-5 text-emerald-600" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">Top Domains</h3>
                  </div>
                  <p className="text-xs text-slate-500">Most saved sites</p>
                </div>
                
                <div className="flex-1 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
                  {domains && domains.topDomains.length > 0 ? (
                    domains.topDomains.slice(0, 10).map((d, idx) => {
                      const max = domains.topDomains[0]?.count || 1;
                      const percent = (d.count / max) * 100;
                      return (
                        <div key={d.domain} className="group" style={{ marginBottom: '0.875rem' }}>
                          <div className="flex justify-between items-center text-sm" style={{ marginBottom: '0.375rem' }}>
                            <div className="flex items-center min-w-0 flex-1" style={{ gap: '0.875rem' }}>
                              <span className="flex-shrink-0 flex items-center justify-center w-6 h-6 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-600 group-hover:bg-emerald-100 group-hover:text-emerald-700 transition-colors">
                                {idx + 1}
                              </span>
                              <span className="font-medium text-slate-700 group-hover:text-slate-900 transition-colors truncate font-mono text-xs" title={d.domain}>
                                {d.domain}
                              </span>
                            </div>
                            <span className="flex-shrink-0 font-bold text-slate-900 ml-3 tabular-nums">{d.count}</span>
                          </div>
                          <div className="relative h-2.5 w-full bg-slate-100 rounded-full overflow-hidden shadow-inner">
                            <div 
                              className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-500 to-emerald-400 rounded-full transition-all duration-500 ease-out shadow-sm" 
                              style={{ 
                                width: `${percent}%`, 
                                minWidth: percent > 0 ? '4px' : '0' 
                              }}
                            />
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-slate-400 text-sm">
                      <List className="w-12 h-12 mb-2 opacity-20" />
                      <p>{loading ? 'Loading...' : 'No domain data yet'}</p>
                    </div>
                  )}
                </div>
              </section>

            </div>
          </div>

        </div>
      </main>
    </div>
  );
}

// Helper Component: Robust StatCard
function StatCard({ label, value, sub, icon }: any) {
  return (
    <div 
      className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow h-full flex flex-col justify-between"
      style={{ 
        paddingLeft: '1.5rem', 
        paddingRight: '1.5rem', 
        paddingTop: '1.25rem', 
        paddingBottom: '1.25rem',
        minHeight: '120px'
      }}
    >
      <div className="flex items-start justify-between gap-3" style={{ marginBottom: '1rem' }}>
        <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider leading-tight flex-shrink-0">
          {label}
        </h4>
        <div className="p-1.5 rounded text-slate-500 flex-shrink-0">
          {icon}
        </div>
      </div>
      <div className="mt-auto">
        <div className="flex items-baseline justify-between gap-2 flex-wrap">
          <span 
            className="font-bold text-slate-900 tracking-tight tabular-nums"
            style={{ fontSize: '1.875rem' }}
          >
            {typeof value === 'number' ? value.toLocaleString() : value}
          </span>
          {sub && (
            <span className="text-sm font-medium text-slate-500 whitespace-nowrap">
              {sub}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
