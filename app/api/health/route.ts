import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

/**
 * Health Check API - 檢查系統健康狀態
 * 訪問: GET /api/health
 * 
 * 檢查項目：
 * 1. MongoDB 連接
 * 2. 環境變數
 * 3. API 端點可訪問性
 * 4. 資料庫讀寫能力
 */
export async function GET(request: NextRequest) {
  const startTime = Date.now();
  const checks: Record<string, any> = {
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'unknown',
    status: 'healthy',
    checks: {},
  };

  // 1. 檢查環境變數
  const isProduction = process.env.NODE_ENV === 'production';
  const envCheck = {
    MONGODB_URI: !!process.env.MONGODB_URI,
    NEXT_PUBLIC_APP_URL: !!process.env.NEXT_PUBLIC_APP_URL,
    // TELEMETRY_API_BASE 只在 Extension 中使用，API 端不需要
    // 在本地環境下是可選的
    TELEMETRY_API_BASE: !!process.env.TELEMETRY_API_BASE,
  };
  
  // 必需環境變數（本地和生產都需要）
  const requiredVars = ['MONGODB_URI'];
  // 生產環境建議的環境變數
  const recommendedVars = isProduction 
    ? ['MONGODB_URI', 'NEXT_PUBLIC_APP_URL']
    : ['MONGODB_URI'];
  
  const hasRequired = requiredVars.every(key => envCheck[key as keyof typeof envCheck]);
  const hasRecommended = recommendedVars.every(key => envCheck[key as keyof typeof envCheck]);
  
  checks.checks.environment = {
    status: hasRequired 
      ? (hasRecommended ? 'ok' : 'warning')
      : 'error',
    details: envCheck,
    note: isProduction 
      ? 'TELEMETRY_API_BASE 只在 Extension 中使用，API 端不需要'
      : '本地環境：TELEMETRY_API_BASE 是可選的（Extension 中硬編碼 URL）',
  };

  // 2. 檢查 MongoDB 連接
  let dbConnected = false;
  let dbReadWrite = false;
  try {
    await connectDB();
    dbConnected = true;
    checks.checks.database = {
      status: 'ok',
      connected: true,
    };

    // 測試讀寫能力
    try {
      const testCount = await UserActivityModel.countDocuments({});
      const testWebStatCount = await WebStatModel.countDocuments({});
      dbReadWrite = true;
      checks.checks.database.readWrite = 'ok';
      checks.checks.database.userActivityCount = testCount;
      checks.checks.database.webStatCount = testWebStatCount;
    } catch (error: any) {
      checks.checks.database.readWrite = 'error';
      checks.checks.database.readWriteError = error.message;
    }
  } catch (error: any) {
    checks.checks.database = {
      status: 'error',
      connected: false,
      error: error.message,
    };
    checks.status = 'unhealthy';
  }

  // 3. 檢查 Vercel headers (如果有的話)
  const vercelHeaders = {
    country: request.headers.get('x-vercel-ip-country'),
    city: request.headers.get('x-vercel-ip-city'),
    region: request.headers.get('x-vercel-ip-region'),
  };
  checks.checks.vercel = {
    status: vercelHeaders.country ? 'ok' : 'not-vercel',
    headers: vercelHeaders,
  };

  // 4. 檢查最近活動
  try {
    const recentActivity = await UserActivityModel.findOne({})
      .sort({ lastActiveAt: -1 })
      .lean();
    checks.checks.recentActivity = {
      status: recentActivity ? 'ok' : 'no-data',
      lastActiveAt: recentActivity?.lastActiveAt || null,
    };
  } catch (error: any) {
    checks.checks.recentActivity = {
      status: 'error',
      error: error.message,
    };
  }

  // 計算總體狀態
  const allChecks = Object.values(checks.checks);
  const hasErrors = allChecks.some((check: any) => check.status === 'error');
  const hasWarnings = allChecks.some((check: any) => check.status === 'warning');

  // 如果環境變數檢查是 warning 但其他都正常，在本地環境下可以視為 healthy
  const envWarningOnly = checks.checks.environment?.status === 'warning' && 
                         !hasErrors && 
                         allChecks.filter((c: any) => c !== checks.checks.environment)
                                   .every((c: any) => c.status === 'ok');

  if (hasErrors) {
    checks.status = 'unhealthy';
  } else if (hasWarnings && !envWarningOnly) {
    checks.status = 'degraded';
  } else if (envWarningOnly && !isProduction) {
    // 本地環境下，只有環境變數警告且其他都正常時，視為 healthy
    checks.status = 'healthy';
    checks.checks.environment.status = 'ok';
    checks.checks.environment.note += '（本地環境下可忽略）';
  }

  checks.responseTime = `${Date.now() - startTime}ms`;

  const statusCode = checks.status === 'healthy' ? 200 : checks.status === 'degraded' ? 200 : 503;

  return NextResponse.json(checks, { status: statusCode });
}
