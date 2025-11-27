/**
 * 測試時間持續時間格式功能
 * 測試 expireDuration 參數（X天Y小時Z分鐘格式）
 * 
 * 使用方法：
 * node scripts/test-duration-format.js [baseUrl]
 */

const BASE_URL = process.argv[2] || 'http://localhost:3000';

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

function logInfo(message) {
  log(`ℹ ${message}`, 'yellow');
}

// 測試案例
const testCases = [
  {
    name: '完整格式：1天2小時30分鐘',
    duration: '1天2小時30分鐘',
    expected: { days: 1, hours: 2, minutes: 30 },
  },
  {
    name: '只有小時和分鐘：2小時15分鐘',
    duration: '2小時15分鐘',
    expected: { days: 0, hours: 2, minutes: 15 },
  },
  {
    name: '只有分鐘：30分鐘',
    duration: '30分鐘',
    expected: { days: 0, hours: 0, minutes: 30 },
  },
  {
    name: '只有天數：3天',
    duration: '3天',
    expected: { days: 3, hours: 0, minutes: 0 },
  },
  {
    name: '只有小時：5小時',
    duration: '5小時',
    expected: { days: 0, hours: 5, minutes: 0 },
  },
  {
    name: '帶空格：1 天 2 小時 30 分鐘',
    duration: '1 天 2 小時 30 分鐘',
    expected: { days: 1, hours: 2, minutes: 30 },
  },
];

/**
 * 測試創建清單（使用 expireDuration）
 */
async function testCreateListWithDuration(durationStr, testName) {
  logTest(testName);
  logInfo(`使用時間格式: "${durationStr}"`);

  const testWebsiteList = [
    { title: '測試網站 1', url: 'https://www.google.com' },
    { title: '測試網站 2', url: 'https://github.com' },
  ];

  try {
    const response = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        websiteList: testWebsiteList,
        expireDuration: durationStr,
      }),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      const expireTime = new Date(data.data.expireTime);
      const now = new Date();
      const diffMinutes = Math.round((expireTime - now) / (1000 * 60));

      logSuccess('清單創建成功！');
      console.log(`  隨機 ID: ${data.data.randomId}`);
      console.log(`  過期時間: ${expireTime.toLocaleString('zh-TW')}`);
      console.log(`  剩餘時間: 約 ${diffMinutes} 分鐘`);
      return { success: true, randomId: data.data.randomId };
    } else {
      logError(`創建失敗: ${data.error || '未知錯誤'}`);
      return { success: false, error: data.error };
    }
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return { success: false, error: error.message };
  }
}

/**
 * 測試無效格式
 */
async function testInvalidFormat() {
  logTest('測試無效格式：abc123');
  logInfo('使用無效時間格式: "abc123"');

  const testWebsiteList = [
    { title: '測試網站', url: 'https://www.google.com' },
  ];

  try {
    const response = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        websiteList: testWebsiteList,
        expireDuration: 'abc123',
      }),
    });

    const data = await response.json();

    if (!response.ok && !data.success) {
      logSuccess('正確處理無效格式');
      console.log(`  錯誤訊息: ${data.error}`);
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
 * 主測試函數
 */
async function runTests() {
  logSection('時間持續時間格式測試');
  console.log(`測試目標: ${BASE_URL}\n`);

  const results = {
    total: 0,
    passed: 0,
    failed: 0,
  };

  // 測試各種有效格式
  for (const testCase of testCases) {
    results.total++;
    const result = await testCreateListWithDuration(testCase.duration, testCase.name);
    if (result.success) {
      results.passed++;
    } else {
      results.failed++;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  // 測試無效格式
  results.total++;
  const invalidResult = await testInvalidFormat();
  if (invalidResult) {
    results.passed++;
  } else {
    results.failed++;
  }

  // 顯示結果摘要
  logSection('測試結果摘要');
  console.log(`總測試數: ${results.total}`);
  log(`通過: ${results.passed}`, 'green');
  log(`失敗: ${results.failed}`, 'red');

  // 顯示支援的格式
  logSection('支援的時間格式');
  console.log(`
支援的格式範例：
  - "1天2小時30分鐘"  → 1天2小時30分鐘後過期
  - "2小時15分鐘"     → 2小時15分鐘後過期
  - "30分鐘"          → 30分鐘後過期
  - "3天"             → 3天後過期
  - "5小時"           → 5小時後過期
  - "1 天 2 小時 30 分鐘" → 支援空格（會自動移除）

注意：
  - 可以只指定部分單位（例如：只有"30分鐘"）
  - 順序不固定，但建議使用：天 → 小時 → 分鐘
  - 支援繁體中文和簡體中文
  `);
}

// 執行測試
runTests().catch((error) => {
  logError(`測試執行失敗: ${error.message}`);
  console.error(error);
  process.exit(1);
});

