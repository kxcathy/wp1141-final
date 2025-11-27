# 環境變數設定

請在專案根目錄建立 `.env.local` 檔案，並設定以下環境變數：

```env
# MongoDB Atlas Connection String
# 格式：mongodb+srv://username:password@cluster.mongodb.net/dbname?retryWrites=true&w=majority
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/tab-organizer?retryWrites=true&w=majority

# Application URL (部署後更新為實際網址)
# 例如：https://your-app.vercel.app
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

## 取得 MongoDB Atlas 連接字串

1. 登入 [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. 建立或選擇一個 Cluster（Free Tier 即可）
3. 點擊 "Connect" → "Connect your application"
4. 複製連接字串，替換 `<password>` 為你的資料庫密碼
5. 將連接字串貼到 `MONGODB_URI` 環境變數中

## 注意事項

- `.env.local` 檔案不會被提交到 Git（已在 .gitignore 中排除）
- 部署到 Vercel 時，需要在 Vercel 專案設定中新增環境變數

