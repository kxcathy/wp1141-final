# New Pages & API Overview
<!-- new line for push 6.0-->

## Pages

- **`/` (Landing Page)**
  - 說明 Tab Organizer 功能。
  - CTA：
    - **Download Extension** → 連到 Chrome Web Store。
    - **View Live Stats** → 連到 `/monitor`。
  - 掛載時會打 `POST /api/track/pageview` 記錄網站流量。

- **`/monitor` (Live Usage Dashboard)**
  - 顯示從 MongoDB 聚合而來的統計：
    - **Overview**：Total Installs、Weekly Active Users、Website Visitors、Total Lists、Published Lists、Estimated Memory Saved。
    - **Trends**：最近 30 天的每日累積用戶、累積清單、Visitors、Page Views（表格 + 最新一天摘要）。
    - **Geo Distribution**：各國用戶數、台灣比例、Top Countries。
    - **Top Domains**：熱門網域排名 + 簡單長條視覺化。

---

## Tracking API (Extension / Web 使用)

- **`POST /api/track/install`**
  - 用途：extension 第一次產生 UUID 時呼叫。
  - Body：`{ uuid: string }`
  - 效果：在 `UserActivity` 建立一筆新安裝紀錄，帶 geo / 初始 stats。
  - **機制**：如果用戶已存在，返回 200 和現有用戶資料（不會報錯）。
  - **時間處理**：`installedAt` 和 `lastActiveAt` 使用伺服器 UTC 時間（`new Date()`）。

- **`POST /api/track/active`**
  - 用途：extension 心跳（目前每 6 小時內只會成功一次）。
  - Body 範例：
    ```json
    {
      "uuid": "...",
      "stats": { "listCount": 10, "publishedCount": 4, "tabCount": 99 },
      "meta": {
        "platform": "win",
        "topDomains": { "github.com": 13, "youtube.com": 12 }
      }
    }
    ```
  - **機制**：如果用戶不存在，返回 404（extension 會清除本地 UUID 並重新觸發 install）。
  - **時間處理**：`lastActiveAt` 使用伺服器 UTC 時間（`new Date()`）。
  - **Geo 更新**：如果請求中包含新的 Geo headers，會更新用戶的 geo 資訊。

- **`POST /api/track/pageview`**
  - 用途：Landing Page 掛載時記錄網站瀏覽。
  - 效果：對今天日期的 `WebStat` 做 upsert，累加 `visitors` 與 `pageViews`。
  - **時間處理**：使用 UTC 時區的今天日期（`getTodayDateStringUTC()`），確保時區一致性。
  - **訪客去重**：使用 IP + User-Agent 組合的 `visitorKey` 進行去重，只有新訪客才會增加 `visitors` 計數。
  - **`GET /api/track/pageview`**：回傳當日 WebStat（方便檢查）。

---

## Stats API (Dashboard 使用)

- **`GET /api/stats/overview`**
  - 回傳 Overview 區塊所需的六個指標與 tab 總數。
  - 包含：Total Installs、Weekly Active Users、Website Visitors、Total Lists、Published Lists、Estimated Memory Saved、Total Tabs。
  - **時間處理**：週活躍用戶計算使用 UTC 時區（過去 7 天）。

- **`GET /api/stats/trends`**
  - 回傳最近 30 天的每日資料：`date`、`cumulativeUsers`、`cumulativeLists`、`websiteVisitors`、`websitePageViews`。
  - **時間處理**：所有日期計算使用 UTC 時區，包含時區差異處理（允許顯示 UTC+1 天的資料以涵蓋不同時區）。
  - **累計計算**：`cumulativeUsers` 基於 `installedAt`，`cumulativeLists` 基於 `lastActiveAt`（近似值）。

- **`GET /api/stats/geo`**
  - 回傳用戶地理分布：總用戶數、台灣用戶數與比例、是否以台灣為主、Top Countries / Cities 等。
  - 返回 Top 20 國家和 Top 50 城市（同時包含完整列表）。

- **`GET /api/stats/domains`**
  - 聚合所有 `UserActivity.meta.topDomains`，回傳：
    - `topDomains`: 前 10 網域 `{ domain, count }[]`
    - `totalDomains`: 網域總數。
  - **處理**：支援 Map 和普通物件格式的 `topDomains`。

---

## Debug / 測試 API（開發用，可隨時關掉）

- **`GET /api/debug/stats`**
  - 檢查資料庫狀態與最近的幾筆記錄。

