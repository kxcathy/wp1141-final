# Extension Telemetry 流程說明

## 用戶追蹤流程

### 第一次觸發 user+1 的時機

**一般使用時，第一次觸發 user+1 發生在：**

1. **Extension 第一次安裝時**
   - 當用戶第一次安裝 extension 時，`getOrCreateTelemetryUserId()` 會被調用
   - 如果 `chrome.storage.local` 中沒有 `userId`，會創建新的 UUID
   - 創建新 UUID 時會自動調用 `/api/track/install` API
   - **這是第一次觸發 user+1 的時機**

2. **Extension 啟動時（如果之前沒有 userId）**
   - Extension 啟動時，`stateInitialization` 完成後會調用 `sendTelemetryHeartbeat()`
   - `sendTelemetryHeartbeat()` 內部會調用 `getOrCreateTelemetryUserId()`
   - 如果沒有 `userId`，會創建新的並觸發 install 追蹤

### Heartbeat 觸發時機

`sendTelemetryHeartbeat()` 會在以下情況被調用：

1. **Extension 啟動時**
   - `stateInitialization` 完成後（第 536 行）

2. **清單狀態改變時**
   - `saveState()` 執行後（第 160 行）
   - 例如：新增清單、刪除清單、修改清單等

### 404 錯誤處理

**問題：** 當資料庫被清空後，extension 的 `chrome.storage.local` 中還保存著舊的 `userId`，但資料庫中已經沒有這個用戶了，所以會返回 404。

**解決方案：**
- 當收到 404 錯誤時，extension 會：
  1. 清除本地的 `userId` 和 `lastPing`
  2. 重新調用 `getOrCreateTelemetryUserId()`（會創建新的 UUID 並觸發 install）
  3. 這樣可以自動恢復，不需要手動清除 extension 的 storage

**這只會在測試時發生**（當你清空資料庫時），一般使用時不會有這個問題。

## 測試建議

### 測試 Extension 是否會觸發

1. **清空資料庫**
   ```bash
   npm run cleanup:all:noninteractive
   ```

2. **清除 Extension 的本地儲存**
   - 打開 Chrome Extension 的開發者工具
   - 在 Console 中執行：
     ```javascript
     chrome.storage.local.clear(() => {
       console.log('Storage cleared');
     });
     ```

3. **重新載入 Extension**
   - 在 `chrome://extensions/` 頁面點擊「重新載入」

4. **檢查 Console**
   - 應該看到：
     ```
     [Telemetry] created new user id: <UUID>
     [Telemetry] install ping failed: ... (可能失敗，但不影響)
     [Telemetry] sending heartbeat with stats: ...
     [Telemetry] ✅ Heartbeat 成功
     ```

5. **檢查資料庫**
   ```bash
   curl http://localhost:3000/api/stats/overview | jq
   ```
   - 應該看到 `totalInstalls: 1`

### 測試 404 錯誤恢復

1. **確保 Extension 有 userId**
   - 正常使用 extension，讓它產生 userId

2. **清空資料庫**
   ```bash
   npm run cleanup:all:noninteractive
   ```

3. **觸發 heartbeat**（例如：新增一個清單）

4. **檢查 Console**
   - 應該看到：
     ```
     [Telemetry] Non-200 response: 404 ...
     [Telemetry] 收到 404，清除本地 userId 並重新觸發 install
     [Telemetry] created new user id: <新UUID>
     [Telemetry] ✅ Heartbeat 成功
     ```

5. **檢查資料庫**
   - 應該看到新的用戶被創建

## 相關檔案

- **Extension 邏輯**：`extension/background.js`
  - `getOrCreateTelemetryUserId()` (第 300 行)
  - `sendTelemetryHeartbeat()` (第 331 行)
- **API 端點**：
  - `app/api/track/install/route.ts` - 安裝追蹤
  - `app/api/track/active/route.ts` - 心跳追蹤
