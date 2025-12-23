# Tab Organizer

**Group 41**

**組員：**
- B12902054 彭詳睿：
    - App 的 Dashboard 頁面設計
    - 建立 Extension 端 heartbeat 機制，使其能與 Dashboard 對接
    - Extension 中建立清單、備註、覆蓋父清單等功能
    - 合作完成其餘部分
- B11902011 陳愷欣：
    - App 的 Home、Pages 頁面設計
    - 編寫與製作 Extension Instruction
    - Extension 中暫存清單、分享清單、移除重複分頁等功能
    - 處理 Extension 審查事宜與 vercel 平台部署
    - 合作完成其餘部分

Tab Organizer 是一個 Chrome 瀏覽器擴充功能，幫助使用者有效管理與組織瀏覽器分頁。透過直覺的操作介面，使用者可以快速收藏、組織、分享分頁清單，並完整保留 Chrome 分頁群組的結構與樣式。

Demo 影片連結：[Youtube 影片](https://youtu.be/LmFar6-MPcc)

Deployed 連結：[App 主頁](https://wp1141-final.vercel.app) | [Extension 安裝](https://chromewebstore.google.com/detail/tab-organizer/eoepdfbcbbpbolmllkakjephaknonnkj?utm_source=item-share-cb)

## 核心功能

#### 使用者介面
- **Popup**：輕量的 popup 視窗，讓使用者可以在任何網頁快速執行新增清單等核心功能
- **完整頁面**：一個專門的管理頁面，提供最完整的清單與設定功能

#### 分頁收藏與還原
- **一鍵收藏分頁**：快速將目前視窗中的所有分頁儲存為清單，完整保留 Chrome 分頁群組的名稱、顏色與順序
- **覆蓋父清單**：若建立新清單時，當前視窗曾開啟過 Extension 內儲存的清單，可選擇覆蓋原清單內容，避免產生重複清單
- **一鍵開啟**：可一鍵開啟整個清單或單一群組，支援在目前視窗或新視窗開啟，完整還原分頁與群組結構

#### 清單管理與導航
- **清單管理**：建立、編輯、刪除多個清單，組織不同專案或主題的分頁
- **左側欄目錄**：顯示所有清單與其群組結構，點擊任一清單或群組，即可快速定位並聚焦該內容

#### 進階組織功能
- **群組支援**：完整支援 Chrome 分頁群組結構，可自訂群組名稱與顏色，並在開啟時完整還原
- **拖曳排序**：透過直覺的拖曳操作重新排序清單內的分頁或群組
- **釘選功能**：可釘選重要的分頁或群組，使其保持在清單頂部，方便快速存取
- **重複偵測**：自動偵測跨清單的重複分頁，幫助維持清單整潔
- **合併清單**：可選擇兩個清單進行合併，主要保留被合入清單的結構

#### 分頁操作
- **分頁編輯功能**：複製網址、編輯名稱、備註、刪除

#### 內容擴充與整合
- **新增分頁**：支援手動輸入網址或從書籤中選擇分頁，彈性補齊清單內容
- **新增群組**：直接新增一個空群組，使用者後續可以再調整名稱與顏色
- **暫存清單**：透過右鍵選單快速將分頁存入暫存清單，之後可再整理到正式清單中

#### 分享與協作
- **分享清單**：可將清單發布為可分享連結，設定有效期限與自訂 ID，方便與他人共享（僅供檢視）
- **更新內容**：清單發布後，若想變更清單內容或名稱，可點擊「更新內容」按鈕，此更新會同步到後端 server
- **更新自訂 ID**：清單發布後，也可點擊「更新自訂 ID」按鈕，變更清單的自訂 ID

所有清單資料預設儲存在瀏覽器的 `chrome.storage.local` 中，可選擇性透過後端 API 分享清單。

#### App
- **首頁（/）**：提供按鈕連結 Extension 安裝介面，以及 Extension 使用教學
- **數據儀表板（/dashboard）**：呈現 Extension 的使用者統計數據
- **清單搜尋頁（/pages）**：輸入隨機/自訂 ID 即可查詢分享清單內容

## 使用與功能測試

測試時建議先建立 2-3 個「分頁群組」，以驗證功能的完整性

#### 1. 安裝 Extension
   - 開啟 Chrome 瀏覽器，前往 [Chrome Web Store](https://chromewebstore.google.com/detail/tab-organizer/eoepdfbcbbpbolmllkakjephaknonnkj?utm_source=item-share-cb) 
   - 點擊「Add to Chrome」安裝
   - 允許權限請求，點擊彈出視窗的「新增擴充功能」
   - 建議將 Extension 釘選到工具列以利操作

#### 2. 分頁收藏與管理
   - 點擊 Extension 圖示開啟 Popup，點擊「前往完整頁面」可進入管理介面
   - **一鍵收藏**：點擊「建立新清單」可一鍵收藏目前視窗的所有分頁
      - 可點擊按鈕最右邊的倒三角形顯示選單，選擇是否關閉視窗
      - 驗證：目前視窗的所有分頁（含分頁群組名稱、顏色）是否正確儲存、視窗是否正確保留或關閉
   - **一鍵還原**：點擊清單或群組的「開啟」按鈕一鍵還原分頁
      - 驗證：測試「在目前視窗」或「在新視窗」開啟，確認分頁群組結構（名稱與顏色）、分頁順序是否完整還原。
   - **清單管理**：
      - 新增分頁（輸入網址或從書籤中選擇）、群組
      - 透過拖曳可重新排序同清單中的分頁與群組（若要將項目移動至其他清單，請利用移動按鈕進行操作）
      - **清單操作**：刪除與其他清單重複的分頁、合併兩清單、刪除
      - **群組操作**：釘選、變更顏色、移動至其他清單（放在清單最後）、刪除
      - **分頁操作**：釘選、複製網址、編輯名稱或備註、移動至其他清單（放在清單最後）、刪除

#### 3. 分享與雲端協作
   - **產生連結**：在清單底部點擊「分享清單」，可設定有效期限與自訂 ID（選用）
   - **檢視分享清單**：複製分享連結（點擊「顯示分享資訊」查看），或在 App 的 List Search 頁面（/pages）輸入隨機/自訂 ID 開啟
      - 分享清單僅供閱讀
   - **跨裝置分頁還原**：若在已安裝套件的 Chrome 瀏覽器查看分享清單，點擊「開啟清單」按鈕可在目前視窗/新視窗還原分頁
   
#### 4. 暫存清單功能
   - 在任何網頁上對連結點擊右鍵，選擇「加入暫存清單」
   - 暫存的連結會顯示在 Extension 的暫存清單中，可透過移動按鈕，整理至其他正式清單

#### 5. 數據與系統監控
   - **數據儀表板**：訪問 App 的 Dashboard 頁面（/dashboard），檢視使用者統計數據與圖表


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

## Localhost 安裝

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

**在專案根目錄建立 `.env.local` 檔案：**

```env
# MongoDB Atlas Connection String
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/tab-organizer?retryWrites=true&w=majority

# Application URL
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

**Extension 分享 API 設定：**
將 `extension/share-config.js` 第二行的 `SHARE_DEFAULT_API_URL` 改為開發環境網址：

```js
if (!window.SHARE_DEFAULT_API_URL) {
   window.SHARE_DEFAULT_API_URL = 'http://localhost:3000/api/lists';
}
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


### 資料庫清理（選用）

如果需要清理測試資料，可使用以下方式：

**方式一：使用 npm script（推薦）**
```bash
npm run cleanup:all:noninteractive
```

**方式二：直接執行腳本**
```bash
node scripts/cleanup-all-data-force.js
```

**注意事項：**
- 此指令會刪除資料庫中以下 Collections 的所有資料：
  - `user_activities` - 使用者活動統計
  - `web_stats` - 網頁瀏覽統計
  - `system_daily_stats` - 系統每日統計
  - `lists` - 分享的清單資料
- 執行前請確認已備份重要資料
- 清理後，Extension 的下一次心跳會自動觸發重新初始化
