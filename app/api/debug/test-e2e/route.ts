import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

/**
 * E2E Test API - 端到端測試完整的 telemetry 流程
 * 訪問: POST /api/debug/test-e2e
 * 
 * 測試流程：
 * 1. 模擬 install 請求
 * 2. 模擬 active heartbeat 請求
 * 3. 模擬 pageview 請求
 * 4. 驗證資料是否正確寫入
 */
export async function POST(request: NextRequest) {
  const testResults: Record<string, any> = {
    timestamp: new Date().toISOString(),
    overall: 'pending',
    tests: {},
    summary: {},
  };

  try {
    await connectDB();

    const testUuid = `e2e-test-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    console.log('[E2E Test] 開始測試，UUID:', testUuid);

    // 測試 1: Install
    try {
      const beforeInstall = await UserActivityModel.countDocuments({ uuid: testUuid });
      
      const installUser = new UserActivityModel({
        uuid: testUuid,
        installedAt: new Date(),
        lastActiveAt: new Date(),
        geo: {
          country: request.headers.get('x-vercel-ip-country') || 'Test',
          city: request.headers.get('x-vercel-ip-city') || 'Test',
        },
        stats: {
          listCount: 0,
          publishedCount: 0,
          tabCount: 0,
        },
      });

      await installUser.save();
      const afterInstall = await UserActivityModel.countDocuments({ uuid: testUuid });

      testResults.tests.install = {
        status: afterInstall > beforeInstall ? 'passed' : 'failed',
        before: beforeInstall,
        after: afterInstall,
        user: {
          uuid: installUser.uuid,
          installedAt: installUser.installedAt,
          geo: installUser.geo,
        },
      };
    } catch (error: any) {
      testResults.tests.install = {
        status: 'error',
        error: error.message,
      };
    }

    // 測試 2: Active Heartbeat
    try {
      const user = await UserActivityModel.findOne({ uuid: testUuid });
      if (!user) {
        testResults.tests.active = {
          status: 'skipped',
          reason: 'User not found (install test may have failed)',
        };
      } else {
        const oldLastActive = user.lastActiveAt;
        const oldStats = { ...user.stats };

        user.lastActiveAt = new Date();
        user.stats = {
          listCount: 5,
          publishedCount: 2,
          tabCount: 15,
        };
        user.meta = {
          platform: 'test',
          topDomains: {
            'test.com': 5,
            'example.com': 3,
          },
        };

        await user.save();

        const updated = await UserActivityModel.findOne({ uuid: testUuid }).lean();

        testResults.tests.active = {
          status: updated && 
                  updated.lastActiveAt > oldLastActive &&
                  updated.stats?.listCount === 5 ? 'passed' : 'failed',
          before: {
            lastActiveAt: oldLastActive,
            stats: oldStats,
          },
          after: {
            lastActiveAt: updated?.lastActiveAt,
            stats: updated?.stats,
            meta: updated?.meta,
          },
        };
      }
    } catch (error: any) {
      testResults.tests.active = {
        status: 'error',
        error: error.message,
      };
    }

    // 測試 3: Pageview
    try {
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      
      const beforePageview = await WebStatModel.findOne({ date: dateStr }).lean();
      const beforeCount = beforePageview?.pageViews || 0;

      await WebStatModel.findOneAndUpdate(
        { date: dateStr },
        {
          $inc: { pageViews: 1, visitors: 1 },
        },
        { upsert: true, new: true }
      );

      const afterPageview = await WebStatModel.findOne({ date: dateStr }).lean();
      const afterCount = afterPageview?.pageViews || 0;

      testResults.tests.pageview = {
        status: afterCount > beforeCount ? 'passed' : 'failed',
        before: beforeCount,
        after: afterCount,
        date: dateStr,
      };
    } catch (error: any) {
      testResults.tests.pageview = {
        status: 'error',
        error: error.message,
      };
    }

    // 測試 4: 資料驗證
    try {
      const finalUser = await UserActivityModel.findOne({ uuid: testUuid }).lean();
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const finalWebStat = await WebStatModel.findOne({ date: dateStr }).lean();

      testResults.tests.verification = {
        status: finalUser && finalWebStat ? 'passed' : 'failed',
        userExists: !!finalUser,
        webStatExists: !!finalWebStat,
        userData: finalUser ? {
          uuid: finalUser.uuid,
          stats: finalUser.stats,
          lastActiveAt: finalUser.lastActiveAt,
        } : null,
        webStatData: finalWebStat ? {
          date: finalWebStat.date,
          pageViews: finalWebStat.pageViews,
        } : null,
      };
    } catch (error: any) {
      testResults.tests.verification = {
        status: 'error',
        error: error.message,
      };
    }

    // 清理測試資料
    try {
      await UserActivityModel.deleteOne({ uuid: testUuid });
      testResults.cleanup = {
        status: 'completed',
        message: 'Test data cleaned up',
      };
    } catch (error: any) {
      testResults.cleanup = {
        status: 'warning',
        error: error.message,
      };
    }

    // 計算總體狀態
    const testStatuses = Object.values(testResults.tests).map((t: any) => t.status);
    const passed = testStatuses.filter((s: string) => s === 'passed').length;
    const failed = testStatuses.filter((s: string) => s === 'failed' || s === 'error').length;
    const skipped = testStatuses.filter((s: string) => s === 'skipped').length;

    testResults.summary = {
      total: testStatuses.length,
      passed,
      failed,
      skipped,
    };

    testResults.overall = failed === 0 ? 'passed' : 'failed';

    const statusCode = testResults.overall === 'passed' ? 200 : 500;

    return NextResponse.json(testResults, { status: statusCode });
  } catch (error: any) {
    testResults.overall = 'error';
    testResults.error = error.message;
    testResults.stack = process.env.NODE_ENV === 'development' ? error.stack : undefined;

    return NextResponse.json(testResults, { status: 500 });
  }
}
