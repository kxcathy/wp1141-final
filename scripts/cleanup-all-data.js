/**
 * 一鍵清理所有測試資料和假資料
 * 
 * 清理項目：
 * - 所有 test- 開頭的 UUID
 * - 所有 debug- 開頭的 UUID
 * - 所有 demo- 開頭的 UUID
 * - 所有 e2e-test- 開頭的 UUID
 * - 所有 WebStat 資料
 * 
 * 使用方式：
 *   1. 確認 .env.local / Vercel 上已設定 MONGODB_URI
 *   2. 在專案根目錄執行：
 *        node scripts/cleanup-all-data.js
 * 
 * 選項：
 *   --all: 清理所有資料（包括真實用戶資料，需要確認）
 */

require('dotenv').config({ path: '.env.local' });

const mongoose = require('mongoose');
const readline = require('readline');

const MONGODB_URI = process.env.MONGODB_URI;
const CLEAN_ALL = process.argv.includes('--all');

if (!MONGODB_URI) {
  console.error('❌ 請先在 .env.local 或環境變數中設定 MONGODB_URI');
  process.exit(1);
}

// 使用寬鬆 schema，避免和 TS 定義不同步
const userActivitySchema = new mongoose.Schema({}, {
  strict: false,
  collection: 'user_activities',
});

const webStatSchema = new mongoose.Schema({}, {
  strict: false,
  collection: 'web_stats',
});

const UserActivity = mongoose.model('UserActivityCleanup', userActivitySchema);
const WebStat = mongoose.model('WebStatCleanup', webStatSchema);

function askQuestion(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  console.log('\n' + '='.repeat(60));
  console.log('🧹 一鍵清理資料庫');
  console.log('='.repeat(60) + '\n');
  
  console.log('🔍 連接 MongoDB...');
  console.log(`   URI (隱藏密碼): ${MONGODB_URI.replace(/:[^:@]+@/, ':****@')}`);
  await mongoose.connect(MONGODB_URI);
  console.log('✅ 已連接 MongoDB');
  console.log(`   資料庫名稱: ${mongoose.connection.db.databaseName}\n`);

  // 檢查資料
  console.log('🔍 檢查現有資料...');
  const totalUsers = await UserActivity.countDocuments({});
  const totalWebStats = await WebStat.countDocuments({});
  
  console.log(`   總 UserActivity 筆數: ${totalUsers}`);
  console.log(`   總 WebStat 筆數: ${totalWebStats}\n`);

  // 列出所有用戶的 UUID，方便確認
  const allUsers = await UserActivity.find({}).lean();
  console.log('📋 所有用戶 UUID:');
  allUsers.forEach((u, i) => {
    const platform = u.meta?.platform || '(無)';
    const listCount = u.stats?.listCount || 0;
    console.log(`   [${i + 1}] ${u.uuid} (platform: ${platform}, lists: ${listCount})`);
  });
  console.log('');

  // 檢查測試資料
  const testUsers = allUsers.filter(u => 
    u.uuid.startsWith('test-') ||
    u.uuid.startsWith('debug-') ||
    u.uuid.startsWith('demo-') ||
    u.uuid.startsWith('e2e-test-')
  );

  console.log(`🔍 找到 ${testUsers.length} 筆測試資料:`);
  testUsers.forEach((u, i) => {
    console.log(`   [${i + 1}] ${u.uuid}`);
  });
  console.log('');

  if (CLEAN_ALL) {
    // 清理所有資料
    console.log('⚠️  警告：將清理所有資料（包括真實用戶資料）！\n');
    const confirm = await askQuestion('請輸入 "YES" 確認清理所有資料: ');
    
    if (confirm !== 'YES') {
      console.log('❌ 已取消清理');
      await mongoose.disconnect();
      process.exit(0);
    }

    console.log('\n🧹 清理所有 UserActivity 資料...');
    const userResult = await UserActivity.deleteMany({});
    console.log(`   ✅ 刪除 ${userResult.deletedCount} 筆 UserActivity\n`);

    console.log('🧹 清理所有 WebStat 資料...');
    const webResult = await WebStat.deleteMany({});
    console.log(`   ✅ 刪除 ${webResult.deletedCount} 筆 WebStat\n`);

  } else {
    // 只清理測試資料
    if (testUsers.length === 0) {
      console.log('✅ 沒有找到測試資料，無需清理\n');
      await mongoose.disconnect();
      return;
    }

    console.log(`🧹 將清理 ${testUsers.length} 筆測試資料\n`);
    const confirm = await askQuestion('確認清理測試資料？(y/n): ');
    
    if (confirm.toLowerCase() !== 'y' && confirm.toLowerCase() !== 'yes') {
      console.log('❌ 已取消清理');
      await mongoose.disconnect();
      process.exit(0);
    }

    console.log('\n🧹 清理測試 UserActivity 資料...');
    const userResult = await UserActivity.deleteMany({
      $or: [
        { uuid: { $regex: /^test-/ } },
        { uuid: { $regex: /^debug-/ } },
        { uuid: { $regex: /^demo-/ } },
        { uuid: { $regex: /^e2e-test-/ } },
      ],
    });
    console.log(`   ✅ 刪除 ${userResult.deletedCount} 筆測試 UserActivity\n`);

    console.log('🧹 清理所有 WebStat 資料...');
    const webResult = await WebStat.deleteMany({});
    console.log(`   ✅ 刪除 ${webResult.deletedCount} 筆 WebStat\n`);
  }

  // 驗證清理結果
  const remainingUsers = await UserActivity.countDocuments({});
  const remainingWebStats = await WebStat.countDocuments({});
  
  console.log('📊 清理後資料統計:');
  console.log(`   剩餘 UserActivity: ${remainingUsers} 筆`);
  console.log(`   剩餘 WebStat: ${remainingWebStats} 筆\n`);

  await mongoose.disconnect();
  console.log('✨ 清理完成！資料庫已回到乾淨狀態。');
  console.log('   當用戶使用 Extension 時，資料會自動重新產生。\n');
}

main().catch((err) => {
  console.error('❌ 清理過程發生錯誤:', err);
  mongoose.disconnect().finally(() => process.exit(1));
});

