# 測試 Visitor 和 Page Views 機制

## 快速測試

### 方法 1: 使用測試腳本（推薦）

```bash
# 本地測試
npm run test:pageview

# 或指定 URL
node scripts/test-pageview-tracking.js http://localhost:3000
node scripts/test-pageview-tracking.js https://wp1141-final.vercel.app
```

### 方法 2: 使用 curl 手動測試

#### 測試 1: 第一次請求（新訪客）

```bash
curl -X POST http://localhost:3000/api/track/pageview \
  -H "Content-Type: application/json" \
  -H "User-Agent: Test-Bot/1.0" \
  | jq
```

**預期結果：**
- `success: true`
- `pageViews: 1`
- `visitors: 1`
- `isNewVisitor: true`

#### 測試 2: 第二次請求（相同 User-Agent，不應是新訪客）

```bash
curl -X POST http://localhost:3000/api/track/pageview \
  -H "Content-Type: application/json" \
  -H "User-Agent: Test-Bot/1.0" \
  | jq
```

**預期結果：**
- `success: true`
- `pageViews: 2`（增加 1）
- `visitors: 1`（**不變**，因為是相同訪客）
- `isNewVisitor: false`

#### 測試 3: 不同的 User-Agent（新訪客）

```bash
curl -X POST http://localhost:3000/api/track/pageview \
  -H "Content-Type: application/json" \
  -H "User-Agent: Different-Bot/2.0" \
  | jq
```

**預期結果：**
- `success: true`
- `pageViews: 3`（增加 1）
- `visitors: 2`（**增加 1**，因為是不同的訪客）
- `isNewVisitor: true`

#### 測試 4: 檢查今天的統計

```bash
curl http://localhost:3000/api/track/pageview | jq
```

**預期結果：**
- `pageViews: 3`
- `visitors: 2`

### 方法 3: 在瀏覽器中測試

1. **打開瀏覽器開發者工具（F12）**
2. **清除 sessionStorage**（避免重複追蹤）：
   ```javascript
   sessionStorage.clear();
   ```
3. **訪問頁面**（例如 `http://localhost:3000`）
4. **檢查 Console**，應該看到：
   ```
   [Landing Page] 頁面瀏覽追蹤成功: {date: "2025-12-18", pageViews: 1, visitors: 1, isNewVisitor: true}
   ```
5. **重新整理頁面**（F5）
   - 應該看到 `isNewVisitor: false`（因為是相同訪客）
   - `pageViews` 會增加，但 `visitors` 不變
6. **使用無痕模式或不同瀏覽器**訪問
   - 應該看到 `isNewVisitor: true`
   - `visitors` 會增加

## 測試腳本說明

`scripts/test-pageview-tracking.js` 會自動執行以下測試：

1. **第一次請求**：驗證新訪客邏輯
2. **第二次請求（相同 User-Agent）**：驗證訪客去重邏輯
3. **第三次請求（不同 User-Agent）**：驗證不同訪客的識別
4. **統計檢查**：驗證最終統計數據

## 預期行為

### Page Views（頁面瀏覽數）
- **每次請求都 +1**（無論是否為新訪客）
- 用於追蹤總頁面瀏覽次數

### Visitors（訪客數）
- **只有新訪客才 +1**
- 使用 **IP + User-Agent** 組合來識別訪客
- 同一天內，相同的 IP + User-Agent 組合只計算一次

### 去重機制
- **識別方式**：`visitorKey = IP + User-Agent（前 50 字元）`
- **儲存方式**：使用 MongoDB 的 `$addToSet` 確保唯一性
- **判斷邏輯**：如果 `visitorKey` 已存在於當天的 `visitorKeys` 陣列中，則不是新訪客

## 常見問題

### Q: 為什麼 `pageViews` 會增加 2？
**A:** 這通常是因為 React Strict Mode 在開發環境中會執行兩次 `useEffect`。我們已經使用 `sessionStorage` 來防止重複追蹤。

### Q: 為什麼 `visitors` 和 `pageViews` 同步增加？
**A:** 這表示去重邏輯沒有正常工作。可能的原因：
1. IP 地址無法正確取得（本地環境可能沒有 `x-forwarded-for` header）
2. `visitorKeys` 陣列的更新邏輯有問題

### Q: 如何檢查資料庫中的實際資料？
**A:** 使用 debug API：
```bash
curl http://localhost:3000/api/debug/raw-stats | jq '.data.webStats'
```

### Q: 本地環境和 Vercel 環境的差異？
**A:** 
- **本地環境**：可能沒有 `x-forwarded-for` header，會使用 `'local'` 作為 IP
- **Vercel 環境**：有完整的 IP headers（`x-forwarded-for`, `x-vercel-ip-country` 等）

## 進階測試

### 測試多個不同的 User-Agent

```bash
# 測試 1
curl -X POST http://localhost:3000/api/track/pageview \
  -H "User-Agent: Chrome/120.0" | jq

# 測試 2
curl -X POST http://localhost:3000/api/track/pageview \
  -H "User-Agent: Firefox/121.0" | jq

# 測試 3
curl -X POST http://localhost:3000/api/track/pageview \
  -H "User-Agent: Safari/17.0" | jq
```

每個不同的 User-Agent 應該被視為不同的訪客。

### 測試 IP 地址差異

在本地環境，可以模擬不同的 IP：

```bash
curl -X POST http://localhost:3000/api/track/pageview \
  -H "X-Forwarded-For: 192.168.1.1" \
  -H "User-Agent: Test-Bot/1.0" | jq

curl -X POST http://localhost:3000/api/track/pageview \
  -H "X-Forwarded-For: 192.168.1.2" \
  -H "User-Agent: Test-Bot/1.0" | jq
```

不同的 IP 應該被視為不同的訪客（即使 User-Agent 相同）。

## 驗證結果

執行測試後，可以檢查：

1. **API 回應**：確認 `pageViews` 和 `visitors` 的變化
2. **資料庫記錄**：使用 `/api/debug/raw-stats` 查看實際儲存的資料
3. **Monitor 頁面**：查看 `/monitor` 頁面是否正確顯示統計數據

## 相關檔案

- **API 端點**：`app/api/track/pageview/route.ts`
- **測試腳本**：`scripts/test-pageview-tracking.js`
- **日期工具**：`lib/utils/date.ts`
- **資料模型**：`lib/models/WebStat.ts`
