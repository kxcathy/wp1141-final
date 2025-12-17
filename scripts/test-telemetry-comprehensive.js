/**
 * 綜合 Telemetry 測試腳本
 * 使用方法: 
 *   node scripts/test-telemetry-comprehensive.js [baseUrl]
 *   例如: 
 *     node scripts/test-telemetry-comprehensive.js http://localhost:3000
 *     node scripts/test-telemetry-comprehensive.js https://wp1141-final.vercel.app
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

function logTest(name, passed, details = '') {
  const icon = passed ? '✅' : '❌';
  const color = passed ? 'green' : 'red';
  log(`${icon} ${name}`, color);
  if (details) {
    console.log(`   ${details}`);
  }
}

async function testHealthCheck() {
  logSection('1. 健康檢查 (Health Check)');
  
  try {
    const response = await fetch(`${BASE_URL}/api/health`);
    const text = await response.text();
    
    // 檢查是否返回 HTML（404 頁面）
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      logTest('Health Check API 可訪問', false, 'API 路由尚未部署（返回 HTML 頁面）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
      return false;
    }
    
    const data = JSON.parse(text);
    
    logTest('Health Check API 可訪問', response.ok);
    logTest('資料庫連接', data.checks?.database?.connected === true);
    logTest('環境變數配置', data.checks?.environment?.status === 'ok');
    
    if (data.status === 'healthy') {
      log('整體狀態: 健康 ✅', 'green');
    } else if (data.status === 'degraded') {
      log('整體狀態: 降級 ⚠️', 'yellow');
    } else {
      log('整體狀態: 不健康 ❌', 'red');
    }
    
    console.log('\n詳細資訊:');
    console.log(JSON.stringify(data, null, 2));
    
    return response.ok && data.status !== 'unhealthy';
  } catch (error) {
    if (error.message.includes('JSON')) {
      logTest('Health Check API 可訪問', false, 'API 路由尚未部署（返回非 JSON 響應）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
    } else {
      logTest('Health Check API 可訪問', false, error.message);
    }
    return false;
  }
}

async function testE2E() {
  logSection('2. 端到端測試 (E2E Test)');
  
  try {
    const response = await fetch(`${BASE_URL}/api/debug/test-e2e`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    
    const text = await response.text();
    
    // 檢查是否返回 HTML（404 頁面）
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      logTest('E2E Test API 可訪問', false, 'API 路由尚未部署（返回 HTML 頁面）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
      return false;
    }
    
    const data = JSON.parse(text);
    
    logTest('E2E Test API 可訪問', response.ok);
    
    if (data.tests) {
      Object.entries(data.tests).forEach(([testName, testResult]) => {
        logTest(
          String(testName),
          testResult && testResult.status === 'passed',
          testResult && testResult.status === 'error' ? testResult.error : ''
        );
      });
    }
    
    if (data.summary) {
      console.log(`\n測試摘要: ${data.summary.passed}/${data.summary.total} 通過`);
    }
    
    if (data.overall === 'passed') {
      log('整體狀態: 通過 ✅', 'green');
    } else {
      log('整體狀態: 失敗 ❌', 'red');
    }
    
    return data.overall === 'passed';
  } catch (error) {
    if (error.message.includes('JSON')) {
      logTest('E2E Test API 可訪問', false, 'API 路由尚未部署（返回非 JSON 響應）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
    } else {
      logTest('E2E Test API 可訪問', false, error.message);
    }
    return false;
  }
}

async function testDiagnose(uuid = null) {
  logSection('3. 綜合診斷 (Diagnostic)');
  
  try {
    const url = uuid 
      ? `${BASE_URL}/api/debug/diagnose?uuid=${uuid}`
      : `${BASE_URL}/api/debug/diagnose`;
    
    const response = await fetch(url);
    const text = await response.text();
    
    // 檢查是否返回 HTML（404 頁面）
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      logTest('Diagnostic API 可訪問', false, 'API 路由尚未部署（返回 HTML 頁面）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
      return false;
    }
    
    const data = JSON.parse(text);
    
    logTest('Diagnostic API 可訪問', response.ok);
    
    if (data.health) {
      log(`健康狀態: ${data.health.status}`, 
        data.health.status === 'healthy' ? 'green' : 'yellow');
      log(`問題數: ${data.health.issuesCount}`, 
        data.health.issuesCount === 0 ? 'green' : 'red');
      log(`警告數: ${data.health.warningsCount}`, 
        data.health.warningsCount === 0 ? 'green' : 'yellow');
    }
    
    if (data.issues && data.issues.length > 0) {
      console.log('\n❌ 發現的問題:');
      data.issues.forEach((issue) => {
        log(`  - ${issue}`, 'red');
      });
    }
    
    if (data.warnings && data.warnings.length > 0) {
      console.log('\n⚠️  警告:');
      data.warnings.forEach((warning) => {
        log(`  - ${warning}`, 'yellow');
      });
    }
    
    return data.health?.status === 'healthy';
  } catch (error) {
    if (error.message.includes('JSON')) {
      logTest('Diagnostic API 可訪問', false, 'API 路由尚未部署（返回非 JSON 響應）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
    } else {
      logTest('Diagnostic API 可訪問', false, error.message);
    }
    return false;
  }
}

async function testTrackingAPIs() {
  logSection('4. 追蹤 API 測試 (Tracking APIs)');
  
  const testUuid = `test-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  log(`測試 UUID: ${testUuid}\n`, 'blue');
  
  let allPassed = true;
  
  // Test Install
  try {
    const installResponse = await fetch(`${BASE_URL}/api/track/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid: testUuid }),
    });
    const installData = await installResponse.json();
    const passed = installResponse.ok && installData.success;
    logTest('Install API', passed, installData.error || '');
    if (!passed) allPassed = false;
  } catch (error) {
    logTest('Install API', false, error.message);
    allPassed = false;
  }
  
  // Test Active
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
          platform: 'test',
          topDomains: {
            'test.com': 5,
            'example.com': 3,
          },
        },
      }),
    });
    const activeData = await activeResponse.json();
    const passed = activeResponse.ok && activeData.success;
    logTest('Active API', passed, activeData.error || '');
    if (!passed) allPassed = false;
  } catch (error) {
    logTest('Active API', false, error.message);
    allPassed = false;
  }
  
  // Test Pageview
  try {
    const pageviewResponse = await fetch(`${BASE_URL}/api/track/pageview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const pageviewData = await pageviewResponse.json();
    const passed = pageviewResponse.ok && pageviewData.success;
    logTest('Pageview API', passed, pageviewData.error || '');
    if (!passed) allPassed = false;
  } catch (error) {
    logTest('Pageview API', false, error.message);
    allPassed = false;
  }
  
  // Verify data
  try {
    const verifyResponse = await fetch(`${BASE_URL}/api/debug/user/${testUuid}`);
    const verifyText = await verifyResponse.text();
    
    // 檢查是否返回 HTML（404 頁面）
    if (verifyText.trim().startsWith('<!DOCTYPE') || verifyText.trim().startsWith('<html')) {
      logTest('資料驗證', false, 'API 路由尚未部署（返回 HTML 頁面）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
      log('   但追蹤 API 已成功，資料應該已寫入資料庫', 'blue');
      // 不標記為失敗，因為這只是 debug endpoint
    } else {
      const verifyData = JSON.parse(verifyText);
      const passed = verifyResponse.ok && verifyData.success;
      logTest('資料驗證', passed, verifyData.error || '');
      if (passed && verifyData.data) {
        console.log(`   最後活動: ${verifyData.data.lastActiveAt}`);
        console.log(`   統計: ${JSON.stringify(verifyData.data.stats)}`);
      }
      if (!passed) allPassed = false;
    }
  } catch (error) {
    if (error.message && error.message.includes('JSON')) {
      logTest('資料驗證', false, 'API 路由尚未部署（返回非 JSON 響應）');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
      log('   但追蹤 API 已成功，資料應該已寫入資料庫', 'blue');
    } else {
      logTest('資料驗證', false, error.message || String(error));
      allPassed = false;
    }
  }
  
  return allPassed;
}

async function testStatsAPIs() {
  logSection('5. 統計 API 測試 (Stats APIs)');
  
  let allPassed = true;
  const endpoints = [
    '/api/stats/overview',
    '/api/stats/trends',
    '/api/stats/geo',
    '/api/stats/domains',
  ];
  
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(`${BASE_URL}${endpoint}`);
      const data = await response.json();
      const passed = response.ok && data.success !== false;
      logTest(endpoint, passed, data.error || '');
      if (!passed) allPassed = false;
    } catch (error) {
      logTest(endpoint, false, error.message);
      allPassed = false;
    }
  }
  
  return allPassed;
}

async function main() {
  console.log('\n');
  log('🧪 綜合 Telemetry 測試開始', 'cyan');
  log(`📍 測試目標: ${BASE_URL}\n`, 'blue');
  
  const results = {
    healthCheck: false,
    e2e: false,
    diagnose: false,
    tracking: false,
    stats: false,
  };
  
  // 執行所有測試
  results.healthCheck = await testHealthCheck();
  results.e2e = await testE2E();
  results.diagnose = await testDiagnose();
  results.tracking = await testTrackingAPIs();
  results.stats = await testStatsAPIs();
  
  // 總結
  logSection('測試總結');
  
  const total = Object.keys(results).length;
  const passed = Object.values(results).filter(Boolean).length;
  
  Object.entries(results).forEach(([name, passed]) => {
    logTest(name, passed);
  });
  
  console.log(`\n通過: ${passed}/${total}`);
  
  if (passed === total) {
    log('\n✨ 所有測試通過！', 'green');
    process.exit(0);
  } else {
    log('\n⚠️  部分測試失敗，請檢查上述詳細資訊', 'yellow');
    process.exit(1);
  }
}

// 執行
main().catch((error) => {
  log(`\n❌ 測試執行失敗: ${error.message}`, 'red');
  console.error(error);
  process.exit(1);
});
