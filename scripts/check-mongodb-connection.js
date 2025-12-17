/**
 * MongoDB 連接診斷腳本
 * 用於檢查 MongoDB 連接配置是否正確
 * 
 * 使用方法: node scripts/check-mongodb-connection.js
 */

require('dotenv').config({ path: '.env.local' });

const mongoose = require('mongoose');

async function checkConnection() {
  console.log('\n🔍 MongoDB 連接診斷工具\n');
  console.log('='.repeat(50));

  // 1. 檢查環境變數
  console.log('\n1️⃣  檢查環境變數...');
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    console.log('❌ MONGODB_URI 環境變數未設定');
    console.log('\n💡 解決方法:');
    console.log('   1. 確認專案根目錄有 .env.local 檔案');
    console.log('   2. 在 .env.local 中添加: MONGODB_URI=your_connection_string');
    console.log('   3. 參考 ENV_SETUP.md 取得連接字串\n');
    process.exit(1);
  }

  console.log('✅ MONGODB_URI 已設定');

  // 2. 檢查連接字串格式
  console.log('\n2️⃣  檢查連接字串格式...');
  if (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://')) {
    console.log('❌ 連接字串格式不正確');
    console.log('   應該以 mongodb:// 或 mongodb+srv:// 開頭\n');
    process.exit(1);
  }

  // 檢查是否包含用戶名和密碼
  if (mongoUri.includes('@')) {
    const match = mongoUri.match(/mongodb\+?srv?:\/\/([^:]+):([^@]+)@/);
    if (match) {
      const username = match[1];
      const password = match[2];
      console.log(`✅ 連接字串格式正確`);
      console.log(`   用戶名: ${username}`);
      console.log(`   密碼: ${password.length > 0 ? '***' + password.slice(-2) : '未設定'}`);
      
      // 檢查密碼是否包含特殊字符（可能需要 URL 編碼）
      if (password.includes('@') || password.includes('#') || password.includes('%') || password.includes('&')) {
        console.log('⚠️  密碼包含特殊字符，可能需要 URL 編碼');
        console.log('   特殊字符 (@ # % & 等) 需要替換為 URL 編碼:');
        console.log('   @ → %40');
        console.log('   # → %23');
        console.log('   % → %25');
        console.log('   & → %26');
      }
    } else {
      console.log('⚠️  無法解析用戶名和密碼');
    }
  } else {
    console.log('⚠️  連接字串中沒有找到用戶名和密碼');
  }

  // 3. 嘗試連接
  console.log('\n3️⃣  嘗試連接 MongoDB...');
  console.log('   連接字串 (隱藏敏感資訊):', mongoUri.replace(/:[^:@]+@/, ':****@'));

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000, // 5 秒超時
    });

    console.log('✅ MongoDB 連接成功！');
    
    // 檢查資料庫
    const dbName = mongoose.connection.db.databaseName;
    console.log(`   資料庫名稱: ${dbName}`);

    // 列出集合
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log(`   現有集合數: ${collections.length}`);
    if (collections.length > 0) {
      console.log('   集合列表:');
      collections.forEach(col => {
        console.log(`     - ${col.name}`);
      });
    }

    await mongoose.connection.close();
    console.log('\n✅ 診斷完成，連接正常！\n');
    process.exit(0);
  } catch (error) {
    console.log('\n❌ MongoDB 連接失敗\n');
    
    if (error.message.includes('authentication failed')) {
      console.log('🔴 認證失敗 - 可能的原因:');
      console.log('   1. 用戶名或密碼不正確');
      console.log('   2. 密碼包含特殊字符，需要 URL 編碼');
      console.log('   3. 資料庫用戶沒有正確的權限');
      console.log('\n💡 解決方法:');
      console.log('   1. 登入 MongoDB Atlas');
      console.log('   2. 檢查 Database Access 中的用戶名和密碼');
      console.log('   3. 確認用戶有讀寫權限');
      console.log('   4. 如果密碼包含特殊字符，使用 URL 編碼:');
      console.log('      @ → %40, # → %23, % → %25, & → %26');
    } else if (error.message.includes('ENOTFOUND') || error.message.includes('getaddrinfo')) {
      console.log('🔴 網路連接問題 - 可能的原因:');
      console.log('   1. Cluster 網址不正確');
      console.log('   2. 網路連接問題');
      console.log('   3. IP 白名單未設定');
      console.log('\n💡 解決方法:');
      console.log('   1. 檢查 MongoDB Atlas 中的 Cluster 網址');
      console.log('   2. 在 Network Access 中添加你的 IP 地址 (或 0.0.0.0/0 允許所有)');
    } else if (error.message.includes('timeout')) {
      console.log('🔴 連接超時 - 可能的原因:');
      console.log('   1. 網路連接問題');
      console.log('   2. IP 白名單未設定');
      console.log('   3. Cluster 暫停或不可用');
      console.log('\n💡 解決方法:');
      console.log('   1. 檢查網路連接');
      console.log('   2. 確認 MongoDB Atlas Cluster 正在運行');
      console.log('   3. 檢查 IP 白名單設定');
    } else {
      console.log('🔴 錯誤訊息:', error.message);
      console.log('\n💡 請檢查:');
      console.log('   1. MongoDB Atlas Cluster 是否正在運行');
      console.log('   2. 連接字串是否正確');
      console.log('   3. 網路連接是否正常');
    }

    console.log('\n📚 參考文檔: ENV_SETUP.md\n');
    process.exit(1);
  }
}

checkConnection().catch(console.error);
