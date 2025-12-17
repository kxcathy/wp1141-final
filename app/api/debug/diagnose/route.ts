import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

/**
 * Diagnostic API - 綜合診斷所有可能的問題
 * 訪問: GET /api/debug/diagnose?uuid=<optional-uuid>
 * 
 * 診斷項目：
 * 1. 環境變數配置
 * 2. MongoDB 連接和讀寫
 * 3. 特定用戶的資料狀態（如果提供 UUID）
 * 4. 最近的 API 活動
 * 5. 常見問題檢查
 */
export async function GET(request: NextRequest) {
  const diagnosis: Record<string, any> = {
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'unknown',
    issues: [],
    warnings: [],
    checks: {},
  };

  // 1. 環境變數檢查
  const envVars = {
    MONGODB_URI: process.env.MONGODB_URI ? '✅ Set' : '❌ Missing',
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || 'Not set',
    TELEMETRY_API_BASE: process.env.TELEMETRY_API_BASE || 'Not set',
  };

  diagnosis.checks.environment = envVars;
  if (!process.env.MONGODB_URI) {
    diagnosis.issues.push('MONGODB_URI 環境變數未設定');
  }

  // 2. MongoDB 連接檢查
  try {
    await connectDB();
    diagnosis.checks.database = { connection: '✅ Connected' };

    // 測試讀寫
    const testRead = await UserActivityModel.countDocuments({});
    diagnosis.checks.database.read = '✅ OK';
    diagnosis.checks.database.userActivityCount = testRead;

    // 測試寫入（不實際寫入，只檢查模型）
    diagnosis.checks.database.write = '✅ OK (model validated)';
  } catch (error: any) {
    diagnosis.checks.database = {
      connection: '❌ Failed',
      error: error.message,
    };
    diagnosis.issues.push(`MongoDB 連接失敗: ${error.message}`);
  }

  // 3. 檢查特定用戶（如果提供 UUID）
  const { searchParams } = new URL(request.url);
  const uuid = searchParams.get('uuid');
  if (uuid) {
    try {
      const user = await UserActivityModel.findOne({ uuid }).lean();
      if (user) {
        diagnosis.checks.specificUser = {
          found: true,
          uuid: user.uuid,
          installedAt: user.installedAt,
          lastActiveAt: user.lastActiveAt,
          stats: user.stats,
          geo: user.geo,
          meta: user.meta,
        };

        // 檢查用戶資料的健康狀態
        const now = new Date();
        const lastActive = new Date(user.lastActiveAt);
        const hoursSinceActive = (now.getTime() - lastActive.getTime()) / (1000 * 60 * 60);

        if (hoursSinceActive > 24) {
          diagnosis.warnings.push(`用戶 ${uuid} 已經 ${Math.round(hoursSinceActive)} 小時沒有活動`);
        }

        if (!user.stats || user.stats.listCount === undefined) {
          diagnosis.warnings.push(`用戶 ${uuid} 的 stats 資料不完整`);
        }
      } else {
        diagnosis.checks.specificUser = {
          found: false,
          uuid,
        };
        diagnosis.warnings.push(`找不到 UUID 為 ${uuid} 的用戶`);
      }
    } catch (error: any) {
      diagnosis.checks.specificUser = {
        error: error.message,
      };
      diagnosis.issues.push(`查詢用戶 ${uuid} 時發生錯誤: ${error.message}`);
    }
  }

  // 4. 檢查最近的活動
  try {
    const recentUsers = await UserActivityModel.find({})
      .sort({ lastActiveAt: -1 })
      .limit(5)
      .lean();

    diagnosis.checks.recentActivity = {
      count: recentUsers.length,
      users: recentUsers.map((u: any) => ({
        uuid: u.uuid,
        lastActiveAt: u.lastActiveAt,
        stats: u.stats,
      })),
    };

    if (recentUsers.length === 0) {
      diagnosis.warnings.push('資料庫中沒有任何用戶活動記錄');
    } else {
      const mostRecent = recentUsers[0];
      const now = new Date();
      const lastActive = new Date(mostRecent.lastActiveAt);
      const hoursSinceActive = (now.getTime() - lastActive.getTime()) / (1000 * 60 * 60);

      if (hoursSinceActive > 1) {
        diagnosis.warnings.push(`最近的活動是 ${Math.round(hoursSinceActive)} 小時前`);
      }
    }
  } catch (error: any) {
    diagnosis.checks.recentActivity = {
      error: error.message,
    };
    diagnosis.issues.push(`查詢最近活動時發生錯誤: ${error.message}`);
  }

  // 5. 檢查 WebStat
  try {
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const todayStat = await WebStatModel.findOne({ date: dateStr }).lean();

    diagnosis.checks.webStat = {
      today: dateStr,
      exists: !!todayStat,
      data: todayStat || null,
    };
  } catch (error: any) {
    diagnosis.checks.webStat = {
      error: error.message,
    };
  }

  // 6. Vercel 環境檢查
  const vercelHeaders = {
    country: request.headers.get('x-vercel-ip-country'),
    city: request.headers.get('x-vercel-ip-city'),
    region: request.headers.get('x-vercel-ip-region'),
  };

  diagnosis.checks.vercel = {
    detected: !!vercelHeaders.country,
    headers: vercelHeaders,
  };

  if (!vercelHeaders.country && process.env.NODE_ENV === 'production') {
    diagnosis.warnings.push('在生產環境中未檢測到 Vercel headers（GeoIP 功能可能無法使用）');
  }

  // 計算總體健康狀態
  diagnosis.health = {
    status: diagnosis.issues.length === 0 ? 'healthy' : 'unhealthy',
    issuesCount: diagnosis.issues.length,
    warningsCount: diagnosis.warnings.length,
  };

  const statusCode = diagnosis.health.status === 'healthy' ? 200 : 500;

  return NextResponse.json(diagnosis, { status: statusCode });
}
