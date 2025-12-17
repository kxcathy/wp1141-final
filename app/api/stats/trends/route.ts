import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

// 生成過去 N 天的日期陣列 (YYYY-MM-DD)
function generateDateRange(days: number): string[] {
  const dates: string[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    dates.push(`${year}-${month}-${day}`);
  }
  return dates;
}

export async function GET() {
  try {
    console.log('[Stats API] 開始取得趨勢資料...');
    await connectDB();

    const days = 30;
    const dateRange = generateDateRange(days);
    console.log('[Stats API] 日期範圍:', dateRange[0], '到', dateRange[dateRange.length - 1]);

    // 取得過去 30 天的 WebStat 資料
    const webStats = await WebStatModel.find({
      date: { $in: dateRange },
    }).sort({ date: 1 });
    console.log('[Stats API] WebStat 記錄數:', webStats.length);

    // 建立日期到 WebStat 的映射
    const webStatMap = new Map<string, { visitors: number; pageViews: number }>();
    webStats.forEach((stat) => {
      webStatMap.set(stat.date, {
        visitors: stat.visitors,
        pageViews: stat.pageViews,
      });
    });

    // 計算每日累計用戶數 (installedAt <= 該日期)
    const trends = dateRange.map((date) => {
      const dateObj = new Date(date);
      dateObj.setHours(23, 59, 59, 999); // 該日期的結束時間

      // 這裡我們需要異步查詢，但為了效能，我們先取得所有用戶的 installedAt
      // 然後在記憶體中計算
      return {
        date,
        dateObj,
      };
    });

    // 取得所有用戶的安裝時間
    const allUsers = await UserActivityModel.find(
      {},
      { installedAt: 1, stats: { listCount: 1 } }
    ).lean();
    console.log('[Stats API] 總用戶數:', allUsers.length);

    // 計算每日累計數據
    const trendsData = trends.map(({ date, dateObj }) => {
      // 計算到該日期為止的累計用戶數
      const cumulativeUsers = allUsers.filter(
        (user) => new Date(user.installedAt) <= dateObj
      ).length;

      // 計算到該日期為止的累計清單數
      const cumulativeLists = allUsers
        .filter((user) => new Date(user.installedAt) <= dateObj)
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
      { status: 200 }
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
