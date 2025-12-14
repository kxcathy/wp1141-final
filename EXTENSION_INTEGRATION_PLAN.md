# Extension 分享功能整合計畫

## 📊 目前 Extension 狀態分析

### ✅ 已實作的功能

1. **資料持久化**
   - ✅ 使用 `chrome.storage.local` 儲存清單
   - ✅ `storage.js` 模組化儲存邏輯
   - ✅ `background.js` 已整合持久化功能

2. **分享功能核心**
   - ✅ `createShareControls()` - 分享控制面板 UI
   - ✅ `publishListFor()` - 發布清單到後端 API
   - ✅ 分享狀態顯示（成功/失敗）
   - ✅ 分享連結複製功能

3. **UI 樣式**
   - ✅ `.share-controls` 樣式完整
   - ✅ `.share-status` 樣式完整
   - ✅ 響應式設計

4. **API 連接**
   - ✅ 使用 `SHARE_API_URL` 連接後端
   - ✅ 錯誤處理機制
   - ✅ 載入狀態顯示

### ⚠️ 需要改進/補強的功能

1. **時間格式支援**
   - ❌ 目前只支援 `expireDays`（天數）
   - ⚠️ 未支援 `expireDuration` 格式（"X天Y小時Z分鐘"）

2. **已發布清單狀態**
   - ❌ 未記錄清單是否已發布
   - ❌ 未儲存已發布清單的 randomId/customId
   - ❌ 無法更新已發布的清單

3. **API URL 配置**
   - ⚠️ 目前硬編碼為 `http://localhost:3000`
   - ⚠️ 需要支援生產環境 URL

4. **功能完整性**
   - ❌ 未支援更新自訂 ID
   - ❌ 未支援更新已發布清單內容

---

## 🎯 整合計畫

### Phase 1: 基礎功能補強（優先）

#### 1.1 支援時間格式 `expireDuration`
**目標**：讓 Extension 支援 "X天Y小時Z分鐘" 格式

**實作內容**：
- [ ] 在 `lists-ui.js` 中加入時間格式輸入選項
- [ ] 提供兩種模式：
  - 簡單模式：下拉選單（1天、3天、7天、30天）
  - 進階模式：文字輸入框（支援 "1天2小時30分鐘"）
- [ ] 驗證時間格式
- [ ] 更新 `publishListFor()` 函數支援 `expireDuration`

**檔案修改**：
- `extension/lists-ui.js` - 更新 `createShareControls()` 和 `publishListFor()`

#### 1.2 記錄已發布清單狀態
**目標**：儲存清單的發布狀態和分享資訊

**實作內容**：
- [ ] 在清單資料結構中加入：
  ```javascript
  {
    sharedInfo: {
      randomId: string,
      customId?: string,
      shareUrl: string,
      publishedAt: timestamp,
      expireTime: timestamp
    }
  }
  ```
- [ ] 發布成功後更新清單狀態
- [ ] 在 UI 中顯示已發布狀態
- [ ] 已發布清單顯示分享連結（不需要重新發布）

**檔案修改**：
- `extension/background.js` - 更新資料結構
- `extension/lists-ui.js` - 更新 UI 顯示邏輯
- `extension/storage.js` - 確保資料結構相容

#### 1.3 API URL 配置管理
**目標**：支援不同環境的 API URL

**實作內容**：
- [ ] 在 `share-config.js` 中提供配置選項
- [ ] 支援環境變數或設定檔
- [ ] 提供預設值（localhost 開發環境）
- [ ] 可選：在 Extension 選項頁面中設定

**檔案修改**：
- `extension/share-config.js` - 增強配置管理
- 可選：`extension/options.html` + `extension/options.js` - 設定頁面

---

### Phase 2: 進階功能（次要）

#### 2.1 更新已發布清單
**目標**：允許更新已發布清單的內容

**實作內容**：
- [ ] 在已發布清單旁加入「更新」按鈕
- [ ] 呼叫 `PUT /api/lists/[id]/update` API
- [ ] 顯示更新狀態

