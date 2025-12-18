'use client';

import { useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { StatCard } from '@/components/StatCard';

interface OverviewStats {
  totalInstalls: number;
  weeklyActiveUsers: number;
  totalWebsiteVisitors: number;
  totalLists: number;
  totalPublishedLists: number;
  estimatedMemorySavedGB: number;
  estimatedMemorySavedMB: number;
  totalTabs: number;
}

interface TrendPoint {
  date: string;
  cumulativeUsers: number;
  cumulativeLists: number;
  websiteVisitors: number;
  websitePageViews: number;
}

interface GeoData {
  totalUsers: number;
  taiwanCount: number;
  taiwanPercentage: number;
  isTaiwanMajority: boolean;
  countryDistribution: { country: string; count: number }[];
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

  // 追蹤 monitor 頁面的 pageview（使用 useRef 防止 React Strict Mode 重複執行）
  useEffect(() => {
    let hasTracked = false;
    
    const trackPageview = async () => {
      // 防止重複執行（React Strict Mode）
      if (hasTracked) {
        console.log('[Monitor] 已追蹤，跳過重複執行');
        return;
      }

      const tracked = sessionStorage.getItem('monitor_pageview_tracked');
      if (tracked) return;
      
      hasTracked = true;
      try {
        const response = await fetch('/api/track/pageview', { method: 'POST' });
        const data = await response.json();
        if (data.success) {
          console.log('[Monitor] Pageview tracked:', data.data);
          sessionStorage.setItem('monitor_pageview_tracked', 'true');
        }
      } catch (error) {
        console.error('[Monitor] Pageview tracking error:', error);
        hasTracked = false; // 失敗時重置，允許重試
      }
    };
    trackPageview();
  }, []);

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
          fetch(`/api/stats/trends?t=${timestamp}`, fetchOptions).catch(err => {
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
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-slate-50 to-slate-100">
      <Navbar />
      <main className="flex-grow pt-20 pb-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-10">
          <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-2">
                Live Usage Dashboard
              </h1>
              <p className="text-slate-600">
                Real-time stats collected from Tab Organizer extension and website visitors.
              </p>
            </div>
            {loading && (
              <span className="inline-flex items-center text-xs font-medium text-blue-700 bg-blue-50 border border-blue-100 rounded-full px-3 py-1">
                讀取中...
              </span>
            )}
          </header>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <p className="font-semibold mb-1">載入統計資料失敗</p>
              <p>{error}</p>
              <p className="mt-2 text-xs text-red-700">
                請打開瀏覽器 Console 與伺服器終端機，查看 [Monitor] 的 debug log 以協助排查。
              </p>
            </div>
          )}

          {/* Section 1: Big Numbers */}
          {overview && (
            <section>
              <div className="bg-white/80 backdrop-blur rounded-2xl shadow-md border border-slate-200 px-6 py-5 md:px-8 md:py-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-slate-900">Overview</h2>
                  <div className="flex items-center gap-3">
                    {lastUpdated && (
                      <span className="text-xs text-slate-400">
                        Updated: {lastUpdated.toLocaleTimeString()}
                      </span>
                    )}
                    <button
                      onClick={async () => {
                        setLoading(true);
                        try {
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
                            fetch(`/api/stats/trends?t=${timestamp}`, fetchOptions).catch(err => {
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
                      }}
                      disabled={loading}
                      className="text-xs text-blue-600 hover:text-blue-800 underline disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {loading ? 'Refreshing...' : 'Refresh'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  <StatCard label="Total Installs" value={overview.totalInstalls} />
                  <StatCard label="Weekly Active Users" value={overview.weeklyActiveUsers} />
                  <StatCard label="Website Visitors" value={overview.totalWebsiteVisitors} />
                  <StatCard label="Total Lists" value={overview.totalLists} />
                  <StatCard label="Published Lists" value={overview.totalPublishedLists} />
                  <StatCard
                    label="Estimated Memory Saved"
                    value={`${overview.estimatedMemorySavedGB.toFixed(2)} GB`}
                    helper="*Estimated based on 75MB per tab"
                  />
                </div>
              </div>
            </section>
          )}

          {/* Section 2: Trends - 使用表格 + 簡易摘要（移除 Recharts 依賴，確保相容性） */}
          {trends.length > 0 && (
            <section className="space-y-3">
              <div className="bg-white/80 backdrop-blur rounded-2xl shadow-md border border-slate-200 px-4 py-4 md:px-6 md:py-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-semibold text-slate-900">Trends (Last 30 days)</h2>
                  <p className="text-xs text-slate-500">Total users, lists, visitors & page views</p>
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="min-w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-medium">Date</th>
                        <th className="px-3 py-2 font-medium">Users (cumulative)</th>
                        <th className="px-3 py-2 font-medium">Lists (cumulative)</th>
                        <th className="px-3 py-2 font-medium">Visitors</th>
                        <th className="px-3 py-2 font-medium">Page Views</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {trends.map((t) => (
                        <tr key={t.date} className="hover:bg-slate-50/60">
                          <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px]">
                            {t.date}
                          </td>
                          <td className="px-3 py-2">{t.cumulativeUsers}</td>
                          <td className="px-3 py-2">{t.cumulativeLists}</td>
                          <td className="px-3 py-2">{t.websiteVisitors}</td>
                          <td className="px-3 py-2">{t.websitePageViews}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-[11px] text-slate-500 mb-1">
                    Latest snapshot (from last day in range):
                  </p>
                  <div className="flex flex-wrap gap-4 text-[11px] text-slate-600">
                    <span>
                      Users:{' '}
                      <span className="font-semibold">
                        {trends[trends.length - 1]?.cumulativeUsers ?? 0}
                      </span>
                    </span>
                    <span>
                      Lists:{' '}
                      <span className="font-semibold">
                        {trends[trends.length - 1]?.cumulativeLists ?? 0}
                      </span>
                    </span>
                    <span>
                      Visitors:{' '}
                      <span className="font-semibold">
                        {trends[trends.length - 1]?.websiteVisitors ?? 0}
                      </span>
                    </span>
                    <span>
                      Page Views:{' '}
                      <span className="font-semibold">
                        {trends[trends.length - 1]?.websitePageViews ?? 0}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Section 3: Geo + Domains (簡化版 debug 視圖) */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {geo && (
              <div className="space-y-3">
                <div className="bg-white/80 backdrop-blur rounded-2xl shadow-md border border-slate-200 px-4 py-4 md:px-6 md:py-5 text-xs text-slate-700 space-y-3">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-lg font-semibold text-slate-900">Geo Distribution</h2>
                    <p className="text-[11px] text-slate-500">Users by country</p>
                  </div>
                  <p>
                    Total Users:{' '}
                    <span className="font-semibold text-slate-900">{geo.totalUsers}</span>
                  </p>
                  <p>
                    Taiwan Users:{' '}
                    <span className="font-semibold text-slate-900">{geo.taiwanCount}</span> (
                    {geo.taiwanPercentage}%){' '}
                    {geo.isTaiwanMajority && (
                      <span className="ml-1 text-emerald-600 font-medium">(TW &gt; 80%)</span>
                    )}
                  </p>
                  <div className="mt-2">
                    <p className="font-medium mb-1 text-slate-900">Top Countries</p>
                    <ul className="space-y-1 max-h-32 overflow-y-auto pr-1">
                      {geo.countryDistribution.slice(0, 5).map((c) => (
                        <li
                          key={c.country}
                          className="flex items-center gap-2 text-[11px] text-slate-700"
                        >
                          <span className="w-2 h-2 rounded-full bg-sky-500 inline-block" />
                          <span className="font-mono">{c.country}</span>
                          <span className="ml-auto font-semibold">{c.count}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {domains && (
              <div className="space-y-3">
                <div className="bg-white/80 backdrop-blur rounded-2xl shadow-md border border-slate-200 px-4 py-4 md:px-6 md:py-5 text-xs text-slate-700 space-y-3">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-lg font-semibold text-slate-900">Top Domains</h2>
                    <p className="text-[11px] text-slate-500">Most frequently saved sites</p>
                  </div>
                  <div className="space-y-2">
                    {domains.topDomains.length === 0 && (
                      <p className="text-[11px] text-slate-500">No domain data yet.</p>
                    )}
                    {domains.topDomains.length > 0 && (
                      <>
                        {(() => {
                          const max = domains.topDomains.reduce(
                            (m, d) => (d.count > m ? d.count : m),
                            0
                          );
                          return (
                            <ul className="space-y-2">
                              {domains.topDomains.map((d) => (
                                <li key={d.domain}>
                                  <div className="flex items-center justify-between mb-0.5">
                                    <span className="truncate font-mono text-[11px] max-w-[70%]">
                                      {d.domain}
                                    </span>
                                    <span className="text-slate-700 font-semibold text-[11px]">
                                      {d.count}
                                    </span>
                                  </div>
                                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                    <div
                                      className="h-1.5 rounded-full bg-sky-500"
                                      style={{
                                        width: `${(d.count / max) * 100}%`,
                                      }}
                                    />
                                  </div>
                                </li>
                              ))}
                            </ul>
                          );
                        })()}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Raw debug block (方便一開始看原始資料，可以隨時刪掉) */}
          <section className="mt-4">
            <details className="bg-slate-900 text-slate-100 rounded-lg p-4 text-xs">
              <summary className="cursor-pointer font-semibold mb-2">Debug JSON (overview / trends[0] / geo / domains)</summary>
              <pre className="mt-2 whitespace-pre-wrap break-all">
{JSON.stringify({ overview, firstTrend: trends[0], geo, domains }, null, 2)}
              </pre>
            </details>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
