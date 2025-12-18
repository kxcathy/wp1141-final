import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

// 禁用 Vercel Edge Cache 和 Next.js 缓存，確保每次都獲取最新資料
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// 記憶體計算常數 (MB per tab)
const MEMORY_PER_TAB_MB = 75;

export async function GET() {
  try {
    console.log('[Stats API] 開始取得總覽統計...');
    await connectDB();

    // 計算總安裝數
    const totalInstalls = await UserActivityModel.countDocuments({});
    console.log('[Stats API] 總安裝數:', totalInstalls);

    // 計算週活躍用戶 (lastActiveAt 在過去 7 天內)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const weeklyActiveUsers = await UserActivityModel.countDocuments({
      lastActiveAt: { $gte: sevenDaysAgo },
    });
    console.log('[Stats API] 週活躍用戶:', weeklyActiveUsers);

    // 計算網站訪客總數 (從 WebStat 加總)
    const webStats = await WebStatModel.find({});
    const totalWebsiteVisitors = webStats.reduce((sum, stat) => sum + stat.visitors, 0);
    console.log('[Stats API] 網站訪客總數:', totalWebsiteVisitors);

    // 計算總清單數 (加總所有用戶的 listCount)
    // 使用 $ifNull 處理 null/undefined 值
    const listCountResult = await UserActivityModel.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: { $ifNull: ['$stats.listCount', 0] } },
        },
      },
    ]);
    const totalLists = listCountResult[0]?.total || 0;
    console.log('[Stats API] 總清單數:', totalLists);

    // 計算已發布清單數 (加總所有用戶的 publishedCount)
    const publishedCountResult = await UserActivityModel.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: { $ifNull: ['$stats.publishedCount', 0] } },
        },
      },
    ]);
    const totalPublishedLists = publishedCountResult[0]?.total || 0;
    console.log('[Stats API] 已發布清單數:', totalPublishedLists);

    // 計算預估節省記憶體 (加總所有用戶的 tabCount * 75MB)
    const tabCountResult = await UserActivityModel.aggregate([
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
      totalWebsiteVisitors,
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
