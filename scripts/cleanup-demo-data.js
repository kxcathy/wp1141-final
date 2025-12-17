/**
 * 清除開發階段產生的 demo / debug 資料。
 *
 * - 刪除 UserActivity 中：
 *   - meta.platform === 'demo' 的文件
 *   - uuid 以 "debug-" 開頭的文件
 * - 刪除 WebStat 中全部文件（重置網站統計）
 *
 * 使用方式：
 *   1. 確認 .env.local / Vercel 上已設定 MONGODB_URI
 *   2. 在專案根目錄執行：
 *        node scripts/cleanup-demo-data.js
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
  console.log('\n🔍 連接 MongoDB...');
  console.log(`   URI (隱藏密碼): ${MONGODB_URI.replace(/:[^:@]+@/, ':****@')}`);
  await mongoose.connect(MONGODB_URI);
  console.log('✅ 已連接 MongoDB');
  console.log(`   資料庫名稱: ${mongoose.connection.db.databaseName}`);

  // 先檢查有多少符合條件的文件
  console.log('\n🔍 檢查 UserActivity 資料...');
  const totalUsers = await UserActivity.countDocuments({});
  console.log(`   總 UserActivity 筆數: ${totalUsers}`);
  
  // 列出所有用戶的 UUID 和 meta.platform，方便 debug
  const allUsers = await UserActivity.find({}).limit(10).lean();
  console.log(`   前 ${allUsers.length} 筆用戶的 UUID 和 platform:`);
  allUsers.forEach((u, i) => {
    console.log(`     [${i + 1}] UUID: ${u.uuid}, platform: ${u.meta?.platform || '(無)'}`);
  });
  
  // 分別測試每個條件
  const byPlatform = await UserActivity.countDocuments({ 'meta.platform': 'demo' });
  const byDebugRegex = await UserActivity.countDocuments({ uuid: { $regex: /^debug-/ } });
  const byDemoRegex = await UserActivity.countDocuments({ uuid: { $regex: /^demo-/ } });
  
  console.log(`   條件檢查:`);
  console.log(`     meta.platform === 'demo': ${byPlatform} 筆`);
  console.log(`     uuid 以 'debug-' 開頭: ${byDebugRegex} 筆`);
  console.log(`     uuid 以 'demo-' 開頭: ${byDemoRegex} 筆`);
  
  const demoUsers = await UserActivity.find({
    $or: [
      { 'meta.platform': 'demo' },
      { uuid: { $regex: /^debug-/ } },
      { uuid: { $regex: /^demo-/ } },
    ],
  }).limit(10).lean();
  
  console.log(`   符合 demo/debug 條件的筆數: ${demoUsers.length}`);
  if (demoUsers.length > 0) {
    console.log(`   範例 UUID:`, demoUsers.map(u => u.uuid).slice(0, 3));
  }

  // 刪除 demo / debug 的 UserActivity
  console.log('\n🧹 清理 UserActivity 中的 demo / debug 資料...');
  const userResult = await UserActivity.deleteMany({
    $or: [
      { 'meta.platform': 'demo' },
      // 早期 debug 用戶
      { uuid: { $regex: /^debug-/ } },
      // seed-demo 產生的 demo 用戶
      { uuid: { $regex: /^demo-/ } },
    ],
  });
  console.log(`   刪除 UserActivity 筆數: ${userResult.deletedCount}`);

  // 重置 WebStat（目前全部視為開發資料）
  console.log('\n🔍 檢查 WebStat 資料...');
  const totalStats = await WebStat.countDocuments({});
  console.log(`   總 WebStat 筆數: ${totalStats}`);
  
  console.log('\n🧹 清空 WebStat 資料 (web_stats)...');
  const webResult = await WebStat.deleteMany({});
  console.log(`   刪除 WebStat 筆數: ${webResult.deletedCount}`);

  await mongoose.disconnect();
  console.log('\n✨ 清理完成，資料庫已回到乾淨狀態（統計會從 0 開始重算）。\n');
}

main().catch((err) => {
  console.error('❌ 清理過程發生錯誤:', err);
  mongoose.disconnect().finally(() => process.exit(1));
});

