/**
 * 驗證統計資料的腳本（Node.js 版本）
 * 使用方法: node scripts/verify-stats.js [baseUrl]
 * 例如: node scripts/verify-stats.js https://wp1141-final.vercel.app
 */

const BASE_URL = process.argv[2] || 'https://wp1141-final.vercel.app';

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

async function verifyStats() {
  logSection('統計資料驗證');
  log(`目標: ${BASE_URL}\n`, 'blue');

  try {
    // 1. 取得 Overview 統計
    logSection('1. Overview 統計');
    const overviewResponse = await fetch(`${BASE_URL}/api/stats/overview`);
    const overview = await overviewResponse.json();
    
    if (overview.success) {
      console.log(JSON.stringify(overview.data, null, 2));
    } else {
      log(`❌ Overview API 失敗: ${overview.error}`, 'red');
      return;
    }

    // 2. 取得原始資料
    logSection('2. 原始資料（用於驗證）');
    const rawStatsResponse = await fetch(`${BASE_URL}/api/debug/raw-stats`);
    const rawStatsText = await rawStatsResponse.text();
    
    // 檢查是否返回 HTML（404 頁面）
    if (rawStatsText.trim().startsWith('<!DOCTYPE') || rawStatsText.trim().startsWith('<html')) {
      log('⚠️  Raw Stats API 尚未部署（返回 HTML 頁面）', 'yellow');
      log('💡 提示: 這個 API 需要部署到 Vercel 後才能使用', 'yellow');
      log('   但我們可以使用 /api/debug/stats 來查看基本資料', 'blue');
      
      // 使用替代方案：從 debug/stats 取得資料
      const debugStatsResponse = await fetch(`${BASE_URL}/api/debug/stats`);
      const debugStatsText = await debugStatsResponse.text();
      
      if (debugStatsText.trim().startsWith('<!DOCTYPE')) {
        log('❌ Debug Stats API 也尚未部署', 'red');
        log('   請先部署新的 API 路由後再執行驗證', 'yellow');
        return;
      }
      
      const debugStats = JSON.parse(debugStatsText);
      if (debugStats.success) {
        log('✅ 使用 Debug Stats API 作為替代方案', 'green');
        console.log('\n基本資料:');
        console.log(`  總用戶數: ${debugStats.data.userActivityCount}`);
        console.log(`  WebStat 記錄數: ${debugStats.data.webStatCount}`);
        console.log('\n最近 5 個用戶:');
        debugStats.data.recentUsers.forEach((user, index) => {
          console.log(`\n  用戶 ${index + 1}:`);
          console.log(`    UUID: ${user.uuid}`);
          console.log(`    最後活動: ${user.lastActiveAt}`);
          console.log(`    清單數: ${user.stats?.listCount || 0}`);
          console.log(`    已發布: ${user.stats?.publishedCount || 0}`);
          console.log(`    分頁數: ${user.stats?.tabCount || 0}`);
        });
        
        // 手動計算統計（基於最近用戶）
        log('\n⚠️  注意: 以下統計僅基於最近 5 個用戶，可能不完整', 'yellow');
        const manualTotalLists = debugStats.data.recentUsers.reduce(
          (sum, user) => sum + (user.stats?.listCount || 0), 0
        );
        const manualPublished = debugStats.data.recentUsers.reduce(
          (sum, user) => sum + (user.stats?.publishedCount || 0), 0
        );
        const manualTabs = debugStats.data.recentUsers.reduce(
          (sum, user) => sum + (user.stats?.tabCount || 0), 0
        );
        
        console.log('\n手動計算的統計（僅最近 5 個用戶）:');
        console.log(`  總清單數: ${manualTotalLists}`);
        console.log(`  已發布清單數: ${manualPublished}`);
        console.log(`  總分頁數: ${manualTabs}`);
        
        // 跳過一致性檢查，因為資料不完整
        log('\n⚠️  跳過資料一致性檢查（需要完整資料）', 'yellow');
        return;
      } else {
        log(`❌ Debug Stats API 失敗: ${debugStats.error}`, 'red');
        return;
      }
    }
    
    const rawStats = JSON.parse(rawStatsText);
    
    if (rawStats.success) {
      console.log('基本計數:');
      console.log(`  總用戶數: ${rawStats.data.totalUsers}`);
      console.log(`  週活躍用戶: ${rawStats.data.weeklyActiveUsers}`);
      console.log(`  WebStat 記錄數: ${rawStats.data.totalWebStatRecords}`);
      console.log('\n手動計算的統計:');
      console.log(JSON.stringify(rawStats.data.manualCalculations, null, 2));
    } else {
      log(`❌ Raw Stats API 失敗: ${rawStats.error}`, 'red');
      return;
    }

    // 3. 比較資料一致性（只有在有完整原始資料時才執行）
    if (rawStats && rawStats.success && rawStats.data.manualCalculations) {
      logSection('3. 資料一致性檢查');
      
      const checks = [
        {
          name: '總清單數',
          overview: overview.data.totalLists,
          raw: rawStats.data.manualCalculations.totalLists,
        },
        {
          name: '已發布清單數',
          overview: overview.data.totalPublishedLists,
          raw: rawStats.data.manualCalculations.publishedLists,
        },
        {
          name: '總分頁數',
          overview: overview.data.totalTabs,
          raw: rawStats.data.manualCalculations.totalTabs,
        },
        {
          name: '週活躍用戶',
          overview: overview.data.weeklyActiveUsers,
          raw: rawStats.data.weeklyActiveUsers,
        },
      ];

      let allMatch = true;
      checks.forEach((check) => {
        const match = check.overview === check.raw;
        const icon = match ? '✅' : '❌';
        const color = match ? 'green' : 'red';
        
        log(`${icon} ${check.name}:`, color);
        console.log(`  Overview API: ${check.overview}`);
        console.log(`  原始資料計算: ${check.raw}`);
        
        if (!match) {
          allMatch = false;
          log(`  ⚠️  不一致！差異: ${Math.abs(check.overview - check.raw)}`, 'yellow');
        }
        console.log('');
      });

      if (allMatch) {
        log('✅ 所有統計資料一致！', 'green');
      } else {
        log('⚠️  發現不一致的資料，請檢查聚合邏輯', 'yellow');
      }
    } else {
      logSection('3. 資料一致性檢查');
      log('⚠️  跳過一致性檢查（需要 /api/debug/raw-stats API）', 'yellow');
      log('   請部署新的 API 路由後再執行完整驗證', 'blue');
    }

    // 4. 顯示每個用戶的資料（只有在有完整原始資料時才執行）
    if (rawStats && rawStats.success && rawStats.data.users) {
      logSection('4. 每個用戶的詳細資料（前 10 個）');
      rawStats.data.users.slice(0, 10).forEach((user, index) => {
        console.log(`\n用戶 ${index + 1}:`);
        console.log(`  UUID: ${user.uuid}`);
        console.log(`  最後活動: ${user.lastActiveAt}`);
        console.log(`  清單數: ${user.stats?.listCount || 0}`);
        console.log(`  已發布: ${user.stats?.publishedCount || 0}`);
        console.log(`  分頁數: ${user.stats?.tabCount || 0}`);
        console.log(`  週活躍: ${user.isWeeklyActive ? '是' : '否'}`);
      });

      // 5. 顯示最近的活動
      logSection('5. 最近的活動（前 5 個用戶）');
      const recentUsers = rawStats.data.users
        .slice(0, 5)
        .map((user) => ({
          uuid: user.uuid.substring(0, 8) + '...',
          lastActiveAt: user.lastActiveAt,
          listCount: user.stats?.listCount || 0,
          publishedCount: user.stats?.publishedCount || 0,
          tabCount: user.stats?.tabCount || 0,
        }));
      console.log(JSON.stringify(recentUsers, null, 2));
    } else {
      logSection('4. 用戶詳細資料');
      log('⚠️  需要 /api/debug/raw-stats API 才能顯示完整用戶資料', 'yellow');
    }

    // 6. 總結
    logSection('驗證總結');
    console.log(`總用戶數: ${rawStats?.data?.totalUsers || overview.data.totalInstalls || 'N/A'}`);
    if (rawStats?.data?.weeklyActiveUsers !== undefined) {
      console.log(`週活躍用戶: ${rawStats.data.weeklyActiveUsers}`);
    } else {
      console.log(`週活躍用戶: ${overview.data.weeklyActiveUsers}`);
    }
    console.log(`總清單數: ${overview.data.totalLists}`);
    console.log(`已發布清單數: ${overview.data.totalPublishedLists}`);
    console.log(`總分頁數: ${overview.data.totalTabs}`);
    console.log(`預估節省記憶體: ${overview.data.estimatedMemorySavedGB} GB`);
    
    if (!rawStats || !rawStats.success) {
      log('\n💡 提示: 部署 /api/debug/raw-stats API 後可獲得完整的驗證功能', 'blue');
    }

  } catch (error) {
    log(`\n❌ 驗證失敗: ${error.message}`, 'red');
    console.error(error);
    process.exit(1);
  }
}

verifyStats().catch(console.error);

