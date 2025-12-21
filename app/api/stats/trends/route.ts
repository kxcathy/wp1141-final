import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';
import SystemDailyStatModel from '@/lib/models/SystemDailyStat';
import { generateDateRangeUTC, dateStringToUTCEndOfDay, dateToTaiwanDateString } from '@/lib/utils/date';
import { getValidUserQuery } from '@/lib/utils/user-validation';

// 禁用 Vercel Edge Cache 和 Next.js 缓存，確保每次都獲取最新資料
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    console.log('[Stats API] 開始取得趨勢資料...');
    await connectDB();

    // 取得 days 參數（預設 30）
    const { searchParams } = new URL(request.url);
    const daysParam = searchParams.get('days');
    const days = daysParam ? parseInt(daysParam, 10) : 30;
    
    // 驗證 days 參數
    if (isNaN(days) || days < 1 || days > 365) {
      return NextResponse.json(
        {
          success: false,
          error: 'days 參數必須是 1-365 之間的數字',
        },
        { status: 400 }
      );
    }

    const dateRange = generateDateRangeUTC(days);
    console.log('[Stats API] 日期範圍:', dateRange[0], '到', dateRange[dateRange.length - 1], `(${days} 天)`);

    // 取得 WebStat 資料（網站流量）
    const allWebStats = await WebStatModel.find({
      date: { $in: dateRange },
    }).sort({ date: 1 });

    console.log('[Stats API] WebStat 查詢結果數:', allWebStats.length);
    if (allWebStats.length > 0) {
      console.log('[Stats API] WebStat 範例 (前3個):', allWebStats.slice(0, 3).map(s => ({
        date: s.date,
        visitors: s.visitors,
        pageViews: s.pageViews,
      })));
    } else {
      // Debug: 檢查資料庫中是否有任何 WebStat 數據
      const totalWebStats = await WebStatModel.countDocuments({});
      console.log('[Stats API] 資料庫中總 WebStat 記錄數:', totalWebStats);
      if (totalWebStats > 0) {
        const sampleWebStat = await WebStatModel.findOne({}).sort({ date: -1 });
        console.log('[Stats API] 資料庫中最新 WebStat 範例:', {
          date: sampleWebStat?.date,
          visitors: sampleWebStat?.visitors,
          pageViews: sampleWebStat?.pageViews,
        });
        console.log('[Stats API] 日期範圍:', dateRange.slice(0, 5), '...', dateRange.slice(-3));
        console.log('[Stats API] 最新 WebStat 日期是否在範圍內:', dateRange.includes(sampleWebStat?.date || ''));
      }
    }

    // 建立日期到 WebStat 的映射
    const webStatMap = new Map<string, { visitors: number; pageViews: number }>();
    allWebStats.forEach((stat) => {
      webStatMap.set(stat.date, {
        visitors: stat.visitors,
        pageViews: stat.pageViews,
      });
    });

    // 取得 SystemDailyStat 快照資料
    const snapshots = await SystemDailyStatModel.find({
      date: { $in: dateRange },
    }).sort({ date: 1 });

    // 建立日期到快照的映射
    const snapshotMap = new Map<string, { totalInstalls: number; totalLists: number; totalTabs: number }>();
    snapshots.forEach((snapshot) => {
      snapshotMap.set(snapshot.date, {
        totalInstalls: snapshot.totalInstalls,
        totalLists: snapshot.totalLists,
        totalTabs: snapshot.totalTabs,
      });
    });

    console.log('[Stats API] 快照記錄數:', snapshots.length);
    console.log('[Stats API] WebStat 記錄數:', allWebStats.length);
    
    // Debug: 顯示快照數據
    if (snapshots.length > 0) {
      console.log('[Stats API] 快照數據範例 (前3個):', snapshots.slice(0, 3).map(s => ({
        date: s.date,
        totalInstalls: s.totalInstalls,
      })));
    }

    // 計算趨勢數據
    const trendsData = dateRange.map((date) => {
      const snapshot = snapshotMap.get(date);

      // Trend 1 - Extension Growth (安裝數)
      // 優先使用快照數據，如果沒有則稍後使用聚合查詢回溯
      const installs: number = snapshot ? snapshot.totalInstalls : 0;

      // Trend 2 - Content Growth (清單數)
      // 注意：這無法回溯。對於沒有快照的舊日期，回傳 null
      const lists: number | null = snapshot ? snapshot.totalLists : null;

      // Trend 3 - Web Traffic (網站流量)
      const webStat = webStatMap.get(date) || { visitors: 0, pageViews: 0 };

      return {
        date,
        installs,
        lists,
        webVisitors: webStat.visitors,
        webPageViews: webStat.pageViews,
      };
    });

    // 對於沒有快照的日期，需要回溯計算安裝數
    const datesWithoutSnapshot = trendsData
      .filter((item) => !snapshotMap.has(item.date))
      .map((item) => item.date);

    console.log('[Stats API] 沒有快照的日期數:', datesWithoutSnapshot.length);
    if (datesWithoutSnapshot.length > 0) {
      console.log('[Stats API] 沒有快照的日期 (前5個):', datesWithoutSnapshot.slice(0, 5));
    }

    // 取得日期範圍的最大值（最後一天）
    const maxDate = dateRange[dateRange.length - 1];
    const maxEndOfDay = dateStringToUTCEndOfDay(maxDate);
    
    console.log('[Stats API] 日期範圍最大值:', maxDate);
    console.log('[Stats API] 最大日期結束時間 (UTC):', maxEndOfDay.toISOString());
    
    // 一次性取得所有在日期範圍內的有效用戶（只查詢到最大日期為止）
    const validUserQuery = getValidUserQuery();
    console.log('[Stats API] 有效用戶查詢條件:', JSON.stringify(validUserQuery, null, 2));
    
    const validUsers = await UserActivityModel.find({
      ...validUserQuery,
      installedAt: { $lte: maxEndOfDay },
    })
      .select('installedAt stats')
      .lean();
    
    console.log('[Stats API] 回溯查詢到的有效用戶數:', validUsers.length);
    
    // Debug: 顯示前幾個用戶的 installedAt
    if (validUsers.length > 0) {
      console.log('[Stats API] 前3個有效用戶的 installedAt (UTC):', validUsers.slice(0, 3).map(u => ({
        installedAt: u.installedAt ? new Date(u.installedAt).toISOString() : null,
        stats: u.stats,
      })));
    }
    
    // 將用戶按台灣時間的安裝日期分組
    const installsByDate = new Map<string, number>();
    validUsers.forEach((user) => {
      if (user.installedAt) {
        const userInstallDate = dateToTaiwanDateString(new Date(user.installedAt));
        installsByDate.set(userInstallDate, (installsByDate.get(userInstallDate) || 0) + 1);
      }
    });
    
    console.log('[Stats API] 按台灣時間分組的安裝數:', Array.from(installsByDate.entries()).slice(0, 5));
    
    // 計算累計安裝數（對於每個日期，計算到該日期為止的總安裝數）
    // dateRange 已經是從最早到最晚排序的
    const cumulativeInstalls = new Map<string, number>();
    let runningTotal = 0;
    
    dateRange.forEach((date) => {
      const dailyInstalls = installsByDate.get(date) || 0;
      runningTotal += dailyInstalls;
      cumulativeInstalls.set(date, runningTotal);
    });
    
    console.log('[Stats API] 累計安裝數 (前5個日期):', Array.from(cumulativeInstalls.entries()).slice(0, 5));
    
    // 更新趨勢數據的策略：
    // 對於安裝數 (installs)，我們始終使用回溯計算的結果，因為：
    // 1. 回溯計算是基於實際用戶數據的，最準確
    // 2. 快照可能過時（例如在沒有用戶時生成，後來有用戶了）
    // 3. 快照主要用於 Content Growth (lists/tabs)，因為這些無法回溯
    // 
    // 注意：快照的 totalInstalls 是「累計總安裝數」，而回溯計算也是「累計總安裝數」，
    // 所以兩者理論上應該一致。但如果快照生成時沒有用戶，後來有用戶了，快照就會過時。
    trendsData.forEach((item) => {
      const calculatedInstalls = cumulativeInstalls.get(item.date) || 0;
      const snapshot = snapshotMap.get(item.date);
      
      // 始終使用回溯計算的結果（最準確）
      if (calculatedInstalls !== item.installs) {
        const snapshotValue = snapshot ? snapshot.totalInstalls : null;
        if (snapshotValue !== null && snapshotValue !== calculatedInstalls) {
          console.log(`[Stats API] 更新日期 ${item.date} 的安裝數: ${item.installs} -> ${calculatedInstalls} (快照: ${snapshotValue}, 回溯: ${calculatedInstalls}, 使用回溯計算)`);
        } else {
          console.log(`[Stats API] 更新日期 ${item.date} 的安裝數: ${item.installs} -> ${calculatedInstalls}`);
        }
        item.installs = calculatedInstalls;
      }
    });

    console.log('[Stats API] 趨勢資料計算完成，記錄數:', trendsData.length);
    console.log('[Stats API] 範例資料 (第一天):', trendsData[0]);
    console.log('[Stats API] 範例資料 (最後一天):', trendsData[trendsData.length - 1]);

    return NextResponse.json(
      {
        success: true,
        data: trendsData,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      }
    );
  } catch (error: any) {
    console.error('[Stats API] 取得趨勢資料錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '取得趨勢資料失敗',
      },
      { status: 500 }
    );
  }
}
