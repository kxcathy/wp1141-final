import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';

/**
 * Debug API - 檢查特定 UUID 的用戶資料
 * 訪問: GET /api/debug/user/[uuid]
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { uuid: string } }
) {
  try {
    await connectDB();

    const { uuid } = params;

    if (!uuid) {
      return NextResponse.json(
        { success: false, error: 'UUID 為必填' },
        { status: 400 }
      );
    }

    const user = await UserActivityModel.findOne({ uuid }).lean();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: '找不到該用戶',
          uuid,
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: '用戶資料查詢成功',
        data: {
          uuid: user.uuid,
          installedAt: user.installedAt,
          lastActiveAt: user.lastActiveAt,
          geo: user.geo,
          stats: user.stats,
          meta: user.meta,
        },
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[Debug API] 查詢用戶資料錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '查詢用戶資料失敗',
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}
