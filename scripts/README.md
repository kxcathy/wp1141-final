# API 測試腳本使用說明

本目錄包含用於測試分享清單 API 的測試腳本。

## 檔案說明

- `test-api.js` - 完整的 API 測試腳本，測試所有 endpoints
- `test-duration-format.js` - 測試時間持續時間格式功能（X天Y小時Z分鐘）
- `create-expired-list.js` - 創建即將過期的清單（用於測試清理功能）

## 前置需求

1. **Node.js** (v18 或更高版本，內建 fetch API)
2. **運行中的 Next.js 應用程式**
   - 本地開發：`npm run dev` (預設在 http://localhost:3000)
   - 或已部署的 Vercel 應用程式

## 使用方法

### 基本用法

```bash
# 測試本地開發伺服器（預設）
node scripts/test-api.js

# 測試本地開發伺服器（明確指定）
node scripts/test-api.js http://localhost:3000

# 測試已部署的應用程式
node scripts/test-api.js https://your-app.vercel.app
```

### 測試流程

腳本會依序執行以下測試：

1. ✅ **創建清單（只有 randomId）**
   - 測試基本的清單創建功能
   - 驗證 randomId 生成和過期時間設定

2. ✅ **創建清單（包含自訂 ID）**
   - 測試帶有自訂 ID 的清單創建
   - 驗證自訂 ID 的唯一性

3. ✅ **使用 randomId 取得清單**
   - 測試通過 randomId 查詢清單
   - 驗證資料完整性

4. ✅ **使用 customId 取得清單**
   - 測試通過 customId 查詢清單
   - 驗證兩種 ID 都能正確查詢

5. ✅ **更新自訂 ID**
   - 測試更新現有清單的自訂 ID
   - 驗證唯一性檢查

6. ✅ **更新清單內容**
   - 測試更新清單的網站列表
   - 驗證資料更新功能

7. ✅ **取得不存在的清單（錯誤處理）**
   - 測試錯誤處理機制
   - 驗證適當的錯誤訊息

8. ✅ **創建重複的自訂 ID（錯誤處理）**
   - 測試唯一性驗證
   - 驗證錯誤處理

9. ✅ **清理過期清單**
   - 測試清理功能（可選，可能需要認證）

## 測試結果說明

### 成功輸出範例

```
============================================================
API 測試開始
============================================================
測試目標: http://localhost:3000
開始時間: 2024/1/1 12:00:00

[測試] 創建清單（只有 randomId）
✓ 清單創建成功
  隨機 ID: abc123xyz456
  分享網址: http://localhost:3000/pages/abc123xyz456
  過期時間: 2024/1/8 12:00:00

...

============================================================
測試結果摘要
============================================================
總測試數: 9
✓ 通過: 9
✗ 失敗: 0
⚠ 跳過: 0
```

### 顏色說明

- 🟢 **綠色** - 測試通過
- 🔴 **紅色** - 測試失敗
- 🟡 **黃色** - 警告或跳過的測試
- 🔵 **藍色** - 測試標題
- 🔷 **青色** - 區塊標題

## 常見問題

### 1. 連接錯誤

**問題**: `請求失敗: fetch failed`

**解決方法**:
- 確認 Next.js 應用程式正在運行
- 檢查 BASE_URL 是否正確
- 確認網路連接正常

### 2. 資料庫連接錯誤

**問題**: API 返回 500 錯誤

**解決方法**:
- 確認 `.env.local` 中的 `MONGODB_URI` 已正確設定
- 確認 MongoDB Atlas 連接字串有效
- 檢查資料庫網路存取設定（IP Whitelist）

### 3. 清理 API 需要認證

**問題**: 清理測試返回 401 錯誤

**解決方法**:
- 這是正常的，如果設定了 `CRON_SECRET` 環境變數
- 可以暫時移除認證檢查，或設定環境變數後在腳本中加入 Authorization header

### 4. 自訂 ID 格式錯誤

**問題**: 創建清單時返回格式錯誤

**解決方法**:
- 確認自訂 ID 只包含字母、數字、連字號(-)和底線(_)
- 不能包含空格或特殊字符

## 時間持續時間格式

API 現在支援靈活的時間格式 `expireDuration`，可以使用 `X天Y小時Z分鐘` 的格式：

### 支援的格式範例

```json
{
  "websiteList": [...],
  "expireDuration": "1天2小時30分鐘"  // 1天2小時30分鐘後過期
}
```

**格式說明：**
- `"1天2小時30分鐘"` - 完整格式
- `"2小時15分鐘"` - 只有小時和分鐘
- `"30分鐘"` - 只有分鐘
- `"3天"` - 只有天數
- `"5小時"` - 只有小時
- `"1 天 2 小時 30 分鐘"` - 支援空格（會自動移除）

**優先順序：**
1. `expireDuration`（如果提供）
2. `expireMinutes`（如果提供）
3. `expireDays`（如果提供，否則預設 7 天）

### 測試時間格式

```bash
# 測試各種時間格式
npm run test:duration

# 或直接執行
node scripts/test-duration-format.js
```

## 手動測試 API

除了使用測試腳本，你也可以使用以下工具手動測試：

### 使用 curl

```bash
# 創建清單（使用天數）
curl -X POST http://localhost:3000/api/lists \
  -H "Content-Type: application/json" \
  -d '{
    "websiteList": [
      {"title": "Google", "url": "https://www.google.com"},
      {"title": "GitHub", "url": "https://github.com"}
    ],
    "expireDays": 7
  }'

# 創建清單（使用時間格式：1天2小時30分鐘）
curl -X POST http://localhost:3000/api/lists \
  -H "Content-Type: application/json" \
  -d '{
    "websiteList": [
      {"title": "Google", "url": "https://www.google.com"},
      {"title": "GitHub", "url": "https://github.com"}
    ],
    "expireDuration": "1天2小時30分鐘"
  }'

# 創建清單（使用分鐘，用於測試）
curl -X POST http://localhost:3000/api/lists \
  -H "Content-Type: application/json" \
  -d '{
    "websiteList": [
      {"title": "Google", "url": "https://www.google.com"}
    ],
    "expireMinutes": 5
  }'

# 取得清單
curl http://localhost:3000/api/lists/YOUR_RANDOM_ID

# 更新自訂 ID
curl -X PUT http://localhost:3000/api/lists/YOUR_RANDOM_ID/custom-id \
  -H "Content-Type: application/json" \
  -d '{"customId": "my-custom-id"}'

# 更新清單內容
curl -X PUT http://localhost:3000/api/lists/YOUR_RANDOM_ID/update \
  -H "Content-Type: application/json" \
  -d '{
    "websiteList": [
      {"title": "Google", "url": "https://www.google.com"},
      {"title": "GitHub", "url": "https://github.com"},
      {"title": "Vercel", "url": "https://vercel.com"}
    ]
  }'
```

### 使用 Postman 或 Insomnia

1. 匯入以下 API 集合（或手動建立）：
   - POST `/api/lists` - 創建清單
   - GET `/api/lists/[id]` - 取得清單
   - PUT `/api/lists/[id]/custom-id` - 更新自訂 ID
   - PUT `/api/lists/[id]/update` - 更新清單內容
   - POST `/api/cleanup` - 清理過期清單

2. 設定環境變數：
   - `baseUrl`: `http://localhost:3000` 或你的部署網址

## 測試資料

測試腳本使用的預設網站列表：

```json
[
  {"title": "Google", "url": "https://www.google.com"},
  {"title": "GitHub", "url": "https://github.com"},
  {"title": "MDN Web Docs", "url": "https://developer.mozilla.org"}
]
```

## 注意事項

1. **測試資料**: 測試腳本會創建真實的清單資料到資料庫中
2. **清理**: 測試後可以手動清理測試資料，或等待過期後自動清理
3. **並發**: 不建議同時執行多個測試腳本實例
4. **環境**: 建議在開發環境中執行測試，避免影響生產資料

## 進階用法

### 只測試特定功能

你可以修改 `test-api.js` 腳本，註解掉不需要的測試：

```javascript
// 只測試創建和取得功能
const tests = [
  { name: '創建清單（只有 randomId）', fn: testCreateList },
  { name: '使用 randomId 取得清單', fn: testGetListByRandomId },
];
```

### 自訂測試資料

修改腳本開頭的 `TEST_WEBSITE_LIST` 變數：

```javascript
const TEST_WEBSITE_LIST = [
  { title: '你的網站', url: 'https://example.com' },
  // ... 更多網站
];
```

## 回報問題

如果測試失敗，請檢查：

1. Next.js 應用程式日誌
2. 資料庫連接狀態
3. 環境變數設定
4. API 端點是否正確部署

