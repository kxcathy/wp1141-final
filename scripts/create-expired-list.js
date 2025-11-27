/**
 * 創建即將過期的清單測試腳本
 * 用於測試清理過期清單功能
 * 
 * 使用方法：
 * node scripts/create-expired-list.js [baseUrl] [minutes|duration]
 * 
 * 範例：
 * node scripts/create-expired-list.js http://localhost:3000 5
 * node scripts/create-expired-list.js http://localhost:3000 1  (1分鐘後過期)
 * node scripts/create-expired-list.js http://localhost:3000 "5分鐘"
 * node scripts/create-expired-list.js http://localhost:3000 "1小時30分鐘"
 */

const BASE_URL = process.argv[2] || 'http://localhost:3000';
const EXPIRE_ARG = process.argv[3] || '5';

// 判斷是數字（分鐘）還是時間格式字串
let EXPIRE_MINUTES;
let EXPIRE_DURATION;

if (/^\d+$/.test(EXPIRE_ARG)) {
  // 純數字，視為分鐘
  EXPIRE_MINUTES = parseInt(EXPIRE_ARG);
} else {
  // 時間格式字串（例如："5分鐘"、"1小時30分鐘"）
  EXPIRE_DURATION = EXPIRE_ARG;
  // 嘗試解析以計算分鐘數（用於顯示）
  // 簡單解析：假設格式是 "X分鐘" 或 "X小時Y分鐘"
  const minutesMatch = EXPIRE_DURATION.match(/(\d+)[分]/);
  const hoursMatch = EXPIRE_DURATION.match(/(\d+)[小]?[時]/);
  const daysMatch = EXPIRE_DURATION.match(/(\d+)[天日]/);
  const minutes = minutesMatch ? parseInt(minutesMatch[1]) : 0;
  const hours = hoursMatch ? parseInt(hoursMatch[1]) : 0;
  const days = daysMatch ? parseInt(daysMatch[1]) : 0;
  EXPIRE_MINUTES = days * 24 * 60 + hours * 60 + minutes;
}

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

/**
 * 創建即將過期的清單
 */
async function createExpiredList() {
  logSection('創建即將過期的清單');
  logInfo(`目標伺服器: ${BASE_URL}`);
  if (EXPIRE_DURATION) {
    logInfo(`過期時間: ${EXPIRE_DURATION} 後（約 ${EXPIRE_MINUTES} 分鐘）\n`);
  } else {
    logInfo(`過期時間: ${EXPIRE_MINUTES} 分鐘後\n`);
  }

  const testWebsiteList = [
    { title: '測試網站 1', url: 'https://www.google.com' },
    { title: '測試網站 2', url: 'https://github.com' },
    { title: '測試網站 3', url: 'https://vercel.com' },
  ];

  // 計算過期時間（分鐘）
  const expireTime = new Date();
  expireTime.setMinutes(expireTime.getMinutes() + EXPIRE_MINUTES);

  logInfo(`當前時間: ${new Date().toLocaleString('zh-TW')}`);
  logInfo(`過期時間: ${expireTime.toLocaleString('zh-TW')}`);
  logInfo(`剩餘時間: ${EXPIRE_MINUTES} 分鐘\n`);

  try {
    log('正在創建清單...', 'blue');
    
    const requestBody = {
      websiteList: testWebsiteList,
    };

    // 使用時間格式或分鐘數
    if (EXPIRE_DURATION) {
      requestBody.expireDuration = EXPIRE_DURATION;
    } else {
      requestBody.expireMinutes = EXPIRE_MINUTES;
    }

    const createResponse = await fetch(`${BASE_URL}/api/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    const createData = await createResponse.json();

    if (!createResponse.ok || !createData.success) {
      logError(`創建失敗: ${createData.error || '未知錯誤'}`);
      return null;
    }

    const randomId = createData.data.randomId;
    const actualExpireTime = new Date(createData.data.expireTime);
    const now = new Date();
    const actualMinutes = Math.round((actualExpireTime - now) / (1000 * 60));

    logSuccess('清單創建成功！');
    console.log(`  隨機 ID: ${randomId}`);
    console.log(`  分享網址: ${createData.data.url}`);
    console.log(`  過期時間: ${actualExpireTime.toLocaleString('zh-TW')}`);
    console.log(`  實際剩餘時間: 約 ${actualMinutes} 分鐘`);

    return {
      randomId,
      url: createData.data.url,
      expireTime: actualExpireTime,
      remainingMinutes: actualMinutes,
    };
  } catch (error) {
    logError(`請求失敗: ${error.message}`);
    return null;
  }
}

/**
 * 主函數
 */
async function main() {
  const result = await createExpiredList();

  if (result) {
    logSection('測試步驟');
    console.log(`
1. 等待 ${result.remainingMinutes} 分鐘讓清單過期
2. 執行清理 API：
   curl -X POST ${BASE_URL}/api/cleanup
   或使用瀏覽器訪問：${BASE_URL}/api/cleanup
   或使用 GET 請求：${BASE_URL}/api/cleanup
3. 檢查清理結果（應該會顯示刪除的數量）
4. 嘗試訪問清單查看頁，應該顯示「找不到此清單」或「已過期」
    `);

    logSection('清單資訊');
    console.log(`隨機 ID: ${result.randomId}`);
    console.log(`查看頁面: ${result.url}`);
    console.log(`過期時間: ${result.expireTime.toLocaleString('zh-TW')}`);
    console.log(`剩餘時間: 約 ${result.remainingMinutes} 分鐘`);

    logSection('快速測試清理功能');
    logInfo('如果你想立即測試清理功能，可以：');
    console.log(`
1. 手動在資料庫中將此清單的 expireTime 設為過去時間
2. 然後執行清理 API
    `);
  }
}

// 執行
main().catch((error) => {
  logError(`執行失敗: ${error.message}`);
  console.error(error);
  process.exit(1);
});

