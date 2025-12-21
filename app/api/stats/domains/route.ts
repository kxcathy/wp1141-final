import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import { getValidUserQuery } from '@/lib/utils/user-validation';

// 禁用 Vercel Edge Cache 和 Next.js 缓存，確保每次都獲取最新資料
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    console.log('[Stats API] 開始取得網域排名資料...');
    await connectDB();

    // 取得所有有效用戶的 topDomains（過濾幽靈用戶）
    const users = await UserActivityModel.find(
      getValidUserQuery(),
      { 'meta.topDomains': 1 }
    ).lean();
    console.log('[Stats API] 總用戶數 (已過濾幽靈用戶):', users.length);

    // 聚合所有網域的使用次數
    const domainMap = new Map<string, number>();

    users.forEach((user) => {
      const topDomains = user.meta?.topDomains;
      if (topDomains && typeof topDomains === 'object') {
        // topDomains 可能是 Map 或普通物件
        if (topDomains instanceof Map) {
          topDomains.forEach((count, domain) => {
            domainMap.set(domain, (domainMap.get(domain) || 0) + count);
          });
        } else {
          // 普通物件
          Object.entries(topDomains).forEach(([domain, count]) => {
            if (typeof count === 'number') {
              domainMap.set(domain, (domainMap.get(domain) || 0) + count);
            }
          });
        }
      }
    });

    console.log('[Stats API] 總網域數:', domainMap.size);

    // 轉換為陣列並排序
    const domainRanking = Array.from(domainMap.entries())
      .map(([domain, count]) => ({
        domain,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Top 10

    console.log('[Stats API] Top 10 網域:', domainRanking);

    return NextResponse.json(
      {
        success: true,
        data: {
          topDomains: domainRanking,
          totalDomains: domainMap.size,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      }
    );
  } catch (error: any) {
    console.error('[Stats API] 取得網域排名資料錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '取得網域排名資料失敗',
      },
      { status: 500 }
    );
  }
}
