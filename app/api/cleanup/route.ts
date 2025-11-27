import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import SharedListModel from '@/lib/models/SharedList';

/**
 * POST /api/cleanup
 * 清理過期清單
 * 此 API 由 Vercel Cron Job 定期觸發（每日執行）
 */
export async function POST(request: NextRequest) {
  try {
    // 驗證 Cron Job 請求（可選：檢查 Authorization header）
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { success: false, error: '未授權' },
        { status: 401 }
      );
    }

    // 連接資料庫
    await connectDB();

    // 取得當前時間
    const now = new Date();

    // 刪除所有過期的清單
    const result = await SharedListModel.deleteMany({
      expireTime: { $lt: now },
    });

    console.log(`✅ 清理完成：刪除了 ${result.deletedCount} 個過期清單`);

    // 回傳結果
    return NextResponse.json({
      success: true,
      data: {
        deletedCount: result.deletedCount,
        timestamp: now.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('清理過期清單錯誤:', error);

    return NextResponse.json(
      {
        success: false,
        error: '清理失敗，請稍後再試',
      },
      { status: 500 }
    );
  }
}

// 允許 GET 請求用於手動測試
export async function GET(request: NextRequest) {
  return POST(request);
}

