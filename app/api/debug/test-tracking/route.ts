import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import UserActivityModel from '@/lib/models/UserActivity';
import WebStatModel from '@/lib/models/WebStat';

/**
 * Debug API - 測試追蹤功能
 * 訪問: POST /api/debug/test-tracking
 * Body: { action: 'install' | 'active' | 'pageview' | 'seed-demo' }
 */
export async function POST(request: NextRequest) {
  try {
    console.log('[Debug API] 開始測試追蹤功能...');
    
    await connectDB();

    const body = await request.json();
    const { action } = body;

    if (!action || !['install', 'active', 'pageview', 'seed-demo'].includes(action)) {
      return NextResponse.json(
        {
          success: false,
          error: 'action 必須為 install, active, pageview 或 seed-demo',
        },
        { status: 400 }
      );
    }

    let result: any = {};

    if (action === 'install') {
      const testUuid = `debug-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      console.log('[Debug API] 測試 Install，UUID:', testUuid);

      const user = new UserActivityModel({
        uuid: testUuid,
        installedAt: new Date(),
        lastActiveAt: new Date(),
        geo: {
          country: 'TW',
          city: 'Taipei',
        },
        stats: {
          listCount: 0,
          publishedCount: 0,
          tabCount: 0,
        },
        meta: {
          platform: 'demo',
          topDomains: {
            'example.com': 1,
          },
        },
      });

      await user.save();
      result = { user, message: '測試安裝記錄已建立' };
    } else if (action === 'active') {
      // 找一個現有用戶或建立一個
      let user = await UserActivityModel.findOne({});
      if (!user) {
        const testUuid = `debug-${Date.now()}`;
        user = new UserActivityModel({
          uuid: testUuid,
          geo: { country: 'TW', city: 'Taipei' },
          stats: { listCount: 0, publishedCount: 0, tabCount: 0 },
        });
        await user.save();
      }

      console.log('[Debug API] 測試 Active，UUID:', user.uuid);

      user.lastActiveAt = new Date();
      user.stats = {
        listCount: (user.stats?.listCount || 0) + 1,
        publishedCount: user.stats?.publishedCount || 0,
        tabCount: (user.stats?.tabCount || 0) + 5,
      };
      await user.save();

      result = { user, message: '測試活動記錄已更新' };
    } else if (action === 'pageview') {
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      
      console.log('[Debug API] 測試 Pageview，日期:', dateStr);

      const webStat = await WebStatModel.findOneAndUpdate(
        { date: dateStr },
        {
          $inc: { pageViews: 1, visitors: 1 },
        },
        { upsert: true, new: true }
      );

      result = { webStat, message: '測試頁面瀏覽記錄已更新' };
    } else if (action === 'seed-demo') {
      console.log('[Debug API] 建立 demo 資料（多國用戶 + 網域 + 最近 7 天流量）');

      // 清掉舊的 demo 資料（避免無限累積）
      await UserActivityModel.deleteMany({ 'meta.platform': 'demo' });

      // 建立幾個不同國家的 demo 用戶
      const demoUsers = [
        {
          uuid: `demo-tw-${Date.now()}`,
          geo: { country: 'TW', city: 'Taipei', region: 'Taiwan' },
          stats: { listCount: 5, publishedCount: 2, tabCount: 40 },
          meta: {
            platform: 'demo',
            topDomains: {
              'youtube.com': 12,
              'github.com': 8,
              'stackoverflow.com': 5,
            },
          },
        },
        {
          uuid: `demo-us-${Date.now()}`,
          geo: { country: 'US', city: 'San Francisco', region: 'CA' },
          stats: { listCount: 8, publishedCount: 3, tabCount: 60 },
          meta: {
            platform: 'demo',
            topDomains: {
              'google.com': 15,
              'notion.so': 6,
              'twitter.com': 4,
            },
          },
        },
        {
          uuid: `demo-jp-${Date.now()}`,
          geo: { country: 'JP', city: 'Tokyo', region: 'Kanto' },
          stats: { listCount: 3, publishedCount: 1, tabCount: 25 },
          meta: {
            platform: 'demo',
            topDomains: {
              'yahoo.co.jp': 7,
              'github.com': 3,
              'qiita.com': 4,
            },
          },
        },
        {
          uuid: `demo-de-${Date.now()}`,
          geo: { country: 'DE', city: 'Berlin', region: 'Berlin' },
          stats: { listCount: 4, publishedCount: 1, tabCount: 30 },
          meta: {
            platform: 'demo',
            topDomains: {
              'wikipedia.org': 5,
              'spotify.com': 4,
              'github.com': 2,
            },
          },
        },
      ];

      await UserActivityModel.insertMany(demoUsers);

      // 建立最近 7 天的 WebStat demo 資料
      const today = new Date();
      const webStats = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date(today);
        date.setDate(date.getDate() - i);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;

        const visitors = 5 + Math.floor(Math.random() * 20);
        const pageViews = visitors * (1 + Math.floor(Math.random() * 3));

        webStats.push({
          updateOne: {
            filter: { date: dateStr },
            update: {
              $set: {
                date: dateStr,
                visitors,
                pageViews,
              },
            },
            upsert: true,
          },
        });
      }

      if (webStats.length > 0) {
        await WebStatModel.bulkWrite(webStats);
      }

      result = {
        usersCreated: demoUsers.length,
        daysSeeded: 7,
        message: '已建立 demo 用戶與最近 7 天的網站統計資料',
      };
    }

    return NextResponse.json(
      {
        success: true,
        action,
        data: result,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[Debug API] 測試追蹤功能錯誤:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '測試追蹤功能失敗',
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}
