import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const body = await request.json();
    const { uuid, stats, meta } = body;

    // 驗證 UUID
    if (!uuid || typeof uuid !== 'string') {
      return NextResponse.json(
        { success: false, error: 'UUID 為必填且必須為字串' },
        { status: 400 }
      );
    }

    // 查找用戶
    const user = await UserActivityModel.findOne({ uuid });
    if (!user) {
      return NextResponse.json(
        { success: false, error: '找不到該用戶，請先執行安裝追蹤' },
        { status: 404 }
      );
    }

    // 從 Vercel headers 提取 Geo 資訊（如果有的話）
    const country = request.headers.get('x-vercel-ip-country');
    const city = request.headers.get('x-vercel-ip-city');
    const region = request.headers.get('x-vercel-ip-region');

    // 準備更新資料
    const updateData: any = {
      lastActiveAt: new Date(),
    };

    // 更新 Geo 資訊（如果有新的資訊）
    if (country || city || region) {
      updateData.geo = {
        ...user.geo,
        ...(country && { country }),
        ...(city && { city }),
        ...(region && { region }),
      };
    }

    // 更新 stats（如果提供）
    if (stats) {
      updateData.stats = {
        listCount: typeof stats.listCount === 'number' ? stats.listCount : user.stats.listCount,
        publishedCount: typeof stats.publishedCount === 'number' ? stats.publishedCount : user.stats.publishedCount,
        tabCount: typeof stats.tabCount === 'number' ? stats.tabCount : user.stats.tabCount,
      };
    }

    // 更新 meta（如果提供）
    if (meta) {
      updateData.meta = {
        ...(user.meta || {}),
        ...(meta.platform && { platform: meta.platform }),
        ...(meta.topDomains && {
          topDomains: meta.topDomains instanceof Map
            ? Object.fromEntries(meta.topDomains)
            : meta.topDomains,
        }),
      };
    }

    // 更新用戶活動
    const updatedUser = await UserActivityModel.findOneAndUpdate(
      { uuid },
      updateData,
      { new: true, runValidators: true }
    );

    return NextResponse.json(
      {
        success: true,
        message: '活動記錄已更新',
        data: updatedUser,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[API] Active tracking error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '更新活動記錄失敗',
      },
      { status: 500 }
    );
  }
}
