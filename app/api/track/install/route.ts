import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const body = await request.json();
    const { uuid } = body;

    // 驗證 UUID
    if (!uuid || typeof uuid !== 'string') {
      return NextResponse.json(
        { success: false, error: 'UUID 為必填且必須為字串' },
        { status: 400 }
      );
    }

    // 檢查是否已存在
    const existing = await UserActivityModel.findOne({ uuid });
    if (existing) {
      return NextResponse.json(
        { success: true, message: '用戶已存在', data: existing },
        { status: 200 }
      );
    }

    // 從 Vercel headers 提取 Geo 資訊
    const country = request.headers.get('x-vercel-ip-country') || 'Unknown';
    const city = request.headers.get('x-vercel-ip-city') || 'Unknown';
    const region = request.headers.get('x-vercel-ip-region') || undefined;

    // 建立新的 UserActivity
    const userActivity = new UserActivityModel({
      uuid,
      installedAt: new Date(),
      lastActiveAt: new Date(),
      geo: {
        country,
        city,
        region,
      },
      stats: {
        listCount: 0,
        publishedCount: 0,
        tabCount: 0,
      },
    });

    await userActivity.save();

    return NextResponse.json(
      {
        success: true,
        message: '安裝記錄已建立',
        data: userActivity,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[API] Install tracking error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '建立安裝記錄失敗',
      },
      { status: 500 }
    );
  }
}
