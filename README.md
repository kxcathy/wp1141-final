# Tab Organizer

**Group 41**

**組員：**
- B12902054 彭詳睿
- B11902011 陳愷欣

## 服務描述

Tab Organizer 是一個 Chrome 瀏覽器擴充功能，幫助使用者有效管理與組織瀏覽器分頁。透過直覺的操作介面，使用者可以快速收藏、組織、分享分頁清單，並完整保留 Chrome 分頁群組的結構與樣式。

### 核心功能

#### 分頁收藏與管理
- **一鍵收藏分頁**：快速將目前視窗中的所有分頁儲存為清單，完整保留 Chrome 分頁群組的名稱、顏色與順序
- **清單管理**：建立多個清單來組織不同專案或主題的分頁，提供完整的網頁介面進行清單管理，包含左側欄目錄導航
- **一鍵開啟**：可一鍵開啟整個清單或單一群組，支援在目前視窗或新視窗開啟，完整還原分頁與群組結構

#### 進階組織功能
- **群組支援**：完整支援 Chrome 分頁群組結構，可自訂群組名稱與顏色，並在開啟時完整還原
- **拖曳排序**：透過直覺的拖曳操作重新排序分頁與群組，或將項目移動至其他清單
- **釘選功能**：可釘選重要的分頁或群組，使其保持在清單頂部，方便快速存取

#### 內容擴充與整合
- **手動新增**：支援手動輸入網址或從書籤中選擇分頁，彈性補齊清單內容
- **暫存清單**：透過右鍵選單快速將分頁存入暫存清單，之後可再整理到正式清單中

#### 分享與協作
- **分享清單**：可將清單發布為可分享連結，設定有效期限與自訂 ID，方便與他人協作
- **重複偵測**：自動偵測跨清單的重複分頁，幫助維持清單整潔

所有清單資料預設儲存在瀏覽器的 `chrome.storage.local` 中，可選擇性透過後端 API 分享清單。

## Deployed 連結