**檔案修改**：
- `extension/lists-ui.js` - 新增更新功能

#### 2.2 更新自訂 ID
**目標**：允許為已發布清單設定/更新自訂 ID

**實作內容**：
- [ ] 在已發布清單中顯示自訂 ID 輸入框
- [ ] 呼叫 `PUT /api/lists/[id]/custom-id` API
- [ ] 驗證自訂 ID 格式
- [ ] 顯示設定結果

**檔案修改**：
- `extension/lists-ui.js` - 新增自訂 ID 管理功能

#### 2.3 清單狀態同步
**目標**：檢查已發布清單是否過期

**實作內容**：
- [ ] 顯示清單過期時間
- [ ] 過期清單顯示警告
- [ ] 可選：自動檢查清單狀態

**檔案修改**：
- `extension/lists-ui.js` - 新增狀態檢查邏輯

---

### Phase 3: 使用者體驗優化（可選）

#### 3.1 分享對話框優化
**目標**：改善分享流程的使用者體驗

**實作內容**：
- [ ] 使用彈出式對話框（而非內嵌控制面板）
- [ ] 更清晰的步驟指引
- [ ] 預覽分享連結
- [ ] QR Code 生成（可選）

#### 3.2 批量操作
**目標**：支援批量分享多個清單

**實作內容**：
- [ ] 選擇多個清單
- [ ] 批量發布功能
- [ ] 批量操作狀態顯示

---

## 📝 實作優先順序

### 🔴 高優先級（必須實作）
1. ✅ **Phase 1.1** - 支援 `expireDuration` 格式
2. ✅ **Phase 1.2** - 記錄已發布清單狀態
3. ✅ **Phase 1.3** - API URL 配置管理

### 🟡 中優先級（建議實作）
4. **Phase 2.1** - 更新已發布清單
5. **Phase 2.2** - 更新自訂 ID

### 🟢 低優先級（可選）
6. **Phase 2.3** - 清單狀態同步
7. **Phase 3** - 使用者體驗優化

---

## 🔧 技術細節

### 資料結構變更

**目前的清單結構**：
```javascript
{
  id: string,
  name: string,
  createdAt: number,
  tabs: Array<{id, title, url, pinned}>
}
```

**建議的新結構**：
```javascript
{
  id: string,
  name: string,
  createdAt: number,
  tabs: Array<{id, title, url, pinned}>,
  sharedInfo?: {
    randomId: string,
    customId?: string,
    shareUrl: string,
    publishedAt: number,
    expireTime: number
  }
}
```

### API 呼叫範例

**發布清單**：
```javascript
POST /api/lists
{
  websiteList: [...],
  expireDuration: "7天"  // 或 expireDays: 7
  customId: "my-list"    // 可選
}
```

**更新清單**：
```javascript
PUT /api/lists/{randomId}/update
{
  websiteList: [...]
}
```

**更新自訂 ID**：
```javascript
PUT /api/lists/{randomId}/custom-id
{
  customId: "new-custom-id"
}
```

---

## 📋 檢查清單

### 功能完整性
- [ ] 支援 `expireDuration` 格式
- [ ] 記錄已發布清單狀態
- [ ] API URL 可配置
- [ ] 更新已發布清單
- [ ] 更新自訂 ID
- [ ] 顯示過期時間

### 錯誤處理
- [ ] 網路錯誤處理
- [ ] API 錯誤訊息顯示
- [ ] 驗證錯誤處理
- [ ] 超時處理

### 使用者體驗
- [ ] 載入狀態顯示
- [ ] 成功/失敗提示
- [ ] 分享連結易於複製
- [ ] 已發布狀態清晰顯示

---

## 🚀 開始實作

建議從 **Phase 1** 開始，依序實作：
1. 先實作 `expireDuration` 支援
2. 再實作已發布狀態記錄
3. 最後完善 API URL 配置

每個階段完成後進行測試，確保功能正常運作。



