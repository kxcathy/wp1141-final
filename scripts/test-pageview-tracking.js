/**
 * 測試 Pageview 追蹤機制
 * 使用方法: node scripts/test-pageview-tracking.js [baseUrl]
 * 例如: node scripts/test-pageview-tracking.js http://localhost:3000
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

async function testPageviewTracking() {
  logSection('Pageview 追蹤測試');
  log(`目標: ${BASE_URL}\n`, 'blue');

  try {
    // 測試 1: 第一次請求（應該是新訪客）
    logSection('測試 1: 第一次請求（應該是新訪客）');
    
    const response1 = await fetch(`${BASE_URL}/api/track/pageview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Test-Bot/1.0',
      },
    });
    
    const data1 = await response1.json();
    console.log('Response:', JSON.stringify(data1, null, 2));
    
    if (data1.success) {
      log(`✅ Pageview 記錄成功`, 'green');
      log(`   PageViews: ${data1.data.pageViews}`, 'blue');
      log(`   Visitors: ${data1.data.visitors}`, 'blue');
      log(`   Is New Visitor: ${data1.data.isNewVisitor}`, data1.data.isNewVisitor ? 'green' : 'yellow');
      
      if (data1.data.isNewVisitor && data1.data.visitors === 1) {
        log('   ✅ 新訪客邏輯正確', 'green');
      } else {
        log('   ⚠️  新訪客邏輯可能有問題', 'yellow');
      }
    } else {
      log(`❌ Pageview 記錄失敗: ${data1.error}`, 'red');
      return;
    }

    // 測試 2: 第二次請求（同一個 User-Agent，不應該是新訪客）
    logSection('測試 2: 第二次請求（同一個 User-Agent）');
    
    const response2 = await fetch(`${BASE_URL}/api/track/pageview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Test-Bot/1.0', // 相同的 User-Agent
      },
    });
    
    const data2 = await response2.json();
    console.log('Response:', JSON.stringify(data2, null, 2));
    
    if (data2.success) {
      log(`✅ Pageview 記錄成功`, 'green');
      log(`   PageViews: ${data2.data.pageViews}`, 'blue');
      log(`   Visitors: ${data2.data.visitors}`, 'blue');
      log(`   Is New Visitor: ${data2.data.isNewVisitor}`, data2.data.isNewVisitor ? 'red' : 'green');
      
      if (!data2.data.isNewVisitor && data2.data.visitors === data1.data.visitors) {
        log('   ✅ 訪客去重邏輯正確（visitors 沒有增加）', 'green');
      } else {
        log('   ⚠️  訪客去重邏輯可能有問題（visitors 增加了）', 'yellow');
      }
      
      if (data2.data.pageViews === data1.data.pageViews + 1) {
        log('   ✅ PageViews 正確增加', 'green');
      } else {
        log(`   ⚠️  PageViews 增加異常（預期 ${data1.data.pageViews + 1}，實際 ${data2.data.pageViews}）`, 'yellow');
      }
    }

    // 測試 3: 不同的 User-Agent（應該是新訪客）
    logSection('測試 3: 不同的 User-Agent（應該是新訪客）');
    
    const response3 = await fetch(`${BASE_URL}/api/track/pageview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Different-Bot/2.0', // 不同的 User-Agent
      },
    });
    
    const data3 = await response3.json();
    console.log('Response:', JSON.stringify(data3, null, 2));
    
    if (data3.success) {
      log(`✅ Pageview 記錄成功`, 'green');
      log(`   PageViews: ${data3.data.pageViews}`, 'blue');
      log(`   Visitors: ${data3.data.visitors}`, 'blue');
      log(`   Is New Visitor: ${data3.data.isNewVisitor}`, data3.data.isNewVisitor ? 'green' : 'yellow');
      
      if (data3.data.isNewVisitor && data3.data.visitors === data2.data.visitors + 1) {
        log('   ✅ 新訪客邏輯正確（不同 User-Agent 被視為新訪客）', 'green');
      } else {
        log('   ⚠️  新訪客邏輯可能有問題', 'yellow');
      }
    }

    // 測試 4: 檢查今天的統計
    logSection('測試 4: 檢查今天的統計');
    
    const statsResponse = await fetch(`${BASE_URL}/api/track/pageview`);
    const stats = await statsResponse.json();
    
    if (stats.success) {
      console.log('今天的統計:', JSON.stringify(stats.data, null, 2));
      log(`✅ 今天的統計:`, 'green');
      log(`   PageViews: ${stats.data.pageViews}`, 'blue');
      log(`   Visitors: ${stats.data.visitors}`, 'blue');
      
      // 預期：3 次 pageviews，2 個 visitors（第一次和第三次是不同的 User-Agent）
      if (stats.data.pageViews === 3 && stats.data.visitors === 2) {
        log('   ✅ 統計正確（3 pageviews, 2 visitors）', 'green');
      } else {
        log(`   ⚠️  統計可能不正確（預期 3 pageviews, 2 visitors，實際 ${stats.data.pageViews} pageviews, ${stats.data.visitors} visitors）`, 'yellow');
      }
    }

    // 總結
    logSection('測試總結');
    log('✅ 測試完成', 'green');
    log('\n預期結果:', 'blue');
    log('  - 第一次請求：pageViews=1, visitors=1, isNewVisitor=true', 'blue');
    log('  - 第二次請求：pageViews=2, visitors=1, isNewVisitor=false', 'blue');
    log('  - 第三次請求：pageViews=3, visitors=2, isNewVisitor=true', 'blue');

  } catch (error) {
    log(`\n❌ 測試失敗: ${error.message}`, 'red');
    console.error(error);
    process.exit(1);
  }
}

testPageviewTracking().catch(console.error);

