/**
 * 檢查資料庫中的分享清單
 * 用於驗證 Extension 是否成功將資料發布到資料庫
 * 
 * 使用方法：
 * node scripts/check-database.js [baseUrl]
 * 
 * 範例：
 * node scripts/check-database.js http://localhost:3000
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

function logWarning(message) {
  log(`⚠ ${message}`, 'yellow');
}

/**
 * 檢查資料庫連接
 */
async function checkDatabaseConnection() {
  logSection('檢查資料庫連接');
  
  try {
    // 嘗試創建一個測試清單來驗證資料庫連接
    const testResponse = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        websiteList: [
          { title: '測試連接', url: 'https://example.com' }
        ],
        expireMinutes: 1, // 1分鐘後過期，方便清理
      }),
    });

    const testData = await testResponse.json();

    if (testResponse.ok && testData.success) {
      logSuccess('資料庫連接正常');
      logInfo(`測試清單 ID: ${testData.data.randomId}`);
      logInfo(`測試清單將在 1 分鐘後自動過期`);
      return { success: true, testId: testData.data.randomId };
    } else {
      logError(`資料庫連接失敗: ${testData.error || '未知錯誤'}`);
      return { success: false };
    }
  } catch (error) {
    logError(`無法連接到 API: ${error.message}`);
    logWarning('請確認：');
    logWarning('1. Next.js 應用程式正在運行（npm run dev）');
    logWarning('2. API URL 正確');
    logWarning('3. MongoDB 連接設定正確（.env.local）');
    return { success: false };
  }
}

/**
 * 嘗試取得一個已知的清單（如果有的話）
 */
async function getListById(listId) {
  try {
    const response = await fetch(`${BASE_URL}/api/lists/${listId}`);
    const data = await response.json();
    
    if (response.ok && data.success) {
      return data.data;
    }
    return null;
  } catch (error) {
    return null;
  }
}

/**
 * 顯示清單資訊
 */
function displayListInfo(list) {
  if (!list) return;
  
  console.log('\n清單資訊：');
  console.log(`  隨機 ID: ${list.randomId}`);
  if (list.customId) {
    console.log(`  自訂 ID: ${list.customId}`);
  }
  console.log(`  分享網址: ${list.url}`);
  console.log(`  網站數量: ${list.websiteList.length}`);
  console.log(`  過期時間: ${new Date(list.expireTime).toLocaleString('zh-TW')}`);
  console.log(`  建立時間: ${new Date(list.createdAt).toLocaleString('zh-TW')}`);
  
  // 檢查是否過期
  const now = new Date();
  const expireTime = new Date(list.expireTime);
  if (expireTime < now) {
    logWarning('此清單已過期');
  } else {
    const diff = expireTime - now;
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    logSuccess(`剩餘時間: ${days} 天 ${hours} 小時`);
  }
  
  console.log('\n網站列表：');
  list.websiteList.forEach((item, index) => {
    console.log(`  ${index + 1}. ${item.title}`);
    console.log(`     ${item.url}`);
  });
}

/**
 * 主函數
 */
async function main() {
  logSection('資料庫檢查工具');
  console.log(`API 端點: ${BASE_URL}\n`);

  // 1. 檢查資料庫連接
  const connectionCheck = await checkDatabaseConnection();
  
  if (!connectionCheck.success) {
    logError('\n無法連接到資料庫，請檢查設定後重試。');
    process.exit(1);
  }

  // 2. 如果有測試 ID，顯示測試清單資訊
  if (connectionCheck.testId) {
    logSection('測試清單資訊');
    const testList = await getListById(connectionCheck.testId);
    if (testList) {
      displayListInfo(testList);
    }
  }

  // 3. 提供使用說明
  logSection('如何驗證 Extension 資料');
  console.log(`
要驗證 Extension 是否成功將清單發布到資料庫：

1. 在 Extension 中：
   - 建立一個新清單
   - 點擊「發布清單」按鈕
   - 複製分享網址中的 randomId

2. 使用此腳本檢查：
   node scripts/check-database.js ${BASE_URL}
   
   然後手動輸入 randomId 來檢查清單是否存在

3. 或直接在瀏覽器中訪問：
   ${BASE_URL}/pages/{randomId}
   
   如果能看到清單內容，表示資料已成功存到資料庫

4. 檢查 Extension 發布狀態：
   - Extension 發布成功後會顯示分享網址
   - 如果顯示錯誤訊息，請檢查：
     * API URL 是否正確（目前: ${BASE_URL}/api/lists）
     * Next.js 應用程式是否運行
     * 瀏覽器控制台是否有錯誤訊息
  `);

  // 4. 互動式檢查（可選）
  if (process.stdin.isTTY) {
    logSection('互動式檢查');
    logInfo('你可以輸入一個 randomId 來檢查清單是否存在');
    logInfo('（按 Ctrl+C 退出）\n');
    
    // 注意：這需要額外的實作來處理互動式輸入
    // 這裡只是提供說明
    logWarning('互動式功能需要額外實作，目前請使用瀏覽器或手動測試');
  }

  logSection('檢查完成');
  logSuccess('資料庫連接正常，可以開始使用 Extension 發布清單');
}

// 執行
main().catch((error) => {
  logError(`執行失敗: ${error.message}`);
  console.error(error);
  process.exit(1);
});



