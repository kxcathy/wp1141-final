# New Pages & API Overview
<!-- new line for push 4.0-->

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

- **`POST /api/track/pageview`**
  - 用途：Landing Page 掛載時記錄網站瀏覽。
  - 效果：對今天日期的 `WebStat` 做 upsert，累加 `visitors` 與 `pageViews`。
  - **`GET /api/track/pageview`**：回傳當日 WebStat（方便檢查）。

---

## Stats API (Dashboard 使用)

- **`GET /api/stats/overview`**
  - 回傳 Overview 區塊所需的六個指標與 tab 總數。

- **`GET /api/stats/trends`**
  - 回傳最近 30 天的每日資料：`date`、`cumulativeUsers`、`cumulativeLists`、`websiteVisitors`、`websitePageViews`。

- **`GET /api/stats/geo`**
  - 回傳用戶地理分布：總用戶數、台灣用戶數與比例、是否以台灣為主、Top Countries / Cities 等。

- **`GET /api/stats/domains`**
  - 聚合所有 `UserActivity.meta.topDomains`，回傳：
    - `topDomains`: 前 10 網域 `{ domain, count }[]`
    - `totalDomains`: 網域總數。

---

## Debug / 測試 API（開發用，可隨時關掉）

- **`GET /api/debug/stats`**
  - 檢查資料庫狀態與最近的幾筆記錄。

- **`POST /api/debug/test-tracking`**
  - `{"action": "install"}`：建立一筆測試安裝。
  - `{"action": "active"}`：更新一筆測試安裝的活動數據。
  - `{"action": "pageview"}`：累加今日 WebStat。
  - `{"action": "seed-demo"}`：建立多國 demo 用戶與最近 7 天的 WebStat，方便在 `/monitor` 看效果。

---

## 排查流程用的關鍵檢查點（Health Check / Debug）

- **頁面**
  - **`/monitor`**
    - 若整個 Dashboard 掛掉或數字怪怪的，先看這頁是否能正常載入。

- **API（快速確認系統是否「活著」）**
  - **`GET /api/stats/overview`**
    - 最重要的健康檢查 API：同時檢查 MongoDB 連線、統計聚合邏輯是否正常。
    - `/monitor` 的 Overview 區塊資料全部來自這支；如果這支 500，大多數監控數字都會掛。
  - **`GET /api/track/pageview`**
    - 確認今日的 `WebStat` 是否有資料、MongoDB 是否可讀。
  - **`GET /api/debug/stats`**
    - 需要看更細的原始紀錄時用（開發階段用，正式環境可關）。

> 簡單排查順序建議：**先 hit `GET /api/stats/overview` → 如果 OK 再看 `/monitor` UI 問題；如果 500 或 timeout，再檢查 MongoDB URI、環境變數與 `api/stats/*` 相關程式碼。**

> 註：extension 嚴格依賴的只有 `/api/track/install`、`/api/track/active` 以及原本的 `/api/lists/*`。其他 stats / debug API 與頁面是鬆耦合的，日後要加 auth、改 URL 或關掉都可以獨立調整，不會影響 extension 正常運作。