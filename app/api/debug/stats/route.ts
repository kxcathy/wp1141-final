import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

/**
 * Debug API - 用於檢查資料庫狀態和 API 功能
 * 訪問: GET /api/debug/stats
 */
export async function GET() {
  try {
    console.log('[Debug API] 開始檢查資料庫狀態...');
    
    await connectDB();

    // 檢查 UserActivity 集合
    const userCount = await UserActivityModel.countDocuments({});
    // 改為按 lastActiveAt 排序，這樣可以看到最近活動的用戶
    const recentUsers = await UserActivityModel.find({})
      .sort({ lastActiveAt: -1 })
      .limit(5)
      .lean();
    
    console.log('[Debug API] UserActivity 總數:', userCount);
    console.log('[Debug API] 最近 5 個用戶:', recentUsers);

    // 檢查 WebStat 集合
    const webStatCount = await WebStatModel.countDocuments({});
    const recentStats = await WebStatModel.find({})
      .sort({ date: -1 })
      .limit(5)
      .lean();
    
    console.log('[Debug API] WebStat 總數:', webStatCount);
    console.log('[Debug API] 最近 5 天統計:', recentStats);

    // 檢查資料庫連接
    const dbStatus = {
      connected: true,
      userActivityCount: userCount,
      webStatCount: webStatCount,
      recentUsers: recentUsers.map((u: any) => ({
        uuid: u.uuid,
        installedAt: u.installedAt,
        lastActiveAt: u.lastActiveAt,
        geo: u.geo,
        stats: u.stats,
      })),
      recentStats: recentStats,
    };

    return NextResponse.json(
      {
        success: true,
        message: '資料庫狀態檢查完成',
        data: dbStatus,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[Debug API] 檢查資料庫狀態錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '檢查資料庫狀態失敗',
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}
