import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import WebStatModel from '@/lib/models/WebStat';

// 取得今天的日期字串 (YYYY-MM-DD)
function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const today = getTodayDateString();

    // 使用 upsert 邏輯：存在則更新，不存在則建立
    const webStat = await WebStatModel.findOneAndUpdate(
      { date: today },
      {
        $inc: {
          pageViews: 1,
          // 注意：visitors 的計算需要更複雜的邏輯（例如使用 IP 或 cookie）
          // 這裡先簡單地每次請求都增加，後續可以優化
          visitors: 1,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    return NextResponse.json(
      {
        success: true,
        message: '頁面瀏覽記錄已更新',
        data: webStat,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[API] Pageview tracking error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '更新頁面瀏覽記錄失敗',
      },
      { status: 500 }
    );
  }
}

// 允許 GET 請求用於測試
export async function GET() {
  try {
    await connectDB();

    const today = getTodayDateString();
    const webStat = await WebStatModel.findOne({ date: today });

    return NextResponse.json(
      {
        success: true,
        data: webStat || { date: today, visitors: 0, pageViews: 0 },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[API] Get pageview error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '取得頁面瀏覽記錄失敗',
      },
      { status: 500 }
    );
  }
}
