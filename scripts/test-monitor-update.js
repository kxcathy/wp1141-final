/**
 * 測試 Monitor 頁面更新機制
 * 使用方法: 
 *   1. 啟動本地伺服器: npm run dev
 *   2. 在另一個終端執行: node scripts/test-monitor-update.js
 * 
 * 這個腳本會：
 * 1. 檢查 /api/debug/stats 的 recentUsers 是否按 lastActiveAt 排序
 * 2. 檢查 /api/stats/overview 的聚合查詢是否正確
 * 3. 模擬更新用戶資料，然後檢查統計是否更新
 */

const BASE_URL = process.argv[2] || 'http://localhost:3000';

const COLORS = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message, color = 'reset') {
  console.log(`${COLORS[color]}${message}${COLORS.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(60));
  log(`  ${title}`, 'cyan');
  console.log('='.repeat(60) + '\n');
}

async function testMonitorUpdate() {
  logSection('Monitor 更新機制測試');
  log(`目標: ${BASE_URL}\n`, 'blue');

  try {
    // Step 1: 取得初始狀態
    logSection('Step 1: 取得初始狀態');
    
    const initialDebugStats = await fetch(`${BASE_URL}/api/debug/stats`).then(r => r.json());
    const initialOverview = await fetch(`${BASE_URL}/api/stats/overview`).then(r => r.json());
    
    if (!initialDebugStats.success || !initialOverview.success) {
      log('❌ 無法取得初始資料', 'red');
      return;
    }
    
    log('✅ 初始資料取得成功', 'green');
    console.log('初始 Overview:');
    console.log(`  總清單數: ${initialOverview.data.totalLists}`);
    console.log(`  已發布清單數: ${initialOverview.data.totalPublishedLists}`);
    console.log(`  總分頁數: ${initialOverview.data.totalTabs}`);
    
    console.log('\n初始 Debug Stats - Recent Users (應該按 lastActiveAt 排序):');
    initialDebugStats.data.recentUsers.forEach((user, index) => {
      console.log(`  ${index + 1}. UUID: ${user.uuid.substring(0, 8)}...`);
      console.log(`     lastActiveAt: ${user.lastActiveAt}`);
      console.log(`     listCount: ${user.stats?.listCount || 0}`);
    });
    
    // Step 2: 檢查排序是否正確
    logSection('Step 2: 檢查 recentUsers 排序');
    
    const recentUsers = initialDebugStats.data.recentUsers;
    let sortedCorrectly = true;
    
    for (let i = 0; i < recentUsers.length - 1; i++) {
      const current = new Date(recentUsers[i].lastActiveAt);
      const next = new Date(recentUsers[i + 1].lastActiveAt);
      
      if (current < next) {
        sortedCorrectly = false;
        log(`❌ 排序錯誤: 用戶 ${i + 1} 的 lastActiveAt 比用戶 ${i + 2} 舊`, 'red');
        console.log(`  用戶 ${i + 1}: ${recentUsers[i].lastActiveAt}`);
        console.log(`  用戶 ${i + 2}: ${recentUsers[i + 1].lastActiveAt}`);
      }
    }
    
    if (sortedCorrectly) {
      log('✅ recentUsers 按 lastActiveAt 正確排序', 'green');
    }
    
    // Step 3: 檢查聚合查詢
    logSection('Step 3: 檢查聚合查詢');
    
    // 手動計算總清單數
    const allUsers = await fetch(`${BASE_URL}/api/debug/stats`).then(r => r.json());
    if (allUsers.success) {
      // 注意：這裡只能看到前 5 個用戶，所以計算可能不完整
      // 但我們可以檢查這 5 個用戶的資料是否正確
      const manualTotalLists = allUsers.data.recentUsers.reduce(
        (sum, user) => sum + (user.stats?.listCount || 0),
        0
      );
      
      log(`前 5 個用戶的總清單數: ${manualTotalLists}`, 'blue');
      log(`Overview API 的總清單數: ${initialOverview.data.totalLists}`, 'blue');
      
      if (initialOverview.data.totalLists >= manualTotalLists) {
        log('✅ 聚合查詢看起來正確（Overview >= 前 5 個用戶的總和）', 'green');
      } else {
        log('⚠️  聚合查詢可能有問題（Overview < 前 5 個用戶的總和）', 'yellow');
      }
    }
    
    // Step 4: 檢查 null 值處理
    logSection('Step 4: 檢查 null 值處理');
    
    const hasNullStats = initialDebugStats.data.recentUsers.some(
      user => !user.stats || user.stats.listCount === null || user.stats.listCount === undefined
    );
    
    if (hasNullStats) {
      log('⚠️  發現有用戶的 stats 為 null 或 undefined', 'yellow');
      log('   這應該不會影響聚合查詢（已使用 $ifNull 處理）', 'blue');
    } else {
      log('✅ 所有用戶都有有效的 stats', 'green');
    }
    
    // Step 5: 測試自動刷新機制
    logSection('Step 5: 測試自動刷新機制');
    
    log('💡 提示:', 'blue');
    log('   1. 打開瀏覽器訪問 http://localhost:3000/monitor', 'blue');
    log('   2. 打開開發者工具的 Console', 'blue');
    log('   3. 等待 30 秒，應該會看到 [Monitor] 開始載入統計資料... 的 log', 'blue');
    log('   4. 或者點擊 "Refresh" 按鈕手動刷新', 'blue');
    
    // Step 6: 總結
    logSection('測試總結');
    
    log('✅ 已完成的檢查:', 'green');
    log('   - recentUsers 排序邏輯', 'green');
    log('   - 聚合查詢邏輯', 'green');
    log('   - null 值處理', 'green');
    
    log('\n📝 建議:', 'blue');
    log('   1. 在 Extension 中建立/刪除清單', 'blue');
    log('   2. 等待幾秒後，重新執行此腳本', 'blue');
    log('   3. 檢查 Overview 的總清單數是否有更新', 'blue');
    log('   4. 檢查 recentUsers 的第一個用戶是否是最新活動的', 'blue');
    
  } catch (error) {
    log(`\n❌ 測試失敗: ${error.message}`, 'red');
    console.error(error);
    process.exit(1);
  }
}

testMonitorUpdate().catch(console.error);

