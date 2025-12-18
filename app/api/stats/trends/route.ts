import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';
import { generateDateRangeUTC, dateStringToUTCEndOfDay, isDateOnOrBefore } from '@/lib/utils/date';

// 禁用 Vercel Edge Cache 和 Next.js 缓存，確保每次都獲取最新資料
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    console.log('[Stats API] 開始取得趨勢資料...');
    await connectDB();

    const days = 30;
    const dateRange = generateDateRangeUTC(days);
    console.log('[Stats API] 日期範圍:', dateRange[0], '到', dateRange[dateRange.length - 1]);

    // 取得過去 30 天的 WebStat 資料
    // 同時也取得所有有資料的日期（以涵蓋時區差異和舊資料）
    const { getTodayDateStringUTC } = await import('@/lib/utils/date');
    const todayUTC = getTodayDateStringUTC();
    
    // 生成擴展日期範圍：過去 60 天 + 今天（以涵蓋時區差異）
    const extendedDays = 60;
    const extendedDateRange = generateDateRangeUTC(extendedDays);
    
    // 添加今天（如果不在範圍內）
    const extendedDateRangeWithToday = [...extendedDateRange];
    if (!extendedDateRangeWithToday.includes(todayUTC)) {
      extendedDateRangeWithToday.push(todayUTC);
    }
    
    // 取得所有有資料的 WebStat 記錄（只查詢到今天為止，不包含未來日期）
    // 但我們需要查詢未來 1 天的資料，因為可能有用戶在較早時區（例如台灣時間 12/18，但 UTC 還是 12/17）
    // 所以我們查詢未來 1 天，但在顯示時過濾掉
    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowStr = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrow.getUTCDate()).padStart(2, '0')}`;
    const queryDateRange = [...extendedDateRangeWithToday, tomorrowStr];
    
    const allWebStats = await WebStatModel.find({
      date: { $in: queryDateRange },
    }).sort({ date: 1 });
    
    // 取得所有有資料的日期
    const datesWithData = new Set(allWebStats.map(stat => stat.date));
    
    // 合併：過去 30 天的日期 + 所有有資料的日期 + 今天（不包含未來日期）
    const allDatesSet = new Set([...dateRange, ...Array.from(datesWithData), todayUTC]);
    const allDates = Array.from(allDatesSet).sort();
    
    console.log('[Stats API] 擴展日期範圍（包含時區差異）:', allDates.slice(-5));
    console.log('[Stats API] WebStat 記錄數:', allWebStats.length);
    console.log('[Stats API] 有資料的日期:', Array.from(datesWithData).slice(-5));

    // 建立日期到 WebStat 的映射
    const webStatMap = new Map<string, { visitors: number; pageViews: number }>();
    allWebStats.forEach((stat) => {
      webStatMap.set(stat.date, {
        visitors: stat.visitors,
        pageViews: stat.pageViews,
      });
    });

    // 取得所有用戶的安裝時間、最後活動時間和清單數
    const allUsers = await UserActivityModel.find(
      {},
      { installedAt: 1, lastActiveAt: 1, stats: { listCount: 1 } }
    ).lean();
    console.log('[Stats API] 總用戶數:', allUsers.length);

    // 計算每日累計數據（使用 UTC 時區）
    // 包含：過去 30 天 + 今天 + 所有有資料的日期（允許到今天 UTC + 1 天，以涵蓋時區差異）
    // 例如：台灣時間 12/18，但 UTC 還是 12/17，我們應該顯示 12/18 的資料
    const tomorrowUTC = new Date();
    tomorrowUTC.setUTCDate(tomorrowUTC.getUTCDate() + 1);
    const tomorrowUTCStr = `${tomorrowUTC.getUTCFullYear()}-${String(tomorrowUTC.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrowUTC.getUTCDate()).padStart(2, '0')}`;
    
    const recentDates = allDates.filter(date => {
      // 只包含今天 UTC 或明天 UTC 之前的日期（以涵蓋時區差異）
      // 這樣可以顯示：台灣時間 12/18 的資料（即使 UTC 還是 12/17）
      if (date > tomorrowUTCStr) return false;
      
      // 包含過去 30 天的日期
      if (dateRange.includes(date)) return true;
      // 包含今天 UTC
      if (date === todayUTC) return true;
      // 包含明天 UTC（以涵蓋時區差異）
      if (date === tomorrowUTCStr) return true;
      // 包含所有有資料的日期（但只到明天 UTC 為止）
      if (datesWithData.has(date)) return true;
      return false;
    }).sort();
    
    const trendsData = recentDates.map((date) => {
      // 計算到該日期為止的累計用戶數（基於 installedAt，使用 UTC 時區比較）
      const cumulativeUsers = allUsers.filter(
        (user) => isDateOnOrBefore(new Date(user.installedAt), date)
      ).length;

      // 計算到該日期為止的累計清單數
      // 使用 lastActiveAt 的日期來判斷清單建立的日期（近似值）
      // 只有當用戶在該日期或之前有活動時，才包含其清單
      // 這樣可以避免：用戶在 12/18 新增清單時，12/17 的 cumulative 也增加
      const cumulativeLists = allUsers
        .filter((user) => {
          // 用戶必須在該日期或之前有活動（表示清單可能是在該日期或之前建立的）
          return isDateOnOrBefore(new Date(user.lastActiveAt), date);
        })
        .reduce((sum, user) => sum + (user.stats?.listCount || 0), 0);

      // 取得該日期的網站統計
      const webStat = webStatMap.get(date) || { visitors: 0, pageViews: 0 };

      return {
        date,
        cumulativeUsers,
        cumulativeLists,
        websiteVisitors: webStat.visitors,
        websitePageViews: webStat.pageViews,
      };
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
