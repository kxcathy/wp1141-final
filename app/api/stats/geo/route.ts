import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import { getValidUserQuery } from '@/lib/utils/user-validation';

// 禁用 Vercel Edge Cache 和 Next.js 缓存，確保每次都獲取最新資料
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    console.log('[Stats API] 開始取得地理分布資料...');
    await connectDB();

    // 取得所有有效用戶的 Geo 資料（過濾幽靈用戶）
    const users = await UserActivityModel.find(
      getValidUserQuery(),
      { geo: 1, uuid: 1 }
    ).lean();
    console.log('[Stats API] 總用戶數 (已過濾幽靈用戶):', users.length);

    // 計算各國家的用戶數
    const countryMap = new Map<string, number>();
    const cityMap = new Map<string, { country: string; count: number }>();

    users.forEach((user) => {
      const country = user.geo?.country || 'Unknown';
      const city = user.geo?.city || 'Unknown';

      // 統計國家
      countryMap.set(country, (countryMap.get(country) || 0) + 1);

      // 統計城市 (key: "city,country" 格式)
      const cityKey = `${city},${country}`;
      cityMap.set(cityKey, {
        country,
        count: (cityMap.get(cityKey)?.count || 0) + 1,
      });
    });

    // 轉換為陣列格式
    const countryDistribution = Array.from(countryMap.entries()).map(([country, count]) => ({
      country,
      count,
    }));

    const cityDistribution = Array.from(cityMap.entries()).map(([cityKey, data]) => {
      const [city, country] = cityKey.split(',');
      return {
        city,
        country,
        count: data.count,
      };
    });

    // 計算台灣用戶百分比（避免 NaN）
    const taiwanCount = countryMap.get('TW') || 0;
    const totalUsers = users.length;
    const taiwanPercentage = totalUsers > 0 ? (taiwanCount / totalUsers) * 100 : 0;
    
    // 確保百分比是有效數字（避免 NaN 或 Infinity）
    const safeTaiwanPercentage = isNaN(taiwanPercentage) || !isFinite(taiwanPercentage) ? 0 : taiwanPercentage;

    console.log('[Stats API] 國家分布數:', countryDistribution.length);
    console.log('[Stats API] 城市分布數:', cityDistribution.length);
    console.log('[Stats API] 台灣用戶數:', taiwanCount);
    console.log('[Stats API] 台灣用戶百分比:', taiwanPercentage.toFixed(2), '%');

    // 排序 (按數量降序)
    countryDistribution.sort((a, b) => b.count - a.count);
    cityDistribution.sort((a, b) => b.count - a.count);

    const geoData = {
      totalUsers,
      taiwanCount,
      taiwanPercentage: parseFloat(safeTaiwanPercentage.toFixed(2)),
      isTaiwanMajority: safeTaiwanPercentage > 80,
      countryDistribution: countryDistribution.slice(0, 20), // Top 20 國家
      cityDistribution: cityDistribution.slice(0, 50), // Top 50 城市
      allCountries: countryDistribution,
      allCities: cityDistribution,
    };

    console.log('[Stats API] 地理分布資料完成');
    console.log('[Stats API] Top 5 國家:', countryDistribution.slice(0, 5));

    return NextResponse.json(
      {
        success: true,
        data: geoData,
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
    console.error('[Stats API] 取得地理分布資料錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '取得地理分布資料失敗',
      },
      { status: 500 }
    );
  }
}
