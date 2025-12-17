/**
 * 強制清理所有資料庫資料（非互動式）
 * 使用方式: node scripts/cleanup-all-data-force.js
 */

require('dotenv').config({ path: '.env.local' });

const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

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

async function main() {
  console.log('\n' + '='.repeat(60));
  console.log('🧹 強制清理所有資料庫資料');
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

  // 清理所有資料
  console.log('🧹 清理所有 UserActivity 資料...');
  const userResult = await UserActivity.deleteMany({});
  console.log(`   ✅ 刪除 ${userResult.deletedCount} 筆 UserActivity\n`);

  console.log('🧹 清理所有 WebStat 資料...');
  const webResult = await WebStat.deleteMany({});
  console.log(`   ✅ 刪除 ${webResult.deletedCount} 筆 WebStat\n`);

  // 驗證清理結果
  const remainingUsers = await UserActivity.countDocuments({});
  const remainingWebStats = await WebStat.countDocuments({});
  
  console.log('📊 清理後資料統計:');
  console.log(`   剩餘 UserActivity: ${remainingUsers} 筆`);
  console.log(`   剩餘 WebStat: ${remainingWebStats} 筆\n`);

  await mongoose.disconnect();
  console.log('✨ 清理完成！資料庫已完全清空。');
  console.log('   現在可以開始測試：');
  console.log('   1. 執行 npm run test:pageview 測試 pageview 機制');
  console.log('   2. 開啟 Extension 測試是否會觸發安裝和心跳\n');
}

main().catch((err) => {
  console.error('❌ 清理過程發生錯誤:', err);
  mongoose.disconnect().finally(() => process.exit(1));
});