- **App 主頁**：[https://wp1141-final.vercel.app](https://wp1141-final.vercel.app)
- **Extension 安裝連結**：[Chrome Web Store](https://chromewebstore.google.com/detail/tab-organizer/eoepdfbcbbpbolmllkakjephaknonnkj?utm_source=item-share-cb)

## 使用/操作方式

### 伺服器端

後端 API 已部署於 Vercel，主要提供以下功能：
- 分享清單的儲存與查詢（`/api/lists`）
- 使用者活動追蹤與統計（`/api/track/*`）
- 系統統計資料查詢（`/api/stats/*`）

所有 API 端點會自動處理資料庫連接與錯誤處理，無需額外設定。

### 使用者端（Extension）

1. **安裝 Extension**
   - 開啟 Chrome 瀏覽器，前往 `chrome://extensions`
   - 啟用「開發人員模式」
   - 點擊「載入未封裝項目」，選擇 `extension` 資料夾
   - 將 Extension 釘選到工具列（選用）

2. **基本操作**
   - 點擊 Extension 圖示開啟 Popup，點擊「前往完整頁面」進入管理介面
   - 點擊「整理目前視窗」可一鍵收藏目前視窗的所有分頁
   - 在完整頁面中可建立新清單、新增分頁/群組、管理現有清單
   - 透過拖曳可重新排序分頁與群組
   - 點擊清單或群組的「開啟」按鈕可一鍵還原分頁

3. **分享功能**
   - 在清單底部點擊「分享清單」
   - 設定有效期限與自訂 ID（選用）
   - 點擊「顯示分享資訊」查看分享連結

4. **暫存清單**
   - 在任何網頁上對連結點擊右鍵，選擇「加入暫存清單」
   - 暫存的分頁會顯示在套件頁面的暫存清單中

## 技術棧

### 前端框架
- **Next.js 14.2.0** - React 全端框架
- **React 18.3.0** - UI 函式庫
- **TypeScript 5.3.0** - 型別安全
- **Tailwind CSS 4.1.18** - 樣式框架

### 後端與資料庫
- **MongoDB** - NoSQL 資料庫（使用 MongoDB Atlas）
- **Mongoose 8.3.0** - MongoDB ODM

### Extension 技術
- **Chrome Manifest V3** - 最新 Chrome Extension API
- **Chrome Storage API** - 本地資料儲存
- **Chrome Tabs API** - 分頁管理
- **Chrome Tab Groups API** - 分頁群組管理

### 主要第三方套件
- **nanoid 5.0.0** - 產生唯一 ID
- **lucide-react 0.561.0** - 圖示庫
- **react-markdown 10.1.0** - Markdown 渲染
- **recharts 3.6.0** - 圖表繪製
- **react-simple-maps 3.0.0** - 地圖視覺化
- **d3-geo 3.1.1** - 地理資料處理
- **dotenv 17.2.3** - 環境變數管理

## Localhost 安裝與測試

### 環境需求

- **Node.js**: 建議使用 Node.js 18 或以上版本
- **npm** 或 **yarn**: 套件管理工具
- **MongoDB Atlas 帳號**: 用於資料庫連接（Free Tier 即可）
- **Chrome 瀏覽器**: 用於載入 Extension

### 安裝步驟

#### 1. 複製專案

```bash
git clone [repository-url]
cd wp-final
```

#### 2. 安裝依賴套件

```bash
npm install
# 或
yarn install
```

#### 3. 設定環境變數

在專案根目錄建立 `.env.local` 檔案：

```env
# MongoDB Atlas Connection String
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/tab-organizer?retryWrites=true&w=majority

# Application URL
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

**取得 MongoDB Atlas 連接字串：**

1. 登入 [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. 建立或選擇一個 Cluster（Free Tier 即可）
3. 點擊 "Connect" → "Connect your application"
4. 複製連接字串，將 `<password>` 替換為你的資料庫密碼
5. 將連接字串貼到 `.env.local` 的 `MONGODB_URI` 中
6. **重要**：在 MongoDB Atlas 的 "Network Access" 中，將你的 IP 位址加入白名單（或設定為 `0.0.0.0/0` 允許所有 IP，僅用於測試）

#### 4. 資料庫初始化

**重要說明：本專案使用 Mongoose ODM，資料庫 Schema 會在首次連接時自動建立，無需手動執行任何初始化腳本或 migration。**

當設定好 `MONGODB_URI` 並啟動應用程式後：
- Mongoose 會自動連接到 MongoDB Atlas
- 當第一次使用相關 API 時，Mongoose 會根據定義的 Schema 自動建立 Collections 和索引
- 本專案定義了以下 Collections：
  - `shared_lists` - 分享的清單資料
  - `user_activities` - 使用者活動統計
  - `system_daily_stats` - 系統每日統計
  - `web_stats` - 網頁瀏覽統計

**因此，助教團隊只需要：**
1. 在 `.env.local` 中設定自己的 `MONGODB_URI`
2. 確保 MongoDB Atlas 的 Network Access 允許連接
3. 啟動應用程式，資料庫結構會自動建立

#### 5. 啟動後端伺服器

```bash
npm run dev
# 或
yarn dev
```

伺服器會在 `http://localhost:3000` 啟動。

#### 6. 載入 Chrome Extension

1. 開啟 Chrome 瀏覽器，前往 `chrome://extensions`
2. 啟用右上角的「開發人員模式」
3. 點擊「載入未封裝項目」
4. 選擇專案中的 `extension` 資料夾（例如：`/path/to/wp-final/extension`）
5. Extension 載入後，點擊圖示旁的「釘選」按鈕，將 Extension 固定到工具列

#### 7. Extension 分享 API 設定

**重要：** 如果要在本地測試分享功能，需要設定 Extension 的 API URL。

Extension 的分享 API 設定位於 `extension/share-config.js` 檔案中的 `SHARE_DEFAULT_API_URL`。此設定用於指定 Extension 連線的分享 API 端點。

**設定方式（擇一）：**

**方式一：修改 `share-config.js` 檔案（推薦用於開發環境）**

1. 開啟 `extension/share-config.js` 檔案
2. 將 `SHARE_DEFAULT_API_URL` 修改為本地開發環境的 API URL：
   ```js
   if (!window.SHARE_DEFAULT_API_URL) {
     window.SHARE_DEFAULT_API_URL = 'http://localhost:3000/api/lists';
   }
   ```
3. 在 `chrome://extensions` 頁面中，點擊 Extension 的「重新載入」按鈕，使修改生效

**方式二：透過 Extension 選項頁面設定（推薦用於測試不同環境）**

1. 在 `chrome://extensions` 頁面中，點擊 Extension 的「詳細資料」
2. 點擊「擴充功能選項」
3. 在選項頁面中將 API Base URL 設定為 `http://localhost:3000/api/lists`
4. 此設定會儲存在 `chrome.storage.local` 中，優先於 `share-config.js` 的預設值

**注意事項：**
- 開發環境建議使用 `http://localhost:3000/api/lists`
- 如果已部署到正式環境（如 Vercel），可設定為正式環境的 API URL（例如：`https://wp1141-final.vercel.app/api/lists`）
- 修改 `share-config.js` 後，必須在 `chrome://extensions` 頁面重新載入 Extension 才能生效
- 透過選項頁面設定的 API URL 會覆蓋 `share-config.js` 中的預設值

### 測試步驟

#### 基本功能測試

1. **測試分頁收藏**
   - 開啟多個分頁（可建立分頁群組）
   - 點擊 Extension 圖示，在 Popup 中點擊「整理目前視窗」
   - 確認分頁已成功儲存，群組名稱與顏色已保留

2. **測試完整頁面管理**
   - 在 Popup 中點擊「前往完整頁面」
   - 測試建立新清單、新增分頁/群組、拖曳排序等功能
   - 測試釘選功能、編輯分頁名稱等功能

3. **測試開啟清單**
   - 在清單頁面點擊「開啟清單」
   - 選擇「在目前視窗開啟」或「在新視窗開啟」
   - 確認分頁與群組結構正確還原

4. **測試分享功能（需後端運行）**
   - 在清單頁面點擊「分享清單」
   - 設定有效期限與自訂 ID
   - 複製分享連結，在新分頁中開啟，確認可正常查看分享的清單

5. **測試暫存清單**
   - 在任何網頁上對連結點擊右鍵，選擇「加入暫存清單」
   - 在 Extension 完整頁面中查看暫存清單
   - 測試將暫存分頁移動到其他清單

#### 後端 API 測試（選用）

專案在 `package.json` 中定義了多個測試腳本，但部分測試腳本檔案可能已移除。建議直接透過瀏覽器或 API 測試工具（如 Postman）測試以下端點：

- `GET /api/lists/[id]` - 查詢分享清單
- `POST /api/lists` - 建立分享清單
- `GET /api/stats/overview` - 查詢系統統計（需資料庫中有資料）

如需檢查 MongoDB 連接狀態，可訪問 `http://localhost:3000/api/health` 端點。

### 常見問題

1. **MongoDB 連接失敗**
   - 確認 `.env.local` 中的 `MONGODB_URI` 格式正確
   - 確認 MongoDB Atlas 的 Network Access 已允許你的 IP（或設定為 `0.0.0.0/0` 允許所有 IP）
   - 確認連接字串中的密碼已正確替換（密碼若包含特殊字符需進行 URL 編碼）
   - 訪問 `http://localhost:3000/api/health` 檢查連接狀態

2. **Extension 無法載入**
   - 確認選擇的是 `extension` 資料夾，而非專案根目錄
   - 檢查 Chrome 開發人員工具中的錯誤訊息

3. **分享功能無法使用**
   - 確認後端伺服器正在運行（`npm run dev`）
   - 確認 Extension 的 API URL 設定正確：
     - 檢查 `extension/share-config.js` 中的 `SHARE_DEFAULT_API_URL` 是否為 `http://localhost:3000/api/lists`（本地開發環境）
     - 或透過 Extension 選項頁面確認 API Base URL 設定
     - 修改 `share-config.js` 後，記得在 `chrome://extensions` 頁面重新載入 Extension
   - 檢查瀏覽器控制台的錯誤訊息
   - 確認後端 API 端點可正常訪問（可訪問 `http://localhost:3000/api/health` 測試）

### 資料庫清理（選用）

如果需要清理測試資料，可使用以下指令：

```bash
# 強制清理所有資料（非互動式）
npm run cleanup:all:noninteractive
```

**注意**：此指令會刪除資料庫中的所有資料，請謹慎使用。執行前請確認已備份重要資料。