- **`POST /api/debug/test-tracking`**
  - `{"action": "install"}`：建立一筆測試安裝。
  - `{"action": "active"}`：更新一筆測試安裝的活動數據。
  - `{"action": "pageview"}`：累加今日 WebStat（使用 UTC 時區）。
  - `{"action": "seed-demo"}`：建立多國 demo 用戶與最近 7 天的 WebStat，方便在 `/monitor` 看效果。

- **`GET /api/debug/user/[uuid]`**
  - 查詢特定 UUID 的用戶完整資料（用於除錯特定用戶問題）。

- **`GET /api/debug/diagnose`**
  - 綜合診斷 API，檢查環境變數、MongoDB 連接、特定用戶狀態、最近活動等。
  - 可選參數：`?uuid=<uuid>` 診斷特定用戶。

- **`POST /api/debug/test-e2e`**
  - 端到端測試完整 telemetry 流程（install → active → pageview → 驗證 → 清理）。

- **`GET /api/debug/raw-stats`**
  - 取得原始統計資料（未經聚合），用於驗證統計 API 的計算是否正確。

- **`POST /api/debug/cleanup-demo`**
  - 清除所有 demo / debug 資料（包含 `meta.platform: 'demo'` 或用 UUID 開頭為 `debug-` / `demo-` 的用戶，以及所有 WebStat）。

---

## Health Check API

- **`GET /api/health`**
  - 系統健康檢查 API，檢查：
    - 環境變數配置（MONGODB_URI、NEXT_PUBLIC_APP_URL 等）
    - MongoDB 連接和讀寫能力
    - Vercel headers（GeoIP 功能）
    - 最近活動狀態
  - 返回狀態：`healthy` / `degraded` / `unhealthy`
  - 建議部署後立即檢查此 API 確認系統正常運作。

## 排查流程用的關鍵檢查點（Health Check / Debug）

- **頁面**
  - **`/monitor`**
    - 若整個 Dashboard 掛掉或數字怪怪的，先看這頁是否能正常載入。

- **API（快速確認系統是否「活著」）**
  - **`GET /api/health`**
    - 最全面的健康檢查 API，建議優先使用。
  - **`GET /api/stats/overview`**
    - 最重要的統計健康檢查 API：同時檢查 MongoDB 連線、統計聚合邏輯是否正常。
    - `/monitor` 的 Overview 區塊資料全部來自這支；如果這支 500，大多數監控數字都會掛。
  - **`GET /api/track/pageview`**
    - 確認今日的 `WebStat` 是否有資料、MongoDB 是否可讀。
  - **`GET /api/debug/stats`**
    - 需要看更細的原始紀錄時用（開發階段用，正式環境可關）。
  - **`GET /api/debug/diagnose`**
    - 需要詳細診斷時使用，可診斷特定用戶問題。

> 簡單排查順序建議：**先 hit `GET /api/health` → 如果 OK 再 hit `GET /api/stats/overview` → 如果 OK 再看 `/monitor` UI 問題；如果 500 或 timeout，再檢查 MongoDB URI、環境變數與 `api/stats/*` 相關程式碼。**

> 註：extension 嚴格依賴的只有 `/api/track/install`、`/api/track/active` 以及原本的 `/api/lists/*`。其他 stats / debug API 與頁面是鬆耦合的，日後要加 auth、改 URL 或關掉都可以獨立調整，不會影響 extension 正常運作。

---

## API 運作機制與時間處理說明

### 時間處理統一使用 UTC

所有涉及日期的 API 都統一使用 **UTC 時區**，確保：
- 無論伺服器在哪個時區，日期計算都一致
- 不同時區的用戶資料能正確聚合
- 避免時區轉換造成的日期偏移問題

**關鍵實作**：
- `POST /api/track/pageview`：使用 `getTodayDateStringUTC()` 取得 UTC 日期
- `GET /api/stats/trends`：所有日期比較和計算都使用 UTC
- `UserActivity.installedAt` / `lastActiveAt`：儲存為 UTC 時間（MongoDB Date 類型）

### API 機制差異

1. **`POST /api/track/install`**
   - 如果用戶已存在：返回 200 和現有用戶（idempotent）
   - 如果用戶不存在：建立新用戶並返回 201

2. **`POST /api/track/active`**
   - 如果用戶不存在：返回 404（extension 會重新觸發 install）
   - 如果用戶存在：更新 `lastActiveAt`、`stats`、`meta`、`geo`

3. **`POST /api/track/pageview`**
   - 使用原子操作（`$inc`、`$addToSet`）確保併發安全
   - 訪客去重：使用 `visitorKeys` 陣列記錄唯一訪客

### 已知問題與修復

✅ **已修復**：`POST /api/debug/test-tracking` 的 `pageview` 和 `seed-demo` action 現在使用 UTC 時區，與其他 API 保持一致。