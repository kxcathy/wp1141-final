/**
 * 測試追蹤 API 的腳本
 * 使用方法: node scripts/test-tracking-api.js [baseUrl]
 * 例如: node scripts/test-tracking-api.js http://localhost:3000
 */

const BASE_URL = process.argv[2] || 'http://localhost:3000';

async function testAPI() {
  console.log(`\n🧪 開始測試追蹤 API (${BASE_URL})\n`);

  // 生成測試 UUID
  const testUuid = `test-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  console.log(`📝 測試 UUID: ${testUuid}\n`);

  // 測試 1: Install API
  console.log('1️⃣  測試 Install API...');
  try {
    const installResponse = await fetch(`${BASE_URL}/api/track/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid: testUuid }),
    });
    const installData = await installResponse.json();
    if (installData.success) {
      console.log('   ✅ Install API 成功');
      console.log(`   📊 資料:`, JSON.stringify(installData.data, null, 2));
    } else {
      console.log('   ❌ Install API 失敗:', installData.error);
    }
  } catch (error) {
    console.log('   ❌ Install API 錯誤:', error.message);
  }

  console.log('');

  // 測試 2: Active API
  console.log('2️⃣  測試 Active API...');
  try {
    const activeResponse = await fetch(`${BASE_URL}/api/track/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uuid: testUuid,
        stats: {
          listCount: 5,
          publishedCount: 2,
          tabCount: 15,
        },
        meta: {
          platform: 'mac',
          topDomains: {
            'youtube.com': 5,
            'github.com': 3,
            'stackoverflow.com': 2,
          },
        },
      }),
    });
    const activeData = await activeResponse.json();
    if (activeData.success) {
      console.log('   ✅ Active API 成功');
      console.log(`   📊 資料:`, JSON.stringify(activeData.data, null, 2));
    } else {
      console.log('   ❌ Active API 失敗:', activeData.error);
    }
  } catch (error) {
    console.log('   ❌ Active API 錯誤:', error.message);
  }

  console.log('');

  // 測試 3: Pageview API
  console.log('3️⃣  測試 Pageview API...');
  try {
    const pageviewResponse = await fetch(`${BASE_URL}/api/track/pageview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const pageviewData = await pageviewResponse.json();
    if (pageviewData.success) {
      console.log('   ✅ Pageview API 成功');
      console.log(`   📊 資料:`, JSON.stringify(pageviewData.data, null, 2));
    } else {
      console.log('   ❌ Pageview API 失敗:', pageviewData.error);
    }
  } catch (error) {
    console.log('   ❌ Pageview API 錯誤:', error.message);
  }

  console.log('');

  // 測試 4: 驗證錯誤處理 - 無 UUID
  console.log('4️⃣  測試錯誤處理 (無 UUID)...');
  try {
    const errorResponse = await fetch(`${BASE_URL}/api/track/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const errorData = await errorResponse.json();
    if (!errorData.success && errorResponse.status === 400) {
      console.log('   ✅ 錯誤處理正確 (返回 400)');
    } else {
      console.log('   ⚠️  錯誤處理可能不正確');
    }
  } catch (error) {
    console.log('   ❌ 錯誤處理測試失敗:', error.message);
  }

  console.log('\n✨ 測試完成！\n');
}

// 執行測試
testAPI().catch(console.error);
