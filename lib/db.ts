import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error('請在環境變數中設定 MONGODB_URI');
}

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

// 在 Next.js 中，由於 Serverless Functions 的特性，需要緩存連接
// 避免在每次 API 請求時都建立新連接
declare global {
  var mongoose: MongooseCache | undefined;
}

let cached: MongooseCache = global.mongoose || { conn: null, promise: null };

if (!global.mongoose) {
  global.mongoose = cached;
}

async function connectDB(): Promise<typeof mongoose> {
  // 如果已經有連接，直接返回
  if (cached.conn) {
    return cached.conn;
  }

  // 如果正在建立連接，等待該連接完成
  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      // 確保讀取最新資料，不使用緩存
      readPreference: 'primary', // 總是從主節點讀取，確保一致性
      readConcern: { level: 'majority' }, // 只讀取已確認寫入的資料
    };

    cached.promise = mongoose.connect(MONGODB_URI!, opts)
      .then((mongoose) => {
      console.log('✅ MongoDB 連接成功');
      return mongoose;
      })
      .catch((error) => {
        console.error('❌ MongoDB 連接失敗');
        if (error.message.includes('authentication failed')) {
          console.error('   錯誤: 認證失敗');
          console.error('   可能原因:');
          console.error('     1. 用戶名或密碼不正確（最常見）');
          console.error('     2. IP 白名單未設定（允許所有 IP: 0.0.0.0/0）');
          console.error('     3. 資料庫用戶沒有正確的權限');
          console.error('     4. 密碼包含特殊字符，需要 URL 編碼');
          console.error('   解決步驟:');
          console.error('     1. 運行 npm run diagnose:mongodb 檢查 URI 格式');
          console.error('     2. 在 MongoDB Atlas 中檢查 Database Access 用戶設定');
          console.error('     3. 在 Network Access 中添加 IP 白名單（或 0.0.0.0/0）');
          console.error('     4. 如果使用 Vercel 託管 MongoDB，檢查 Vercel Dashboard 設定');
          console.error('   詳細指南: 查看 VERCEL_MONGODB_SETUP.md');
        } else if (error.message.includes('ENOTFOUND') || error.message.includes('getaddrinfo')) {
          console.error('   錯誤: 無法解析主機名');
          console.error('   可能原因: Cluster 網址不正確或網路問題');
        } else if (error.message.includes('timeout')) {
          console.error('   錯誤: 連接超時');
          console.error('   可能原因: IP 白名單未設定或網路問題');
        }
        throw error;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

export default connectDB;

