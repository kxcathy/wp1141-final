# Project Implementation Guide: Tab Organizer Web & Telemetry System

## 1. Project Overview
We are building a supporting website for a Chrome Extension called "Tab Organizer".
**Goal**: Create a high-quality landing page to promote the extension and a detailed dashboard to track user behavior and environmental impact.

## 2. Tech Stack
* **Framework**: Next.js 14 (App Router)
* **Database**: MongoDB (via Mongoose)
* **Styling**: Tailwind CSS (Minimalist design, Inter font)
* **Charts**: Recharts (AreaChart, BarChart)
* **Maps**: react-simple-maps (for Geo distribution)
* **Hosting**: Vercel (Leveraging Vercel's GeoIP headers)
* **Icons**: Lucide React

---

## 3. Database Schema Design (MongoDB)

We need two models: `UserActivity` (Extension Users) and `WebStat` (Website Visitors).

### A. UserActivity Schema
Tracks individual extension instances.

```javascript
// lib/models/UserActivity.ts
import mongoose from 'mongoose';

const UserActivitySchema = new mongoose.Schema({
  uuid: { type: String, required: true, unique: true }, // Extension instance ID
  installedAt: { type: Date, default: Date.now },
  lastActiveAt: { type: Date, default: Date.now },
  geo: {
    country: { type: String, default: 'Unknown' }, // e.g., 'TW'
    city: { type: String, default: 'Unknown' },    // e.g., 'Taipei'
    region: String
  },
  stats: {
    listCount: { type: Number, default: 0 },      // Total local lists
    publishedCount: { type: Number, default: 0 }, // Lists published to cloud
    tabCount: { type: Number, default: 0 },       // Total tabs managed (Used for Memory Calc)
  },
  meta: {
    platform: String, // 'mac', 'win'
    topDomains: { type: Map, of: Number } // e.g., { "youtube.com": 15 }
  }
});

export default mongoose.models.UserActivity || mongoose.model('UserActivity', UserActivitySchema);
```

### B. WebStat Schema
Tracks website traffic.

```javascript
// lib/models/WebStat.ts
import mongoose from 'mongoose';

const WebStatSchema = new mongoose.Schema({
  date: { type: String, required: true, unique: true }, // Format: "YYYY-MM-DD"
  visitors: { type: Number, default: 0 }, // Unique visitors
  pageViews: { type: Number, default: 0 }
});

export default mongoose.models.WebStat || mongoose.model('WebStat', WebStatSchema);
```

---

## 4. API Routes Implementation
Create the following routes in app/api/...:

A. Extension Install (POST /api/track/install)
Logic: Extract Geo info from headers (x-vercel-ip-country, x-vercel-ip-city) and create a new UserActivity document.

B. Extension Heartbeat (POST /api/track/active)
Logic: Find user by uuid. Update lastActiveAt, stats (listCount, tabCount, publishedCount), meta, and Geo info (if changed).

C. Website Pageview (POST /api/track/pageview)
Logic: Get today's date string. Upsert WebStat to increment pageViews and visitors.

5. Chrome Extension Logic (background.js)
Add this logic to the extension's background script.

JavaScript

// background.js - Telemetry Section
// TODO: Replace with production URL after deployment
const API_BASE = "http://localhost:3000/api"; 

function getTopDomains(lists) {
  const domains = {};
  if (!lists) return {};
  const traverseTabs = (tabs) => {
      tabs.forEach(tab => {
          try {
              const hostname = new URL(tab.url).hostname;
              domains[hostname] = (domains[hostname] || 0) + 1;
          } catch (e) {}
      });
  };
  lists.forEach(list => {
      if (list.items) {
          list.items.forEach(item => {
              if (item.type === 'tab') traverseTabs([item]);
              else if (item.type === 'group' && item.tabs) traverseTabs(item.tabs);
          });
      }
  });
  return Object.entries(domains)
    .sort(([,a], [,b]) => b - a).slice(0, 5)
    .reduce((r, [k, v]) => ({ ...r, [k]: v }), {});
}

async function getUserId() {
  const { userId } = await chrome.storage.local.get('userId');
  if (userId) return userId;
  const newId = self.crypto.randomUUID();
  await chrome.storage.local.set({ userId: newId });
  fetch(`${API_BASE}/track/install`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuid: newId }),
  }).catch(console.error);
  return newId;
}

