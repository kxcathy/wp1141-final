/**
 * API 測試腳本
 * 用於測試所有分享清單相關的 API endpoints
 * 
 * 使用方法：
 * node scripts/test-api.js [baseUrl]
 * 
 * 範例：
 * node scripts/test-api.js http://localhost:3000
 * node scripts/test-api.js https://your-app.vercel.app
 */

const BASE_URL = process.argv[2] || 'http://localhost:3000';

// 測試資料
const TEST_WEBSITE_LIST = [
  { title: 'Google', url: 'https://www.google.com' },
  { title: 'GitHub', url: 'https://github.com' },
  { title: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
];

// 顏色輸出
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(60));
  log(title, 'cyan');
  console.log('='.repeat(60));
}

function logTest(name) {
  log(`\n[測試] ${name}`, 'blue');
}

function logSuccess(message) {
  log(`✓ ${message}`, 'green');
}

function logError(message) {
  log(`✗ ${message}`, 'red');
}

function logWarning(message) {
  log(`⚠ ${message}`, 'yellow');
}

// 儲存測試結果
let testResults = {
  createdListId: null,
  createdRandomId: null,
  createdCustomId: null,
};

/**
 * 測試 1: 創建清單（只有 randomId）
 */
async function testCreateList() {
  logTest('創建清單（只有 randomId）');
  
  try {
    const response = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        websiteList: TEST_WEBSITE_LIST,
        expireDays: 7,
      }),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      testResults.createdListId = data.data.randomId;
      testResults.createdRandomId = data.data.randomId;
      logSuccess('清單創建成功');
      console.log('  隨機 ID:', data.data.randomId);
      console.log('  分享網址:', data.data.url);
      console.log('  過期時間:', new Date(data.data.expireTime).toLocaleString('zh-TW'));
      return true;
    } else {
      logError(`創建失敗: ${data.error || '未知錯誤'}`);
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 2: 創建清單（包含自訂 ID）
 */
async function testCreateListWithCustomId() {
  logTest('創建清單（包含自訂 ID）');
  
  const customId = `test-${Date.now()}`;
  
  try {
    const response = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        websiteList: TEST_WEBSITE_LIST,
        customId: customId,
        expireDays: 7,
      }),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      testResults.createdCustomId = customId;
      logSuccess('清單創建成功（含自訂 ID）');
      console.log('  隨機 ID:', data.data.randomId);
      console.log('  自訂 ID:', data.data.customId);
      console.log('  分享網址:', data.data.url);
      return true;
    } else {
      logError(`創建失敗: ${data.error || '未知錯誤'}`);
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 3: 使用 randomId 取得清單
 */
async function testGetListByRandomId() {
  logTest('使用 randomId 取得清單');
  
  if (!testResults.createdRandomId) {
    logWarning('跳過：沒有可用的 randomId');
    return false;
  }

  try {
    const response = await fetch(`${BASE_URL}/api/lists/${testResults.createdRandomId}`);
    const data = await response.json();

    if (response.ok && data.success) {
      logSuccess('取得清單成功');
      console.log('  清單 ID:', data.data.randomId);
      console.log('  網站數量:', data.data.websiteList.length);
      console.log('  過期時間:', new Date(data.data.expireTime).toLocaleString('zh-TW'));
      return true;
    } else {
      logError(`取得失敗: ${data.error || '未知錯誤'}`);
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 4: 使用 customId 取得清單
 */
async function testGetListByCustomId() {
  logTest('使用 customId 取得清單');
  
  if (!testResults.createdCustomId) {
    logWarning('跳過：沒有可用的 customId');
    return false;
  }

  try {
    const response = await fetch(`${BASE_URL}/api/lists/${testResults.createdCustomId}`);
    const data = await response.json();

    if (response.ok && data.success) {
      logSuccess('取得清單成功（使用 customId）');
      console.log('  隨機 ID:', data.data.randomId);
      console.log('  自訂 ID:', data.data.customId);
      console.log('  網站數量:', data.data.websiteList.length);
      return true;
    } else {
      logError(`取得失敗: ${data.error || '未知錯誤'}`);
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 5: 更新自訂 ID
 */
async function testUpdateCustomId() {
  logTest('更新自訂 ID');
  
  if (!testResults.createdRandomId) {
    logWarning('跳過：沒有可用的清單 ID');
    return false;
  }

  const newCustomId = `updated-${Date.now()}`;

  try {
    const response = await fetch(`${BASE_URL}/api/lists/${testResults.createdRandomId}/custom-id`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customId: newCustomId,
      }),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      logSuccess('自訂 ID 更新成功');
      console.log('  新的自訂 ID:', data.data.customId);
      testResults.createdCustomId = newCustomId;
      return true;
    } else {
      logError(`更新失敗: ${data.error || '未知錯誤'}`);
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 6: 更新清單內容
 */
async function testUpdateList() {
  logTest('更新清單內容');
  
  if (!testResults.createdRandomId) {
    logWarning('跳過：沒有可用的清單 ID');
    return false;
  }

  const updatedWebsiteList = [
    ...TEST_WEBSITE_LIST,
    { title: 'Vercel', url: 'https://vercel.com' },
    { title: 'Next.js', url: 'https://nextjs.org' },
  ];

  try {
    const response = await fetch(`${BASE_URL}/api/lists/${testResults.createdRandomId}/update`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        websiteList: updatedWebsiteList,
      }),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      logSuccess('清單內容更新成功');
      console.log('  更新後的網站數量:', data.data.websiteList.length);
      console.log('  更新時間:', new Date(data.data.updatedAt).toLocaleString('zh-TW'));
      return true;
    } else {
      logError(`更新失敗: ${data.error || '未知錯誤'}`);
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 7: 取得不存在的清單（錯誤處理）
 */
async function testGetNonExistentList() {
  logTest('取得不存在的清單（錯誤處理測試）');
  
  const fakeId = 'nonexistent-id-12345';

  try {
    const response = await fetch(`${BASE_URL}/api/lists/${fakeId}`);
    const data = await response.json();

    if (!response.ok && !data.success) {
      logSuccess('正確處理不存在的清單');
      console.log('  錯誤訊息:', data.error);
      return true;
    } else {
      logError('應該返回錯誤，但沒有');
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 8: 創建重複的自訂 ID（錯誤處理）
 */
async function testCreateDuplicateCustomId() {
  logTest('創建重複的自訂 ID（錯誤處理測試）');
  
  if (!testResults.createdCustomId) {
    logWarning('跳過：沒有可用的 customId');
    return false;
  }

  try {
    const response = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        websiteList: TEST_WEBSITE_LIST,
        customId: testResults.createdCustomId, // 使用已存在的 customId
        expireDays: 7,
      }),
    });

    const data = await response.json();

    if (!response.ok && !data.success) {
      logSuccess('正確處理重複的自訂 ID');
      console.log('  錯誤訊息:', data.error);
      return true;
    } else {
      logError('應該返回錯誤，但沒有');
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試 9: 清理過期清單（可選，需要認證）
 */
async function testCleanup() {
  logTest('清理過期清單');
  
  try {
    const response = await fetch(`${BASE_URL}/api/cleanup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // 如果有設定 CRON_SECRET，需要加上 Authorization header
        // 'Authorization': `Bearer ${process.env.CRON_SECRET}`,
      },
    });

    const data = await response.json();

    if (response.ok && data.success) {
      logSuccess('清理任務執行成功');
      console.log('  刪除的清單數量:', data.data.deletedCount);
      return true;
    } else if (response.status === 401) {
      logWarning('需要認證（這是正常的，如果設定了 CRON_SECRET）');
      return true;
    } else {
      logError(`清理失敗: ${data.error || '未知錯誤'}`);
      return false;
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return false;
  }
}

/**
 * 主測試函數
 */
async function runAllTests() {
  logSection('API 測試開始');
  console.log(`測試目標: ${BASE_URL}`);
  console.log(`開始時間: ${new Date().toLocaleString('zh-TW')}\n`);

  const results = {
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
  };

  const tests = [
    { name: '創建清單（只有 randomId）', fn: testCreateList },
    { name: '創建清單（包含自訂 ID）', fn: testCreateListWithCustomId },
    { name: '使用 randomId 取得清單', fn: testGetListByRandomId },
    { name: '使用 customId 取得清單', fn: testGetListByCustomId },
    { name: '更新自訂 ID', fn: testUpdateCustomId },
    { name: '更新清單內容', fn: testUpdateList },
    { name: '取得不存在的清單（錯誤處理）', fn: testGetNonExistentList },
    { name: '創建重複的自訂 ID（錯誤處理）', fn: testCreateDuplicateCustomId },
    { name: '清理過期清單', fn: testCleanup },
  ];

  for (const test of tests) {
    results.total++;
    const passed = await test.fn();
    if (passed === true) {
      results.passed++;
    } else if (passed === false) {
      results.failed++;
    } else {
      results.skipped++;
    }
    
    // 在測試之間稍作延遲
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  // 顯示測試結果摘要
  logSection('測試結果摘要');
  console.log(`總測試數: ${results.total}`);
  log(`通過: ${results.passed}`, 'green');
  log(`失敗: ${results.failed}`, 'red');
  log(`跳過: ${results.skipped}`, 'yellow');
  console.log(`\n結束時間: ${new Date().toLocaleString('zh-TW')}`);

  if (testResults.createdRandomId) {
    console.log(`\n測試創建的清單 ID: ${testResults.createdRandomId}`);
    console.log(`查看頁面: ${BASE_URL}/pages/${testResults.createdRandomId}`);
  }
  if (testResults.createdCustomId) {
    console.log(`測試創建的自訂 ID: ${testResults.createdCustomId}`);
    console.log(`使用自訂 ID 查看: ${BASE_URL}/pages/${testResults.createdCustomId}`);
  }

  // 返回退出碼
  process.exit(results.failed > 0 ? 1 : 0);
}

// 執行測試
runAllTests().catch((error) => {
  logError(`測試執行失敗: ${error.message}`);
  console.error(error);
  process.exit(1);
});

