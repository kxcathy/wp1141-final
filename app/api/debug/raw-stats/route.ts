import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

/**
 * Debug API - 取得原始統計資料（未經聚合）
 * 訪問: GET /api/debug/raw-stats
 * 
 * 用途：驗證統計 API 的計算是否正確
 * 返回所有用戶的原始資料，可以手動驗證聚合結果
 */
export async function GET() {
  try {
    await connectDB();

    // 取得所有用戶的完整資料
    const allUsers = await UserActivityModel.find({})
      .sort({ lastActiveAt: -1 })
      .lean();

    // 計算週活躍用戶（過去 7 天）
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const weeklyActiveUsers = allUsers.filter(
      (user) => new Date(user.lastActiveAt) >= sevenDaysAgo
    );

    // 手動計算總清單數
    const manualTotalLists = allUsers.reduce(
      (sum, user) => sum + (user.stats?.listCount || 0),
      0
    );

    // 手動計算已發布清單數
    const manualPublishedLists = allUsers.reduce(
      (sum, user) => sum + (user.stats?.publishedCount || 0),
      0
    );

    // 手動計算總分頁數
    const manualTotalTabs = allUsers.reduce(
      (sum, user) => sum + (user.stats?.tabCount || 0),
      0
    );

    // 取得所有 WebStat
    const allWebStats = await WebStatModel.find({}).sort({ date: -1 }).lean();

    // 手動計算網站訪客總數
    const manualTotalVisitors = allWebStats.reduce(
      (sum, stat) => sum + (stat.visitors || 0),
      0
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          // 基本計數
          totalUsers: allUsers.length,
          weeklyActiveUsers: weeklyActiveUsers.length,
          totalWebStatRecords: allWebStats.length,

          // 手動計算的統計（用於驗證）
          manualCalculations: {
            totalLists: manualTotalLists,
            publishedLists: manualPublishedLists,
            totalTabs: manualTotalTabs,
            totalVisitors: manualTotalVisitors,
          },

          // 每個用戶的詳細資料
          users: allUsers.map((user) => ({
            uuid: user.uuid,
            installedAt: user.installedAt,
            lastActiveAt: user.lastActiveAt,
            stats: user.stats,
            geo: user.geo,
            isWeeklyActive: new Date(user.lastActiveAt) >= sevenDaysAgo,
          })),

          // WebStat 詳細資料
          webStats: allWebStats,

          // 用於驗證的時間範圍
          weeklyActiveThreshold: sevenDaysAgo,
        },
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[Debug API] 取得原始統計資料錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '取得原始統計資料失敗',
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}

