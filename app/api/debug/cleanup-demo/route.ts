import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

/**
 * Debug API - 清除 demo / debug 資料
 * 訪問: POST /api/debug/cleanup-demo
 * 
 * 注意：此 API 會直接刪除資料庫中的 demo 資料，請謹慎使用
 */
export async function POST() {
  try {
    console.log('[Debug API] 開始清理 demo / debug 資料...');
    await connectDB();

    // 檢查並刪除 demo / debug 的 UserActivity
    const demoUsers = await UserActivityModel.find({
      $or: [
        { 'meta.platform': 'demo' },
        { uuid: { $regex: /^debug-/ } },
        { uuid: { $regex: /^demo-/ } },
      ],
    }).lean();

    console.log(`[Debug API] 找到 ${demoUsers.length} 筆 demo/debug 用戶`);

    const userResult = await UserActivityModel.deleteMany({
      $or: [
        { 'meta.platform': 'demo' },
        { uuid: { $regex: /^debug-/ } },
        { uuid: { $regex: /^demo-/ } },
      ],
    });

    console.log(`[Debug API] 刪除 UserActivity 筆數: ${userResult.deletedCount}`);

    // 清空 WebStat
    const webStatCount = await WebStatModel.countDocuments({});
    const webResult = await WebStatModel.deleteMany({});

    console.log(`[Debug API] 刪除 WebStat 筆數: ${webResult.deletedCount}`);

    return NextResponse.json(
      {
        success: true,
        message: '清理完成',
        data: {
          deletedUsers: userResult.deletedCount,
          deletedWebStats: webResult.deletedCount,
          foundDemoUsers: demoUsers.length,
          foundWebStats: webStatCount,
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[Debug API] 清理 demo 資料錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '清理 demo 資料失敗',
      },
      { status: 500 }
    );
  }
}

