import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import WebStatModel from '@/lib/models/WebStat';
import { getTodayDateStringUTC } from '@/lib/utils/date';
import { createHash } from 'crypto';

/**
 * 產生 visitorKey (Hash of IP + User-Agent)
 */
function generateVisitorKey(ip: string, userAgent: string): string {
  const combined = `${ip}-${userAgent}`;
  return createHash('sha256').update(combined).digest('hex').substring(0, 32);
}

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const today = getTodayDateStringUTC();

    // 取得 IP 地址（用於 visitor 去重）
    const forwardedFor = request.headers.get('x-forwarded-for');
    const realIp = forwardedFor?.split(',')[0]?.trim();
    const country = request.headers.get('x-vercel-ip-country');
    const ip = realIp || country || 'local';

    // 取得 User-Agent
    const userAgent = request.headers.get('user-agent') || 'unknown';

    // 產生 visitorKey (Hash of IP + User-Agent)
    const visitorKey = generateVisitorKey(ip, userAgent);

    console.log('[API] Pageview tracking:', {
      date: today,
      ip: ip.substring(0, 20),
      visitorKey: visitorKey.substring(0, 16) + '...',
    });

    // Step 1: 使用原子操作更新 pageViews 和 visitorKeys
    // $addToSet 確保 visitorKey 不會重複
    const updateResult = await WebStatModel.findOneAndUpdate(
      { date: today },
      {
        $inc: { pageViews: 1 },
        $addToSet: { visitorKeys: visitorKey },
        $setOnInsert: { date: today, visitors: 0 },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    console.log('[API] Pageview update result:', {
      date: updateResult?.date,
      pageViews: updateResult?.pageViews,
      visitorKeysCount: updateResult?.visitorKeys?.length || 0,
      visitors: updateResult?.visitors,
    });

    // Step 2: 使用 aggregation pipeline 更新 visitors 為 visitorKeys 陣列的實際長度
    // 這確保 visitors 計數絕對準確，即使在高並發情況下
    const updateVisitorsResult = await WebStatModel.updateOne(
      { date: today },
      [
        {
          $set: {
            visitors: { $size: { $ifNull: ['$visitorKeys', []] } },
          },
        },
      ]
    );

    console.log('[API] Visitors update result:', {
      matched: updateVisitorsResult.matchedCount,
      modified: updateVisitorsResult.modifiedCount,
    });

    // Step 3: 驗證更新後的數據
    const verifyStat = await WebStatModel.findOne({ date: today });
    console.log('[API] Verified WebStat after update:', {
      date: verifyStat?.date,
      visitors: verifyStat?.visitors,
      pageViews: verifyStat?.pageViews,
      visitorKeysCount: verifyStat?.visitorKeys?.length || 0,
    });

    // 簡化響應，只返回 success
    return NextResponse.json(
      {
        success: true,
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

    const today = getTodayDateStringUTC();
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
