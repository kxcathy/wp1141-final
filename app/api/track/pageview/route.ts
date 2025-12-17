import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import WebStatModel from '@/lib/models/WebStat';
import { getTodayDateStringUTC } from '@/lib/utils/date';

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const today = getTodayDateStringUTC();

    // 取得 IP 地址（用於 visitor 去重）
    // Vercel 會提供 x-forwarded-for（真實 IP）
    // 本地環境可能沒有，使用其他 headers 作為 fallback
    const forwardedFor = request.headers.get('x-forwarded-for');
    const realIp = forwardedFor?.split(',')[0]?.trim();
    
    // 如果沒有真實 IP，嘗試使用其他識別方式
    // 在本地環境，可以使用 remote address 或其他方式
    // 這裡簡化處理：使用國家代碼 + 一個隨機標識（實際應該用 cookie 或更複雜的機制）
    const country = request.headers.get('x-vercel-ip-country');
    const ip = realIp || country || 'local';

    // 取得 User-Agent（用於更精確的訪客識別）
    const userAgent = request.headers.get('user-agent') || 'unknown';

    // 簡單的訪客識別：IP + User-Agent 的 hash
    // 注意：這不是完美的去重，但比每次都 +1 好
    const visitorKey = `${ip}-${userAgent.substring(0, 50)}`;

    // 先檢查今天的記錄，判斷是否為新訪客（用於日誌）
    const todayStatBefore = await WebStatModel.findOne({ date: today }).lean();
    const isNewVisitorBefore = !todayStatBefore || !todayStatBefore.visitorKeys?.includes(visitorKey);

    console.log('[API] Pageview tracking (before update):', {
      date: today,
      ip: ip.substring(0, 20),
      visitorKey: visitorKey.substring(0, 50) + '...',
      isNewVisitorBefore,
      existingVisitorKeys: todayStatBefore?.visitorKeys?.length || 0,
      existingKeys: todayStatBefore?.visitorKeys?.slice(0, 3) || [],
    });

    // 使用原子操作更新：pageViews 每次 +1，visitorKeys 使用 $addToSet
    // 先執行更新，然後檢查 visitorKeys 是否真的增加了
    // 注意：不能同時在 $setOnInsert 和 $addToSet 中操作 visitorKeys，所以只初始化其他欄位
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

    // 重新查詢以確保取得最新的資料（因為 Mongoose 文件可能沒有立即反映 $addToSet 的結果）
    const updatedStat = await WebStatModel.findOne({ date: today }).lean();
    
    if (!updatedStat) {
      console.error('[API] Pageview tracking: 無法取得更新後的資料');
      return NextResponse.json(
        {
          success: false,
          error: '無法取得更新後的頁面瀏覽記錄',
        },
        { status: 500 }
      );
    }
    
    // 檢查 visitorKeys 是否真的增加了（原子操作後的實際狀態）
    // 使用更可靠的方式：直接檢查 visitorKey 是否在更新後的陣列中
    const visitorKeysBefore = todayStatBefore?.visitorKeys || [];
    const visitorKeysAfter = updatedStat.visitorKeys || [];
    
    // 確保是陣列
    const beforeArray = Array.isArray(visitorKeysBefore) ? visitorKeysBefore : [];
    const afterArray = Array.isArray(visitorKeysAfter) ? visitorKeysAfter : [];
    
    // 檢查 visitorKey 是否真的在更新後的陣列中（且不在更新前的陣列中）
    const wasInBefore = beforeArray.includes(visitorKey);
    const isInAfter = afterArray.includes(visitorKey);
    const isTrulyNewVisitor = !wasInBefore && isInAfter;

    console.log('[API] Visitor check:', {
      visitorKey: visitorKey.substring(0, 50) + '...',
      beforeCount: beforeArray.length,
      afterCount: afterArray.length,
      wasInBefore,
      isInAfter,
      isTrulyNewVisitor,
      beforeArray: beforeArray.slice(0, 3),
      afterArray: afterArray.slice(0, 3),
    });

    // 如果真的是新訪客，才增加 visitors（使用條件更新）
    if (isTrulyNewVisitor) {
      await WebStatModel.findOneAndUpdate(
        { date: today },
        { $inc: { visitors: 1 } },
        { new: true }
      );
    }

    // 重新查詢以獲取最終狀態
    const webStat = await WebStatModel.findOne({ date: today }).lean();

    if (!webStat) {
      console.error('[API] Pageview updated: 無法取得更新後的資料');
      return NextResponse.json(
        {
          success: false,
          error: '無法取得更新後的頁面瀏覽記錄',
        },
        { status: 500 }
      );
    }

    console.log('[API] Pageview updated:', {
      pageViews: webStat.pageViews,
      visitors: webStat.visitors,
      visitorKeysCount: webStat.visitorKeys?.length || 0,
      isNewVisitorBefore,
      isTrulyNewVisitor,
      beforeCount: beforeArray.length,
      afterCount: afterArray.length,
    });

    return NextResponse.json(
      {
        success: true,
        message: '頁面瀏覽記錄已更新',
        data: {
          date: webStat.date,
          pageViews: webStat.pageViews,
          visitors: webStat.visitors,
          isNewVisitor: isTrulyNewVisitor,
        },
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
