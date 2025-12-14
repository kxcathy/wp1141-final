# 驗證 Extension 資料是否存到資料庫

## 快速檢查步驟

### 方法 1: 使用檢查腳本（推薦）

```bash
# 確保 Next.js 應用程式正在運行
npm run dev

# 在另一個終端執行檢查腳本
npm run check:db
```

這個腳本會：
- ✅ 檢查資料庫連接是否正常
- ✅ 創建一個測試清單驗證功能
- ✅ 提供使用說明

### 方法 2: 手動測試 Extension

1. **啟動 Next.js 應用程式**
   ```bash
   npm run dev
   ```

2. **載入 Extension**
   - 打開 Chrome，前往 `chrome://extensions`
   - 啟用「開發人員模式」
   - 點擊「載入未封裝項目」
   - 選擇 `extension` 目錄

3. **建立並發布清單**
   - 打開多個分頁
   - 點擊 Extension 圖示
   - 點擊「建立新清單」
   - 在清單下方找到「發布清單」區域
   - 選擇過期時間（預設 7 天）
   - 可選：輸入自訂 ID
   - 點擊「發布清單」按鈕

4. **檢查發布結果**
   - 如果成功，會顯示分享網址
   - 複製分享網址中的 `randomId`（例如：`http://localhost:3000/pages/abc123xyz456`）
   - 在瀏覽器中訪問該網址
   - 如果能看到清單內容，表示資料已成功存到資料庫 ✅

### 方法 3: 使用 API 直接檢查

```bash
# 使用 curl 檢查（替換 YOUR_RANDOM_ID）
curl http://localhost:3000/api/lists/YOUR_RANDOM_ID
```

或使用測試腳本：

```bash
# 先創建一個測試清單
npm run test:api:local

# 腳本會顯示創建的 randomId，然後用該 ID 檢查
```

## 常見問題排查

### 問題 1: Extension 顯示「分享失敗」

**可能原因**：
- Next.js 應用程式未運行
- API URL 設定錯誤
- CORS 問題

**解決方法**：
1. 確認 `npm run dev` 正在運行
2. 檢查 `extension/share-config.js` 中的 API URL
3. 打開瀏覽器開發者工具（F12）查看 Console 錯誤訊息

### 問題 2: 資料庫連接失敗

**可能原因**：
- MongoDB Atlas 連接字串錯誤
- 網路問題
- IP 白名單設定

**解決方法**：
1. 檢查 `.env.local` 中的 `MONGODB_URI`
2. 確認 MongoDB Atlas 的 IP 白名單設定
3. 執行 `npm run check:db` 檢查連接

### 問題 3: Extension 沒有「發布清單」按鈕

**可能原因**：
- Extension 未正確載入
- 程式碼未更新

**解決方法**：
1. 重新載入 Extension（在 `chrome://extensions` 頁面點擊重新載入）
2. 確認 `lists-ui.js` 中有 `createShareControls()` 函數
3. 確認 `renderAllLists()` 中有呼叫 `createShareControls()`

## 驗證資料庫中的資料

### 使用 MongoDB Compass（可視化工具）

1. 連接到 MongoDB Atlas
2. 選擇資料庫（預設：`tab-organizer`）
3. 查看 `shared_lists` 集合
4. 應該能看到所有已發布的清單

### 使用 MongoDB Shell

```javascript
// 連接到 MongoDB
use tab-organizer

// 查看所有清單
db.shared_lists.find().pretty()

// 查看特定清單
db.shared_lists.findOne({ randomId: "YOUR_RANDOM_ID" })

// 統計清單數量
db.shared_lists.countDocuments()
```

## Extension 發布流程說明

當用戶在 Extension 中點擊「發布清單」時：

1. **Extension 端** (`lists-ui.js`)
   - 收集清單資料（網站列表）
   - 準備 API 請求（包含 `expireDays` 和可選的 `customId`）
   - 呼叫 `POST /api/lists`

2. **後端 API** (`app/api/lists/route.ts`)
   - 驗證資料
   - 生成 `randomId`
   - 計算過期時間
   - 儲存到 MongoDB

3. **返回結果**
   - 成功：返回 `randomId`、`shareUrl` 等資訊
   - 失敗：返回錯誤訊息

4. **Extension 顯示**
   - 成功：顯示分享網址和複製按鈕
   - 失敗：顯示錯誤訊息

## 重要注意事項

⚠️ **Extension 目前不會自動保存發布狀態**

- Extension 發布成功後，**不會**在本地儲存發布資訊
- 每次重新載入 Extension，已發布的清單不會顯示「已發布」狀態
- 這是 Phase 1.2 需要實作的功能（記錄已發布清單狀態）

✅ **資料確實存到資料庫**

- 只要 Extension 顯示「分享網址」，資料就已經存到資料庫
- 即使 Extension 重新載入，資料庫中的資料仍然存在
- 可以通過分享網址訪問清單

## 下一步

如果確認資料可以成功存到資料庫，建議實作：

1. **Phase 1.2**: 記錄已發布清單狀態
   - 在 Extension 本地儲存發布資訊
   - 顯示「已發布」狀態
   - 避免重複發布

2. **Phase 1.1**: 支援 `expireDuration` 格式
   - 讓用戶可以使用「1天2小時30分鐘」格式

3. **Phase 2.1**: 更新已發布清單
   - 允許更新已發布清單的內容



