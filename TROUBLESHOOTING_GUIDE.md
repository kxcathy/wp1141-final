# Telemetry 系統排查指南

本指南提供系統化的方法來診斷和解決 telemetry 系統的問題，減少不必要的 Vercel 部署次數。

## 📋 目錄

1. [快速開始：完整驗證流程](#快速開始完整驗證流程)
2. [部署前檢查清單](#部署前檢查清單)
3. [部署後驗證流程](#部署後驗證流程)
4. [Extension Heartbeat 完整驗證](#extension-heartbeat-完整驗證)
5. [測試工具說明](#測試工具說明)
6. [常見問題排查](#常見問題排查)
7. [逐步排查步驟](#逐步排查步驟)

---

## 🚀 快速開始：完整驗證流程

### 場景 A: 部署新功能後驗證

**目標：** 確認新部署的功能正常運作

```bash
# 1. 執行綜合測試（自動執行所有檢查）
npm run test:comprehensive

# 2. 如果所有測試通過 ✅，繼續下一步
# 3. 如果部分測試失敗 ❌，查看錯誤訊息，跳到 [常見問題排查](#常見問題排查)
```

**預期結果：**
- ✅ 所有測試通過（5/5）
- 如果看到 "API 路由尚未部署" 的提示，這是正常的（新 API 需要部署）

---

### 場景 B: Extension Heartbeat 不工作

**目標：** 確認 Extension 能正確發送 heartbeat 並更新資料

**完整流程：**

1. **檢查 Extension Console**
   - 打開 Chrome Extension Service Worker console
   - 操作 Extension（建立/刪除清單）
   - 應該看到：`[Telemetry] ✅ Heartbeat 成功`

2. **驗證資料寫入**
   ```bash
   # 從 Extension console 複製 UUID
   curl https://wp1141-final.vercel.app/api/debug/user/YOUR-UUID
   ```
   - 檢查 `lastActiveAt` 是否是最新的時間戳

3. **檢查統計頁面**
   - 訪問 `https://wp1141-final.vercel.app/monitor`
   - 確認資料有更新

**如果失敗：** 跳到 [Extension Heartbeat 完整驗證](#extension-heartbeat-完整驗證)

---

## ✅ 部署前檢查清單

在推送到 Vercel 之前，請確認以下項目：

### 1. 本地測試通過

```bash
# 啟動本地伺服器
npm run dev

# 在另一個終端執行測試
npm run test:comprehensive:local
```

**檢查項目：**
- ✅ 所有測試通過（5/5）
- ✅ 沒有語法錯誤
- ✅ API 路由正常運作

**注意：** 本地環境下，健康檢查可能顯示 "降級 ⚠️" 狀態，這是**正常的**：
- 如果只是 `環境變數配置` 顯示警告，且 `TELEMETRY_API_BASE` 未設定
- `TELEMETRY_API_BASE` 只在 Extension 中使用，API 端不需要
- Extension 在本地開發時會使用硬編碼的 `http://localhost:3000/api`
- 只要 `MONGODB_URI` 和 `資料庫連接` 都正常，就可以繼續開發

**如果失敗：**
- 檢查程式碼是否有語法錯誤
- 確認 MongoDB 連接正常（`npm run check:mongodb`）
- 查看測試輸出的錯誤訊息
- 如果 `資料庫連接` 失敗，需要檢查 `MONGODB_URI` 環境變數

---

### 2. Extension 配置正確

**檢查 `extension/background.js`：**

```javascript
// 本地開發時
const TELEMETRY_API_BASE = 'http://localhost:3000/api';

// 部署到 Vercel 後
const TELEMETRY_API_BASE = 'https://wp1141-final.vercel.app/api';
```

**檢查 `extension/manifest.json`：**

```json
{
  "host_permissions": [
    "https://wp1141-final.vercel.app/*",
    "http://localhost:3000/*"
  ]
}
```

---

### 3. 環境變數已設定

**本地（`.env.local`）：**
```bash
MONGODB_URI=mongodb+srv://...
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

**Vercel（Dashboard → Settings → Environment Variables）：**
```bash
MONGODB_URI=mongodb+srv://...
NEXT_PUBLIC_APP_URL=https://wp1141-final.vercel.app
```

---

## 🔍 部署後驗證流程

部署到 Vercel 後，按照以下步驟驗證：

### Step 1: 快速健康檢查

```bash
# 方法 1: 使用 curl
curl https://wp1141-final.vercel.app/api/health

# 方法 2: 在瀏覽器訪問
# https://wp1141-final.vercel.app/api/health

# 方法 3: 使用測試腳本
npm run test:comprehensive
```

**預期結果：**

**本地環境：**
```json
{
  "status": "healthy",  // 或 "degraded"（如果只有環境變數警告）
  "checks": {
    "environment": { 
      "status": "ok",  // 或 "warning"（如果 TELEMETRY_API_BASE 未設定）
      "note": "本地環境：TELEMETRY_API_BASE 是可選的（Extension 中硬編碼 URL）"
    },
    "database": { "connected": true, "readWrite": "ok" },
    "vercel": { "status": "not-vercel" }
  }
}
```

**Vercel 生產環境：**
```json
{
  "status": "healthy",
  "checks": {
    "environment": { "status": "ok" },
    "database": { "connected": true, "readWrite": "ok" },
    "vercel": { "status": "ok" }
  }
}
```

**如果失敗：**
- `status: "unhealthy"` → 查看 `checks` 中的錯誤訊息
- `status: "degraded"` + 只有環境變數警告 → **本地環境下這是正常的**，可以忽略
- `database.connected: false` → 跳到 [MongoDB 連接問題](#問題-2-mongodb-連接問題)
- 返回 HTML（404）→ API 路由尚未部署，需要重新部署

---

### Step 2: 端到端測試

```bash
curl -X POST https://wp1141-final.vercel.app/api/debug/test-e2e
```

**預期結果：**
```json
{
  "overall": "passed",
  "summary": { "passed": 4, "total": 4 },
  "tests": {
    "install": { "status": "passed" },
    "active": { "status": "passed" },
    "pageview": { "status": "passed" },
    "verification": { "status": "passed" }
  }
}
```

**如果失敗：**
- 查看 `tests` 中哪個測試失敗
- 檢查錯誤訊息，跳到對應的 [常見問題](#常見問題排查)

---

### Step 3: 綜合診斷

```bash
curl https://wp1141-final.vercel.app/api/debug/diagnose
```

**預期結果：**
```json
{
  "health": { "status": "healthy", "issuesCount": 0 },
  "checks": {
    "environment": { "MONGODB_URI": "✅ Set" },
    "database": { "connection": "✅ Connected" },
    "recentActivity": { "count": 5 }
  },
  "issues": [],
  "warnings": []
}
```

**如果發現問題：**
- 查看 `issues` 陣列中的問題（必須解決）
- 查看 `warnings` 陣列中的警告（需要注意）
- 根據問題類型跳到對應的解決方案

---

### Step 4: 驗證 Extension 實際運作

**這是最重要的步驟！** API 測試通過不代表 Extension 能正常運作。

#### 4.1 檢查 Extension Console

1. 打開 Chrome Extension Service Worker console：
   - `chrome://extensions/` → 找到 "Tab Organizer"
   - 點擊 "Service Worker" 或 "背景頁面"
   - 打開 Console

2. 操作 Extension：
   - 建立一個新清單
   - 或刪除一個清單
   - 或新增分頁到清單

3. 查看 Logs，應該看到：
   ```
   [Telemetry] existing user id: 1493af64-224e-4b93-bc5c-f582c2935f35
   [Telemetry] sending heartbeat with stats: {listCount: 10, publishedCount: 3, tabCount: 107}
   [Telemetry] API URL: https://wp1141-final.vercel.app/api/track/active
   [Telemetry] Response status: 200
   [Telemetry] Response ok: true
   [Telemetry] ✅ Heartbeat 成功: 活動記錄已更新
   [Telemetry] ✅ Heartbeat 完成，lastPing 已更新: 2025-12-17T15:14:18.489Z
   ```

**如果看到錯誤：**
- `Failed to fetch` → 跳到 [Extension 無法連接 API](#問題-3-extension-無法連接到-api)
- `Non-200 response` → 查看錯誤訊息，檢查 API 端點

---

#### 4.2 驗證資料確實寫入

從 Extension console 複製 UUID（例如：`1493af64-224e-4b93-bc5c-f582c2935f35`），然後：

```bash
curl https://wp1141-final.vercel.app/api/debug/user/1493af64-224e-4b93-bc5c-f582c2935f35
```

**預期結果：**
```json
{
  "success": true,
  "data": {
    "uuid": "1493af64-224e-4b93-bc5c-f582c2935f35",
    "lastActiveAt": "2025-12-17T15:14:18.489Z",  // ← 應該是最新的時間戳
    "stats": {
      "listCount": 10,
      "publishedCount": 3,
      "tabCount": 107
    }
  }
}
```

**檢查重點：**
- ✅ `lastActiveAt` 是否是最新的（與 Extension console 中的時間一致）
- ✅ `stats` 是否正確（與 Extension console 中的資料一致）
- ✅ `meta.topDomains` 是否存在（如果有）

**如果 `lastActiveAt` 是舊的：**
- 表示 API 沒有成功更新資料
- 檢查 Vercel Logs 查看是否有錯誤
- 跳到 [Heartbeat 成功但資料沒更新](#問題-1-extension-heartbeat-成功但資料沒更新)

---

#### 4.3 檢查統計頁面

訪問 `https://wp1141-final.vercel.app/monitor`，確認：
- Overview 中的數字有更新
- 如果剛剛建立了清單，`totalLists` 應該增加
- 如果剛剛發送了 heartbeat，`weeklyActiveUsers` 可能有變化

**如果頁面顯示舊資料：**
- 可能是前端快取問題，嘗試硬重新整理（Ctrl+Shift+R）
- 或檢查 `/api/stats/overview` 的聚合邏輯

---

## 🔄 Extension Heartbeat 完整驗證

當 Extension heartbeat 不工作時，按照以下步驟完整驗證：

### 驗證流程圖

```
Extension Console
    ↓
[有看到 heartbeat log?]
    ├─ 否 → 檢查 Extension 配置和 Service Worker
    └─ 是 ↓
[heartbeat 成功?]
    ├─ 否 → 檢查 API URL 和網路連接
    └─ 是 ↓
[資料庫有更新?]
    ├─ 否 → 檢查 API 邏輯和 Vercel Logs
    └─ 是 ↓
[統計頁面有更新?]
    ├─ 否 → 檢查聚合邏輯
    └─ 是 ✅ 完成！
```

---

### 步驟 1: 確認 Extension 有發送請求

**檢查 Extension Service Worker Console：**

1. 打開 `chrome://extensions/`
2. 找到 "Tab Organizer"
3. 點擊 "Service Worker" 打開 console
4. 操作 Extension（建立/刪除清單）

**應該看到的 Logs：**
```
[Telemetry] existing user id: YOUR-UUID
[Telemetry] sending heartbeat with stats: {...}
[Telemetry] API URL: https://wp1141-final.vercel.app/api/track/active
```

**如果沒有看到這些 logs：**
- Extension 可能沒有正確載入
- 檢查 `extension/background.js` 是否有語法錯誤
- 重新載入 Extension（點擊重新載入圖示）

---

### 步驟 2: 確認請求成功

**檢查 Extension Console 的 Response：**

應該看到：
```
[Telemetry] Response status: 200
[Telemetry] Response ok: true
[Telemetry] ✅ Heartbeat 成功: 活動記錄已更新
```

**如果看到錯誤：**
- `Failed to fetch` → 網路問題或 API URL 錯誤
- `Non-200 response` → API 返回錯誤，查看錯誤訊息
- 跳到 [Extension 無法連接 API](#問題-3-extension-無法連接到-api)

---

### 步驟 3: 驗證資料寫入資料庫

**使用 Debug API 檢查：**

```bash
# 從 Extension console 複製 UUID
curl https://wp1141-final.vercel.app/api/debug/user/YOUR-UUID
```

**檢查：**
- `lastActiveAt` 是否是最新的時間戳
- `stats` 是否與 Extension console 中的一致

**如果資料沒有更新：**
- 檢查 Vercel Logs 查看 API 是否有錯誤
- 跳到 [Heartbeat 成功但資料沒更新](#問題-1-extension-heartbeat-成功但資料沒更新)

---

### 步驟 4: 檢查統計頁面

訪問 `https://wp1141-final.vercel.app/monitor`，確認資料有更新。

**如果頁面顯示舊資料：**
- 可能是前端快取，嘗試硬重新整理
- 或檢查 `/api/stats/overview` 的聚合邏輯

---

## 🔧 測試工具說明

### 1. 綜合測試腳本（推薦）

**用途：** 自動執行所有測試並提供詳細報告

```bash
# 本地測試
npm run test:comprehensive:local

# Vercel 測試
npm run test:comprehensive
```

**測試項目：**
1. 健康檢查 (`/api/health`)
2. 端到端測試 (`/api/debug/test-e2e`)
3. 綜合診斷 (`/api/debug/diagnose`)
4. 追蹤 API (`/api/track/*`)
5. 統計 API (`/api/stats/*`)

**輸出範例：**
```
🧪 綜合 Telemetry 測試開始
📍 測試目標: https://wp1141-final.vercel.app

============================================================
  1. 健康檢查 (Health Check)
============================================================

✅ Health Check API 可訪問
✅ 資料庫連接
✅ 環境變數配置
整體狀態: 健康 ✅

通過: 5/5
✨ 所有測試通過！
```

---

### 2. `/api/health` (GET)

**用途：** 快速檢查系統健康狀態

**檢查項目：**
- 環境變數配置
- MongoDB 連接
- 資料庫讀寫能力
- Vercel headers

**使用時機：**
- 部署後立即檢查
- 懷疑系統有問題時
- 定期健康監控

**範例：**
```bash
curl https://wp1141-final.vercel.app/api/health
```

---

### 3. `/api/debug/test-e2e` (POST)

**用途：** 端到端測試完整 telemetry 流程

**測試流程：**
1. 模擬 install 請求
2. 模擬 active heartbeat 請求
3. 模擬 pageview 請求
4. 驗證資料是否正確寫入
5. 自動清理測試資料

**使用時機：**
- 部署新版本後驗證
- 懷疑 API 邏輯有問題
- 需要確認資料寫入是否正常

**範例：**
```bash
curl -X POST https://wp1141-final.vercel.app/api/debug/test-e2e
```

---

### 4. `/api/debug/diagnose` (GET)

**用途：** 綜合診斷所有可能的問題

**參數：**
- `uuid` (可選): 診斷特定用戶的資料

**診斷項目：**
- 環境變數配置
- MongoDB 連接和讀寫
- 特定用戶資料狀態（如果提供 UUID）
- 最近的 API 活動
- WebStat 資料
- Vercel 環境檢查

**使用時機：**
- 需要詳細的系統狀態
- 排查特定用戶的問題
- 發現異常時深入調查

**範例：**
```bash
# 一般診斷
curl https://wp1141-final.vercel.app/api/debug/diagnose

# 診斷特定用戶
curl https://wp1141-final.vercel.app/api/debug/diagnose?uuid=YOUR-UUID
```

---

### 5. `/api/debug/user/[uuid]` (GET)

**用途：** 檢查特定用戶的資料

**使用時機：**
- Extension 顯示 heartbeat 成功，但資料沒更新
- 需要驗證特定用戶的資料狀態

**範例：**
```bash
curl https://wp1141-final.vercel.app/api/debug/user/1493af64-224e-4b93-bc5c-f582c2935f35
```

**預期結果：**
```json
{
  "success": true,
  "data": {
    "uuid": "1493af64-224e-4b93-bc5c-f582c2935f35",
    "lastActiveAt": "2025-12-17T15:14:18.489Z",
    "stats": { "listCount": 10, "publishedCount": 3, "tabCount": 107 }
  }
}
```

---

### 6. `/api/debug/stats` (GET)

**用途：** 檢查資料庫整體狀態

**使用時機：**
- 查看最近的用戶活動
- 檢查資料庫中是否有資料

**範例：**
```bash
curl https://wp1141-final.vercel.app/api/debug/stats
```

---

### 7. `/api/debug/raw-stats` (GET)

**用途：** 取得原始統計資料（未經聚合），用於驗證統計 API 的計算是否正確

**使用時機：**
- 懷疑 monitor 頁面顯示的資料不正確
- 需要驗證統計 API 的聚合邏輯
- 需要查看每個用戶的詳細資料

**範例：**
```bash
curl https://wp1141-final.vercel.app/api/debug/raw-stats | jq '.'
```

**返回資料包含：**
- 每個用戶的完整資料（stats, geo, lastActiveAt）
- 手動計算的統計（用於與 Overview API 比較）
- WebStat 的詳細記錄

---

### 8. 統計資料驗證腳本

**用途：** 自動驗證統計資料的一致性

**使用方法：**
```bash
# Vercel
npm run verify:stats

# 本地
npm run verify:stats:local
```

**功能：**
- 比較 Overview API 和原始資料計算的結果
- 顯示每個用戶的詳細資料
- 檢查資料一致性

**使用時機：**
- 懷疑 monitor 頁面顯示的資料不正確
- 部署後驗證統計功能正常
- 需要排查統計資料問題

---

## 🐛 常見問題排查

### 問題 1: Extension Heartbeat 成功但資料沒更新

**症狀：**
- Extension console 顯示 `✅ Heartbeat 成功`
- 但 `/api/debug/stats` 或 `/monitor` 頁面資料沒有變化

**完整排查步驟：**

#### Step 1: 驗證資料確實寫入

```bash
# 從 Extension console 複製 UUID
curl https://wp1141-final.vercel.app/api/debug/user/YOUR-UUID
```

**檢查：**
- `lastActiveAt` 是否是最新的時間戳
- 如果是最新的 → 資料有寫入，問題可能在聚合查詢
- 如果是舊的 → 資料沒有寫入，繼續下一步

---

#### Step 2: 檢查 API 是否真的更新了資料

```bash
# 執行端到端測試
curl -X POST https://wp1141-final.vercel.app/api/debug/test-e2e
```

**如果 E2E 測試通過：**
- API 邏輯正常，問題可能在 Extension 發送的資料格式
- 繼續 Step 3

**如果 E2E 測試失敗：**
- API 邏輯有問題，查看錯誤訊息
- 檢查 Vercel Logs

---

#### Step 3: 檢查 Extension 發送的資料格式

1. 打開 Extension Service Worker console
2. 查看 `[Telemetry] sending heartbeat with stats:` 的 log
3. 確認格式是否正確：

**正確格式：**
```javascript
{
  uuid: "1493af64-224e-4b93-bc5c-f582c2935f35",
  stats: {
    listCount: 10,
    publishedCount: 3,
    tabCount: 107
  },
  meta: {
    platform: "win",
    topDomains: {
      "youtube.com": 5,
      "github.com": 3
    }
  }
}
```

**如果格式不正確：**
- 檢查 `extension/background.js` 中的 `computeTelemetryStats()` 函數
- 確認資料計算邏輯正確

---

#### Step 4: 檢查 Vercel Logs

1. 前往 Vercel Dashboard
2. 選擇專案 → Functions → Logs
3. 查看 `/api/track/active` 的 logs
4. 尋找 `[API] Active tracking` 的日誌訊息

**應該看到的 Logs：**
```
[API] Active tracking - 準備更新資料: { uuid: "...", updateData: {...} }
[API] Active tracking - 更新成功: { uuid: "...", lastActiveAt: "...", stats: {...} }
```

**如果看到錯誤：**
- 查看錯誤訊息
- 可能是資料驗證失敗或資料庫寫入失敗

---

**可能原因：**
- Extension 發送的 UUID 與資料庫中的不一致
- API 更新成功但查詢時使用了不同的排序/過濾條件
- 資料格式不符合 Schema 驗證

**解決方案：**
- 使用 `/api/debug/user/[uuid]` 確認資料確實更新了
- 檢查 `/api/stats/overview` 的聚合邏輯是否正確
- 確認 Extension 發送的 UUID 與資料庫中的一致

---

### 問題 2: MongoDB 連接問題

**症狀：**
- `/api/health` 顯示 `database.connected: false`
- API 返回 500 錯誤
- Logs 顯示 `MongoServerError: bad auth`

**排查步驟：**

#### Step 1: 檢查本地環境變數

```bash
# 檢查 MongoDB 連接
npm run check:mongodb

# 診斷 URI 格式
npm run diagnose:mongodb
```

---

#### Step 2: 檢查 Vercel 環境變數

1. 前往 Vercel Dashboard
2. Settings → Environment Variables
3. 確認 `MONGODB_URI` 已設定
4. 確認格式正確（包含 username, password, host, database）

**正確格式範例：**
```
mongodb+srv://username:password@cluster.mongodb.net/database?retryWrites=true&w=majority
```

---

#### Step 3: 檢查 MongoDB Atlas IP 白名單

1. 前往 MongoDB Atlas Dashboard
2. Network Access → IP Access List
3. 確認 Vercel 的 IP 範圍已加入白名單
4. 或暫時允許所有 IP (`0.0.0.0/0`)

**注意：** 允許所有 IP 僅適用於開發階段，生產環境應該限制 IP 範圍。

---

**解決方案：**
- 修正 `MONGODB_URI` 格式
- 更新 MongoDB Atlas IP 白名單
- 確認 MongoDB 用戶權限正確

---

### 問題 3: Extension 無法連接到 API

**症狀：**
- Extension console 顯示 `Failed to fetch`
- Network 請求失敗

**排查步驟：**

#### Step 1: 檢查 Extension 的 API URL

打開 `extension/background.js`，確認：

```javascript
// 本地開發時
const TELEMETRY_API_BASE = 'http://localhost:3000/api';

// 部署到 Vercel 後
const TELEMETRY_API_BASE = 'https://wp1141-final.vercel.app/api';
```

**確認：**
- URL 格式正確（包含 `/api`）
- 沒有多餘的斜線
- 協議正確（`https://` 不是 `http://`）

---

#### Step 2: 檢查 Extension 的 Host Permissions

打開 `extension/manifest.json`，確認：

```json
{
  "host_permissions": [
    "https://wp1141-final.vercel.app/*",
    "http://localhost:3000/*"
  ]
}
```

**確認：**
- 包含 API 的完整域名
- 協議正確（`https://`）
- 有 `/*` 後綴

---

#### Step 3: 測試 API 是否可訪問

```bash
# 測試健康檢查
curl https://wp1141-final.vercel.app/api/health

# 測試追蹤 API
curl -X POST https://wp1141-final.vercel.app/api/track/install \
  -H "Content-Type: application/json" \
  -d '{"uuid":"test-123"}'
```

**如果 curl 可以訪問但 Extension 不行：**
- 可能是 `host_permissions` 設定錯誤
- 重新載入 Extension

---

#### Step 4: 檢查 CORS

Extension 的請求通常不會有 CORS 問題（因為是 extension context），但如果 API 返回 CORS 錯誤：

1. 檢查 API route 的 CORS 設定
2. 確認 `Access-Control-Allow-Origin` header 正確

---

**解決方案：**
- 更新 `TELEMETRY_API_BASE` 為正確的 URL
- 更新 `manifest.json` 的 `host_permissions`
- 確認 Vercel 部署成功且 API 可訪問
- 重新載入 Extension

---

### 問題 4: Monitor 頁面顯示的資料不正確

**症狀：**
- Extension heartbeat 成功，資料已寫入資料庫
- `/api/debug/user/[uuid]` 顯示資料已更新
- 但 `/monitor` 頁面顯示的統計資料不正確

**完整排查步驟：**

#### Step 1: 使用驗證腳本檢查資料一致性

```bash
# Vercel
npm run verify:stats

# 本地
npm run verify:stats:local
```

這個腳本會：
- 比較 Overview API 和原始資料計算的結果
- 顯示每個用戶的詳細資料
- 檢查資料一致性

**預期結果：**
- ✅ 所有統計資料一致
- 如果看到不一致，查看差異在哪裡

---

#### Step 2: 手動驗證 Overview API

```bash
# 取得 Overview 統計
curl https://wp1141-final.vercel.app/api/stats/overview | jq '.data'

# 取得原始資料
curl https://wp1141-final.vercel.app/api/debug/raw-stats | jq '.data.manualCalculations'
```

**比較：**
- `totalLists` vs `manualCalculations.totalLists`
- `totalPublishedLists` vs `manualCalculations.publishedLists`
- `totalTabs` vs `manualCalculations.totalTabs`
- `weeklyActiveUsers` vs `weeklyActiveUsers`

---

#### Step 3: 檢查每個用戶的資料

```bash
curl https://wp1141-final.vercel.app/api/debug/raw-stats | jq '.data.users[] | {
  uuid: .uuid,
  lastActiveAt: .lastActiveAt,
  stats: .stats,
  isWeeklyActive: .isWeeklyActive
}'
```

**檢查：**
- 每個用戶的 `stats` 是否正確
- `isWeeklyActive` 是否正確（過去 7 天內有活動）
- 是否有用戶的資料格式不正確

---

#### Step 4: 檢查聚合邏輯

如果驗證腳本顯示不一致，檢查：

1. **總清單數計算：**
   ```bash
   # Overview API 使用聚合查詢
   # 原始資料使用 reduce 計算
   # 兩者應該一致
   ```

2. **週活躍用戶計算：**
   ```bash
   # 檢查時間範圍是否正確（過去 7 天）
   curl https://wp1141-final.vercel.app/api/debug/raw-stats | jq '.data.weeklyActiveThreshold'
   ```

3. **資料格式問題：**
   - 某些用戶的 `stats` 可能為 `null` 或 `undefined`
   - 檢查是否有用戶缺少 `stats` 欄位

---

#### Step 5: 檢查前端顯示邏輯

如果 API 資料正確，但 monitor 頁面顯示錯誤：

1. **檢查前端快取：**
   - 嘗試硬重新整理（Ctrl+Shift+R）
   - 檢查瀏覽器開發者工具的 Network 標籤

2. **檢查前端程式碼：**
   - 查看 `/app/monitor/page.tsx`
   - 確認資料顯示邏輯正確

---

**解決方案：**
- 如果 API 資料正確 → 檢查前端顯示邏輯
- 如果 API 資料不正確 → 檢查聚合查詢邏輯
- 如果原始資料不正確 → 檢查資料寫入邏輯

---

### 問題 5: 資料寫入但查詢不到

**症狀：**
- `/api/debug/user/[uuid]` 顯示資料已更新
- 但 `/api/stats/overview` 或 `/monitor` 頁面顯示舊資料

**排查步驟：**

#### Step 1: 檢查聚合邏輯

查看 `/api/stats/overview` 的程式碼，確認：
- 聚合查詢的條件正確
- 時間範圍設定正確
- 沒有過濾掉新資料

---

#### Step 2: 檢查時間範圍

某些統計可能只計算特定時間範圍內的資料：
- 確認 `lastActiveAt` 在計算範圍內
- 檢查是否有時間過濾條件

---

#### Step 3: 檢查資料格式

使用 `/api/debug/diagnose?uuid=YOUR-UUID` 查看用戶資料，確認：
- 資料格式符合聚合查詢的預期
- 沒有缺少必要欄位

---

**解決方案：**
- 修正聚合查詢的邏輯
- 確認時間範圍設定正確
- 檢查資料格式是否符合預期

---

## 📝 逐步排查步驟

當遇到問題時，按照以下步驟系統化排查：

### Step 1: 快速健康檢查

```bash
# 本地
curl http://localhost:3000/api/health

# Vercel
curl https://wp1141-final.vercel.app/api/health
```

**如果健康檢查失敗：**
- 查看錯誤訊息
- 跳到對應的 [常見問題](#常見問題排查) 章節

---

### Step 2: 端到端測試

```bash
# 本地
curl -X POST http://localhost:3000/api/debug/test-e2e

# Vercel
curl -X POST https://wp1141-final.vercel.app/api/debug/test-e2e
```

**如果 E2E 測試失敗：**
- 查看哪個測試失敗（install, active, pageview, verification）
- 查看錯誤訊息
- 跳到對應的 [常見問題](#常見問題排查) 章節

---

### Step 3: 綜合診斷

```bash
# 一般診斷
curl https://wp1141-final.vercel.app/api/debug/diagnose

# 如果有特定 UUID，診斷該用戶
curl https://wp1141-final.vercel.app/api/debug/diagnose?uuid=YOUR-UUID
```

**查看診斷結果：**
- `issues`: 必須解決的問題
- `warnings`: 需要注意的警告
- `checks`: 各項檢查的詳細結果

---

### Step 4: 檢查特定用戶資料

如果 Extension 顯示 heartbeat 成功，但資料沒更新：

```bash
# 從 Extension console 複製 UUID
curl https://wp1141-final.vercel.app/api/debug/user/YOUR-UUID
```

**檢查：**
- `lastActiveAt` 是否是最新的
- `stats` 是否正確
- `meta.topDomains` 是否正確

---

### Step 5: 檢查 Vercel Logs

如果以上步驟都正常，但 Extension 仍然有問題：

1. 前往 Vercel Dashboard
2. 選擇專案 → Functions → Logs
3. 查看 `/api/track/active` 的 logs
4. 尋找錯誤或警告訊息

**應該看到的 Logs：**
```
[API] Active tracking - 準備更新資料: { uuid: "...", updateData: {...} }
[API] Active tracking - 更新成功: { uuid: "...", lastActiveAt: "...", stats: {...} }
```

---

### Step 6: 使用綜合測試腳本

執行完整的測試套件：

```bash
# 本地
npm run test:comprehensive:local

# Vercel
npm run test:comprehensive
```

這個腳本會自動執行所有測試並提供詳細報告。

---

## 🎯 最佳實踐

### 1. 部署前本地測試

**流程：**
```bash
# 1. 啟動本地伺服器
npm run dev

# 2. 在另一個終端執行測試
npm run test:comprehensive:local

# 3. 確認所有測試通過後再部署
```

**檢查項目：**
- ✅ 所有測試通過（5/5）
- ✅ 沒有語法錯誤
- ✅ Extension 配置正確

---

### 2. 部署後立即驗證

**流程：**
```bash
# 1. 等待 Vercel 部署完成
# 2. 執行綜合測試
npm run test:comprehensive

# 3. 如果測試通過，繼續驗證 Extension
# 4. 如果測試失敗，查看錯誤訊息並修復
```

**檢查項目：**
- ✅ 健康檢查通過
- ✅ 端到端測試通過
- ✅ Extension 能正常發送 heartbeat

---

### 3. Extension Heartbeat 驗證

**完整流程：**
1. 操作 Extension（建立/刪除清單）
2. 檢查 Extension Console 的 logs
3. 驗證資料寫入（使用 `/api/debug/user/[uuid]`）
4. 檢查統計頁面（`/monitor`）

**確認項目：**
- ✅ Extension console 顯示 heartbeat 成功
- ✅ 資料庫中的 `lastActiveAt` 是最新的
- ✅ 統計頁面顯示正確的資料

---

### 4. 定期監控

**建議：**
- 定期檢查 `/api/health` 和 `/api/debug/diagnose`
- 監控 Vercel Logs 中的錯誤
- 檢查 `/monitor` 頁面的資料是否正常更新

---

## 📞 需要幫助？

如果按照本指南排查後仍無法解決問題，請提供以下資訊：

1. **健康檢查結果** (`/api/health`)
2. **端到端測試結果** (`/api/debug/test-e2e`)
3. **綜合診斷結果** (`/api/debug/diagnose`)
4. **Extension console 的 logs**（包含 UUID 和 heartbeat 訊息）
5. **Vercel Functions logs**（如果有的話）
6. **特定用戶的資料** (`/api/debug/user/[uuid]`)

這些資訊可以幫助快速定位問題所在。

---

## 📚 相關資源

- [NEW_PAGES_AND_API.md](./NEW_PAGES_AND_API.md) - API 端點說明
- [new-pages-plan.md](./new-pages-plan.md) - 專案規劃文件
