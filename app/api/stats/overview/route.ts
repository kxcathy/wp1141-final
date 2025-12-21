import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';
import SystemDailyStatModel from '@/lib/models/SystemDailyStat';
import { getTodayDateStringUTC } from '@/lib/utils/date';
import { generateDailySnapshot } from '@/lib/utils/snapshot';
import { getValidUserQuery } from '@/lib/utils/user-validation';

// 禁用 Vercel Edge Cache 和 Next.js 缓存，確保每次都獲取最新資料
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// 記憶體計算常數 (MB per tab)
const MEMORY_PER_TAB_MB = 75;

export async function GET() {
  try {
    console.log('[Stats API] 開始取得總覽統計...');
    await connectDB();

    const today = getTodayDateStringUTC();

    // Snapshot Trigger: 檢查是否有今天的快照，如果沒有則觸發生成（背景異步）
    const todaySnapshot = await SystemDailyStatModel.findOne({ date: today });
    if (!todaySnapshot) {
      console.log('[Stats API] 今天還沒有快照，觸發背景生成...');
      // 背景異步執行，不阻塞主請求
      generateDailySnapshot().catch((err) => {
        console.error('[Stats API] 背景生成快照失敗:', err);
      });
    }

    // 計算總安裝數（只計算有效用戶）
    const totalInstalls = await UserActivityModel.countDocuments(getValidUserQuery());
    console.log('[Stats API] 總安裝數 (已過濾幽靈用戶):', totalInstalls);

    // 計算週活躍用戶 (lastActiveAt 在過去 7 天內，且為有效用戶)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const weeklyActiveUsers = await UserActivityModel.countDocuments({
      ...getValidUserQuery(),
      lastActiveAt: { $gte: sevenDaysAgo },
    });
    console.log('[Stats API] 週活躍用戶 (已過濾幽靈用戶):', weeklyActiveUsers);

    // 移除 dailyActiveUsers 計算（與每日 installs 功能重複）

    // 計算總頁面瀏覽數 (從 WebStat 加總所有 pageViews，這是可重複的總訪客數)
    const webStats = await WebStatModel.find({}).sort({ date: -1 });
    console.log('[Stats API] WebStat 總記錄數:', webStats.length);
    if (webStats.length > 0) {
      console.log('[Stats API] WebStat 範例 (前3個):', webStats.slice(0, 3).map(s => ({
        date: s.date,
        visitors: s.visitors,
        pageViews: s.pageViews,
      })));
    }
    const totalPageViews = webStats.reduce((sum, stat) => sum + stat.pageViews, 0);
    console.log('[Stats API] 總頁面瀏覽數 (累積每日 pageViews):', totalPageViews);

    // 計算總清單數 (加總所有有效用戶的 listCount)
    const listCountResult = await UserActivityModel.aggregate([
      { $match: getValidUserQuery() },
      {
        $group: {
          _id: null,
          total: { $sum: { $ifNull: ['$stats.listCount', 0] } },
        },
      },
    ]);
    const totalLists = listCountResult[0]?.total || 0;
    console.log('[Stats API] 總清單數 (已過濾幽靈用戶):', totalLists);

    // 計算已發布清單數 (加總所有有效用戶的 publishedCount)
    const publishedCountResult = await UserActivityModel.aggregate([
      { $match: getValidUserQuery() },
      {
        $group: {
          _id: null,
          total: { $sum: { $ifNull: ['$stats.publishedCount', 0] } },
        },
      },
    ]);
    const totalPublishedLists = publishedCountResult[0]?.total || 0;
    console.log('[Stats API] 已發布清單數 (已過濾幽靈用戶):', totalPublishedLists);

    // 計算預估節省記憶體 (加總所有有效用戶的 tabCount * 75MB)
    const tabCountResult = await UserActivityModel.aggregate([
      { $match: getValidUserQuery() },
      {
        $group: {
          _id: null,
          total: { $sum: { $ifNull: ['$stats.tabCount', 0] } },
        },
      },
    ]);
    const totalTabs = tabCountResult[0]?.total || 0;
    const estimatedMemorySavedMB = totalTabs * MEMORY_PER_TAB_MB;
    const estimatedMemorySavedGB = (estimatedMemorySavedMB / 1024).toFixed(2);
    console.log('[Stats API] 總分頁數:', totalTabs);
    console.log('[Stats API] 預估節省記憶體 (GB):', estimatedMemorySavedGB);

    const overview = {
      totalInstalls,
      weeklyActiveUsers,
      totalPageViews,
      totalLists,
      totalPublishedLists,
      estimatedMemorySavedGB: parseFloat(estimatedMemorySavedGB),
      estimatedMemorySavedMB,
      totalTabs,
    };

    console.log('[Stats API] 總覽統計完成:', overview);

    return NextResponse.json(
      {
        success: true,
        data: overview,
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
    console.error('[Stats API] 取得總覽統計錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '取得總覽統計失敗',
      },
      { status: 500 }
    );
  }
}
