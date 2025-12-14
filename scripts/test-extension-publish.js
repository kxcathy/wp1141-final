/**
 * 測試 Extension 發布清單流程
 * 模擬 Extension 發布清單到資料庫的完整流程
 * 
 * 使用方法：
 * node scripts/test-extension-publish.js [baseUrl]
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

function logSuccess(message) {
  log(`✓ ${message}`, 'green');
}

function logError(message) {
  log(`✗ ${message}`, 'red');
}

function logInfo(message) {
  log(`ℹ ${message}`, 'blue');
}

function logStep(step, message) {
  log(`\n[步驟 ${step}] ${message}`, 'yellow');
}

/**
 * 模擬 Extension 發布清單
 */
async function simulateExtensionPublish() {
  logSection('模擬 Extension 發布清單流程');
  logInfo(`API 端點: ${BASE_URL}\n`);

  // 模擬 Extension 中的清單資料
  const mockExtensionList = {
    id: 'ext-list-' + Date.now(),
    name: '測試清單 ' + new Date().toLocaleString('zh-TW'),
    tabs: [
      { id: 1, title: 'Google', url: 'https://www.google.com', pinned: false },
      { id: 2, title: 'GitHub', url: 'https://github.com', pinned: false },
      { id: 3, title: 'MDN Web Docs', url: 'https://developer.mozilla.org', pinned: false },
    ]
  };

  logStep(1, '準備清單資料（模擬 Extension 中的清單）');
  console.log(`  清單名稱: ${mockExtensionList.name}`);
  console.log(`  分頁數量: ${mockExtensionList.tabs.length}`);
  mockExtensionList.tabs.forEach((tab, index) => {
    console.log(`    ${index + 1}. ${tab.title} - ${tab.url}`);
  });

  // 轉換為 API 格式（模擬 Extension 的 publishListFor 函數）
  logStep(2, '轉換為 API 格式');
  const websiteList = mockExtensionList.tabs
    .filter((tab) => tab.url)
    .map((tab) => ({
      title: tab.title || '未命名分頁',
      url: tab.url,
    }));

  const payload = {
    websiteList,
    expireDays: 7, // 預設 7 天
    // 可選：customId: 'test-list-123'
  };

  console.log(`  轉換後的網站列表: ${websiteList.length} 個`);
  console.log(`  過期時間: ${payload.expireDays} 天`);

  // 呼叫 API（模擬 Extension 的 fetch 請求）
  logStep(3, '呼叫 API 發布清單');
  logInfo('模擬 Extension 的 fetch 請求...');

  try {
    const response = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const responseText = await response.text();
    let result;
    if (response.headers.get('content-type')?.includes('application/json')) {
      result = JSON.parse(responseText);
    }

    if (!response.ok) {
      const message = result?.error || responseText || '發布失敗';
      throw new Error(message);
    }

    if (!result?.success) {
      throw new Error(result?.error || '發布失敗');
    }

    logSuccess('清單發布成功！');
    console.log(`  隨機 ID: ${result.data.randomId}`);
    if (result.data.customId) {
      console.log(`  自訂 ID: ${result.data.customId}`);
    }
    console.log(`  分享網址: ${result.data.url}`);
    console.log(`  過期時間: ${new Date(result.data.expireTime).toLocaleString('zh-TW')}`);

    return {
      success: true,
      randomId: result.data.randomId,
      shareUrl: result.data.url,
      data: result.data,
    };
  } catch (error) {
    logError(`發布失敗: ${error.message}`);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * 驗證清單是否正確存到資料庫
 */
async function verifyListInDatabase(randomId) {
  logStep(4, '驗證清單是否正確存到資料庫');
  
  try {
    const response = await fetch(`${BASE_URL}/api/lists/${randomId}`);
    const data = await response.json();

    if (!response.ok || !data.success) {
      logError(`無法取得清單: ${data.error || '未知錯誤'}`);
      return false;
    }

    logSuccess('清單已成功存到資料庫！');
    console.log('\n資料庫中的清單資訊：');
    console.log(`  隨機 ID: ${data.data.randomId}`);
    if (data.data.customId) {
      console.log(`  自訂 ID: ${data.data.customId}`);
    }
    console.log(`  分享網址: ${data.data.url}`);
    console.log(`  網站數量: ${data.data.websiteList.length}`);
    console.log(`  過期時間: ${new Date(data.data.expireTime).toLocaleString('zh-TW')}`);
    console.log(`  建立時間: ${new Date(data.data.createdAt).toLocaleString('zh-TW')}`);

    // 驗證網站列表
    console.log('\n網站列表：');
    data.data.websiteList.forEach((item, index) => {
      console.log(`  ${index + 1}. ${item.title}`);
      console.log(`     ${item.url}`);
    });

    return true;
  } catch (error) {
    logError(`驗證失敗: ${error.message}`);
    return false;
  }
}

/**
 * 測試查看頁面
 */
async function testViewPage(randomId) {
  logStep(5, '測試查看頁面是否正常');
  
  const viewUrl = `${BASE_URL}/pages/${randomId}`;
  logInfo(`查看頁面網址: ${viewUrl}`);
  
  try {
    const response = await fetch(viewUrl);
    const html = await response.text();

    if (response.ok) {
      // 簡單檢查 HTML 內容
      if (html.includes('分享清單') || html.includes('網站列表')) {
        logSuccess('查看頁面正常運作！');
        console.log(`  可以在瀏覽器中訪問: ${viewUrl}`);
        return true;
      } else {
        logWarning('查看頁面返回的內容可能不正確');
        return false;
      }
    } else {
      logError(`查看頁面返回錯誤: ${response.status}`);
      return false;
    }
  } catch (error) {
    logError(`無法訪問查看頁面: ${error.message}`);
    return false;
  }
}

/**
 * 主測試函數
 */
async function runTest() {
  logSection('Extension 發布清單完整測試');
  console.log(`測試目標: ${BASE_URL}\n`);

  const results = {
    publish: false,
    verify: false,
    viewPage: false,
  };

  // 步驟 1-3: 模擬發布
  const publishResult = await simulateExtensionPublish();
  results.publish = publishResult.success;

  if (!publishResult.success) {
    logError('\n發布失敗，無法繼續測試');
    return results;
  }

  // 步驟 4: 驗證資料庫
  results.verify = await verifyListInDatabase(publishResult.randomId);

  // 步驟 5: 測試查看頁面
  results.viewPage = await testViewPage(publishResult.randomId);

  // 顯示測試結果摘要
  logSection('測試結果摘要');
  console.log(`發布清單: ${results.publish ? '✓ 成功' : '✗ 失敗'}`);
  console.log(`資料庫驗證: ${results.verify ? '✓ 成功' : '✗ 失敗'}`);
  console.log(`查看頁面: ${results.viewPage ? '✓ 成功' : '✗ 失敗'}`);

  if (results.publish && results.verify) {
    logSuccess('\n✓ Extension 發布功能正常運作！');
    logSuccess('✓ 資料已成功存到資料庫！');
    console.log(`\n分享網址: ${publishResult.shareUrl}`);
    console.log(`可以在瀏覽器中訪問查看清單內容`);
  } else {
    logError('\n✗ 測試失敗，請檢查錯誤訊息');
  }

  return results;
}

// 執行測試
runTest().catch((error) => {
  logError(`測試執行失敗: ${error.message}`);
  console.error(error);
  process.exit(1);
});



