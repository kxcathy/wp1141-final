/**
 * 強制清理所有資料庫資料（包含新的統計表）
 * 使用方式: node scripts/cleanup-all-data-force.js
 */

require('dotenv').config({ path: '.env.local' });
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('❌ 請先在 .env.local 或環境變數中設定 MONGODB_URI');
  process.exit(1);
}

// 定義所有需要清理的 Collection 名稱
// 注意：請確認這些名稱與你的 Database 實際名稱一致
const COLLECTIONS = {
  UserActivity: 'user_activities',
  WebStat: 'web_stats',
  SystemDailyStat: 'system_daily_stats', // 新增的快照表
  List: 'lists' // 分享的清單
};

async function main() {
  console.log('\n' + '='.repeat(60));
  console.log('🧹 強制清理所有資料庫資料 (Reset for Refactored Logic)');
  console.log('='.repeat(60) + '\n');
  
  console.log('🔍 連接 MongoDB...');
  // 增加 timeout 設定避免連線過久
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  console.log(`✅ 已連接至: ${mongoose.connection.db.databaseName}\n`);

  // 取得實際資料庫中的 collections 列表
  const collections = await mongoose.connection.db.listCollections().toArray();
  const existingCollectionNames = collections.map(c => c.name);

  for (const [key, collectionName] of Object.entries(COLLECTIONS)) {
    if (existingCollectionNames.includes(collectionName)) {
      console.log(`🧹 正在清理 ${key} (${collectionName})...`);
      // 直接使用 native driver 刪除，速度最快且無須 Schema
      const result = await mongoose.connection.db.collection(collectionName).deleteMany({});
      console.log(`   ✅ 刪除 ${result.deletedCount} 筆資料`);
    } else {
      console.log(`⚠️  ${key} (${collectionName}) 不存在，跳過。`);
    }
  }

  console.log('\n📊 清理後驗證 (應為 0):');
  for (const [key, collectionName] of Object.entries(COLLECTIONS)) {
    if (existingCollectionNames.includes(collectionName)) {
      const count = await mongoose.connection.db.collection(collectionName).countDocuments();
      console.log(`   ${key}: ${count} 筆`);
    }
  }

  await mongoose.disconnect();
  console.log('\n✨ 資料庫已重置。');
  console.log('👉 下一步：');
  console.log('   1. 等待 Extension 下一次心跳 (自動觸發 404 -> Install)');
  console.log('   2. 刷新 Monitor 頁面，觀察 SystemDailyStat 是否正確生成第一筆快照');
}

main().catch((err) => {
  console.error('❌ 錯誤:', err);
  mongoose.disconnect().finally(() => process.exit(1));
});