async function sendHeartbeat() {
  const userId = await getUserId();
  const platform = await chrome.runtime.getPlatformInfo();
  let totalTabs = 0;
  // TODO: Add logic to count published lists based on your specific property
  let publishedCount = 0; 
  
  if (typeof lists !== 'undefined') {
      lists.forEach(list => {
          if (list.items) {
              list.items.forEach(item => {
                  if (item.type === 'tab') totalTabs++;
                  else if (item.type === 'group' && item.tabs) totalTabs += item.tabs.length;
              });
          }
      });
  }

  const topDomains = getTopDomains(typeof lists !== 'undefined' ? lists : []);
  const { lastPing } = await chrome.storage.local.get('lastPing');
  const now = Date.now();
  
  if (!lastPing || now - lastPing > 24 * 60 * 60 * 1000) {
    fetch(`${API_BASE}/track/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uuid: userId,
        stats: { 
            listCount: typeof lists !== 'undefined' ? lists.length : 0, 
            tabCount: totalTabs,
            publishedCount: publishedCount 
        },
        meta: { platform: platform.os, topDomains }
      }),
    });
    await chrome.storage.local.set({ lastPing: now });
  }
}

if (typeof stateInitialization !== 'undefined') {
    stateInitialization.then(sendHeartbeat);
}
6. Frontend Pages (Next.js)
6.1 Landing Page (app/page.tsx)
Goal: Convince users to download and track site visits.

Implementation Logic:

Client-side Tracking: Use useEffect to call POST /api/track/pageview on component mount.

Design: Clean, modern, minimalist SaaS vibe.

Structure:

Navbar: Simple Logo (Left) and "Dashboard" Link (Right).

Hero Section:

Headline: "Tame Your Tabs, Reclaim Your Memory."

Sub-headline: "The ultimate drag-and-drop tab manager for power users."

CTA Buttons:

Primary: "Download Extension" (Redirects to Google Chrome Web Store URL).

Secondary: "View Live Stats" (Redirects to /monitor).

Visual: A nice placeholder for a screenshot/GIF of the extension in action.

Features Grid (3 columns):

Icon: Drag & Drop -> "Intuitive Organization"

Icon: Save -> "One-Click Stashing"

Icon: Cloud -> "Share Lists Instantly"

Footer: Copyright text.

6.2 Dashboard Page (app/monitor/page.tsx)
Goal: Display real-time data fetched from MongoDB.

Section 1: Big Numbers (6-Card Grid) Layout: Responsive Grid (grid-cols-1 md:grid-cols-3 gap-4). Display these 6 cards:

Total Installs: Count of all UserActivity docs.

Weekly Active Users: Count docs where lastActiveAt > 7 days ago.

Website Visitors: Sum of visitors from WebStat.

Total Lists: Sum of stats.listCount from all users.

Published Lists: Sum of stats.publishedCount.

Est. Memory Saved:

Calculation: Sum(stats.tabCount) * 75 MB.

Format: Display in GB (e.g., "120 GB").

Footer Note: "*Estimated based on 75MB per tab".

Section 2: Main Trends (Grid Layout) Layout: Left 2/3 for Chart.

Component: AreaChart (Recharts).

X-Axis: Date (Last 30 days).

Y-Axis: Double lines/areas.

Line 1 (Blue): Total Users (Cumulative).

Line 2 (Orange): Total Lists (Growth).

Section 3: Deep Analysis (Grid 2 Columns) Left (1/2): Global User Distribution

Component: ComposableMap from react-simple-maps.

Logic:

Fetch user Geo data (geo.country, geo.city).

Smart Zoom: Calculate the percentage of users from "TW" (Taiwan).

If > 80% from Taiwan: Render a specific Taiwan GeoJSON map and plot cities as dots.

Else: Render a World Map and color countries based on user density.

Right (1/2): Top Domain Ranking

Component: BarChart (Recharts) - Horizontal Layout (Y-axis = domain names).

Data: Aggregate meta.topDomains from all users.

Display: Top 10 most saved domains.

---

## 7. 詳細實作階段規劃

### Phase 1: 基礎設置與後端 API (優先實作)
**目標**: 建立資料庫模型和 API 端點，為後續功能打下基礎

#### 1.1 安裝依賴套件
- [ ] 安裝 Tailwind CSS 及相關配置
- [ ] 安裝 Recharts (圖表庫)
- [ ] 安裝 react-simple-maps 和 d3-geo (地圖功能)
- [ ] 安裝 Lucide React (圖標庫)

#### 1.2 資料庫模型實作
- [ ] 建立 `lib/models/UserActivity.ts`
  - 實作 UserActivity Schema
  - 添加索引優化查詢效能
  - 添加驗證邏輯
- [ ] 建立 `lib/models/WebStat.ts`
  - 實作 WebStat Schema
  - 添加日期索引

#### 1.3 API 路由實作
- [ ] `app/api/track/install/route.ts`
  - 處理 Extension 安裝事件
  - 從 Vercel headers 提取 Geo 資訊 (x-vercel-ip-country, x-vercel-ip-city)
  - 建立新的 UserActivity 記錄
  - 錯誤處理和驗證
- [ ] `app/api/track/active/route.ts`
  - 處理 Extension 心跳事件
  - 更新 lastActiveAt、stats、meta
  - 支援 Geo 資訊更新
  - 防止重複更新邏輯
- [ ] `app/api/track/pageview/route.ts`
  - 處理網站頁面瀏覽
  - 使用日期字串作為唯一鍵 (YYYY-MM-DD)
  - 實作 upsert 邏輯 (存在則更新，不存在則建立)
  - 訪客去重邏輯 (可選，使用 IP 或 cookie)

#### 1.4 API 測試
- [ ] 建立測試腳本驗證各 API 端點
- [ ] 測試錯誤處理
- [ ] 測試資料驗證

---

### Phase 2: Dashboard 後端資料 API
**目標**: 建立 Dashboard 所需的資料查詢 API

#### 2.1 Dashboard 統計 API
- [ ] `app/api/stats/overview/route.ts`
  - 總安裝數 (UserActivity count)
  - 週活躍用戶 (lastActiveAt > 7 days ago)
  - 網站訪客總數 (WebStat visitors sum)
  - 總清單數 (stats.listCount sum)
  - 已發布清單數 (stats.publishedCount sum)
  - 預估節省記憶體 (stats.tabCount sum * 75MB)
- [ ] `app/api/stats/trends/route.ts`
  - 過去 30 天的趨勢資料
  - 每日累計用戶數
  - 每日總清單數
  - 返回格式化的日期陣列供圖表使用
- [ ] `app/api/stats/geo/route.ts`
  - 取得所有用戶的 Geo 資料
  - 計算各國家/城市的用戶分布
  - 判斷是否 > 80% 來自台灣
- [ ] `app/api/stats/domains/route.ts`
  - 聚合所有用戶的 topDomains
  - 計算各網域的總使用次數
  - 返回 Top 10 網域

---

### Phase 3: 前端 Landing Page
**目標**: 建立吸引人的首頁，追蹤訪客

#### 3.1 頁面結構
- [ ] 更新 `app/page.tsx` (替換現有的搜尋頁)
  - Navbar 組件 (Logo + Dashboard 連結)
  - Hero Section (標題、副標題、CTA 按鈕)
  - Features Grid (3 個特色卡片)
  - Footer
- [ ] 建立 `components/` 目錄結構
  - `components/Navbar.tsx`
  - `components/Hero.tsx`
  - `components/Features.tsx`
  - `components/Footer.tsx`

#### 3.2 樣式設計
- [ ] 配置 Tailwind CSS
  - 更新 `tailwind.config.js`
  - 設定顏色主題 (簡約風格)
  - 設定字體 (Inter)
- [ ] 實作響應式設計
  - Mobile-first 設計
  - 桌面版優化

#### 3.3 頁面瀏覽追蹤
- [ ] 在 `app/page.tsx` 添加 useEffect
  - 組件掛載時呼叫 `/api/track/pageview`
  - 錯誤處理 (靜默失敗，不影響用戶體驗)
  - 避免重複追蹤 (使用 sessionStorage)

#### 3.4 Chrome Web Store 連結
- [ ] 添加 Extension 下載按鈕
  - 連結到 Chrome Web Store (或預留位置)
  - 添加圖標和樣式

---

### Phase 4: Dashboard 頁面實作
**目標**: 建立完整的數據儀表板

#### 4.1 頁面結構
- [ ] 建立 `app/monitor/page.tsx`
  - 頁面標題和導航
  - 響應式佈局

#### 4.2 統計卡片區塊
- [ ] 建立 `components/StatCard.tsx`
  - 可重用統計卡片組件
  - 支援標題、數值、單位、圖標
- [ ] 實作 6 個統計卡片
  - Total Installs
  - Weekly Active Users
  - Website Visitors
  - Total Lists
  - Published Lists
  - Est. Memory Saved (含註解說明)

#### 4.3 趨勢圖表
- [ ] 安裝並配置 Recharts
- [ ] 建立 `components/TrendsChart.tsx`
  - AreaChart 組件
  - 雙線圖 (用戶數 + 清單數)
  - 響應式設計
  - 日期格式化
  - 圖例和工具提示

#### 4.4 地理分布地圖
- [ ] 安裝並配置 react-simple-maps
- [ ] 建立 `components/GeoMap.tsx`
  - 條件渲染邏輯 (台灣 vs 世界地圖)
  - 台灣地圖 GeoJSON (需要額外取得)
  - 世界地圖配置
  - 城市/國家標記點
  - 顏色編碼 (用戶密度)

#### 4.5 網域排名圖表
- [ ] 建立 `components/DomainChart.tsx`
  - 水平 BarChart
  - Top 10 網域顯示
  - 響應式設計
  - 數值標籤

#### 4.6 資料載入與錯誤處理
- [ ] 實作 loading 狀態
- [ ] 實作錯誤處理 UI
- [ ] 實作資料刷新機制 (可選: 自動刷新)

---

### Phase 5: Extension 整合
**目標**: 在 Extension 中添加遙測功能

#### 5.1 Extension 背景腳本更新
- [ ] 更新 `extension/background.js`
  - 添加 `getUserId()` 函數
  - 添加 `getTopDomains()` 函數
  - 添加 `sendHeartbeat()` 函數
  - 整合到現有的狀態初始化流程
- [ ] 配置 API_BASE URL
  - 開發環境: `http://localhost:3000/api`
  - 生產環境: 使用環境變數或常數

#### 5.2 計算邏輯實作
- [ ] 實作清單計數邏輯
  - 計算本地清單數量
  - 計算已發布清單數量 (需要確認 SharedList 的關聯)
- [ ] 實作分頁計數邏輯
  - 遍歷所有清單的 items
  - 計算總分頁數
- [ ] 實作網域統計
  - 從所有清單中提取網域
  - 計算 Top 5 網域

#### 5.3 心跳機制
- [ ] 實作 24 小時間隔檢查
  - 使用 chrome.storage.local 儲存 lastPing
  - 避免過於頻繁的請求
- [ ] 錯誤處理
  - 網路錯誤處理
  - 靜默失敗 (不影響 Extension 功能)

---

### Phase 6: 優化與測試
**目標**: 優化效能、處理邊緣情況、測試

#### 6.1 效能優化
- [ ] API 查詢優化
  - 添加資料庫索引
  - 使用聚合查詢優化統計計算
  - 考慮快取機制 (可選)
- [ ] 前端優化
  - 圖片優化
  - 程式碼分割
  - 懶加載圖表組件

#### 6.2 錯誤處理完善
- [ ] API 錯誤處理
  - 統一的錯誤回應格式
  - 適當的 HTTP 狀態碼
- [ ] 前端錯誤邊界
  - React Error Boundary
  - 用戶友好的錯誤訊息

#### 6.3 測試
- [ ] API 端點測試
  - 單元測試
  - 整合測試
- [ ] 前端組件測試 (可選)
- [ ] E2E 測試 (可選)

#### 6.4 文檔
- [ ] API 文檔
- [ ] 部署說明
- [ ] 環境變數說明更新

---

## 8. 技術細節補充

### 8.1 Tailwind CSS 配置
需要建立 `tailwind.config.js` 並配置：
- 內容路徑 (content paths)
- 主題顏色
- 字體設定

### 8.2 環境變數
需要在 `.env.local` 添加：
- `NEXT_PUBLIC_API_BASE` (可選，用於 Extension 配置)

### 8.3 資料庫索引建議
- UserActivity: `uuid` (unique), `lastActiveAt`, `geo.country`
- WebStat: `date` (unique)

### 8.4 台灣地圖 GeoJSON
需要取得台灣地圖的 GeoJSON 資料，可用來源：
- Natural Earth Data
- 台灣行政區 GeoJSON (GitHub 上有開源專案)

### 8.5 Chrome Web Store URL
預留 Extension 下載連結位置，待 Extension 上架後更新。

---

## 9. 執行順序建議

1. **Phase 1** - 建立基礎後端 (資料庫 + API)
2. **Phase 2** - 建立 Dashboard 資料 API
3. **Phase 3** - 建立 Landing Page (可與 Phase 2 並行)
4. **Phase 4** - 建立 Dashboard 頁面
5. **Phase 5** - 整合 Extension
6. **Phase 6** - 優化與測試

---

## 10. 注意事項

- Extension 的 `publishedCount` 需要確認如何判斷清單是否已發布 (可能需要檢查 SharedList 集合)
- Geo 資訊依賴 Vercel 的 headers，本地開發時可能需要模擬
- 記憶體計算 (75MB per tab) 是估算值，可在 Dashboard 中說明
- 所有 API 應該有適當的錯誤處理和驗證
- 考慮 GDPR/隱私合規性 (匿名化 UUID，不收集個人資訊)