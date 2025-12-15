# 拖曳排序實作計畫

## 目標
重新實作拖曳排序邏輯和拖曳目標位置偵測功能，確保所有情況都正確處理，使用新結構（`items`）。

## 功能範圍

本計畫包含兩個主要功能：
1. **拖曳目標位置偵測**：在拖曳過程中，偵測滑鼠位置對應的目標元素和插入位置
2. **拖曳排序**：根據偵測到的目標位置，執行實際的排序操作

## 拖曳排序的三種情況

### 1. 群組拖曳
**行為：** 直接操作 `items` 陣列排序

**實作步驟：**
1. 從 `items` 中找到被拖曳的群組 item（`type === 'group'` 且 `id === draggedGroupId`）
2. 從 `items` 中移除被拖曳的 item
3. 使用目標群組的 `groupId` 在 `items` 陣列中查找目標 item（`items.findIndex(item => item.type === 'group' && item.id === targetGroupId)`）
4. 根據插入位置（'before'/'after'）決定插入方式：
   - 'before'：插入到目標 item 之前（`items.splice(targetItemIndex, 0, draggedItem)`）
   - 'after'：插入到目標 item 之後（`items.splice(targetItemIndex + 1, 0, draggedItem)`）
5. 如果沒有找到目標（滑鼠在所有元素下方），插入到最後（`items.push(draggedItem)`）
6. 保存變更

**注意事項：**
- **不使用索引**：直接通過 `groupId` 動態查找目標位置
- 同清單內拖曳時，如果源位置在目標位置之前，移除後再查找目標位置，會自動找到正確的位置（因為是動態查找）
- 跨清單拖曳時，需要從來源清單移除，並在目標清單插入

---

### 2. 未分組分頁拖曳

#### 2.1 拖曳進群組
**行為：** 移除該 `ungroup` item，並把 tab 移入 `group` item

**實作步驟：**
1. 從 `items` 中找到包含該 tab 的 `ungroup` item（`item.type === 'ungroup' && item.tabs[0]?.url === draggedTabUrl`）
2. 提取 tab（`ungroup` item 的 `tabs[0]`）
3. 從 `items` 中移除該 `ungroup` item
4. 找到目標群組 item（`type === 'group'` 且 `id === targetGroupId`）
5. 如果目標是空群組的 drop target：直接插入到群組開頭（`targetGroupItem.tabs.unshift(tab)` 或 `targetGroupItem.tabs.splice(0, 0, tab)`）
6. 如果目標是群組內的分頁：使用 `targetTabUrl` 在群組的 `tabs` 陣列中查找目標 tab（`targetGroupItem.tabs.findIndex(t => t.url === targetTabUrl)`）
7. 根據插入位置（'before'/'after'）決定插入方式：
   - 'before'：插入到目標 tab 之前（`targetGroupItem.tabs.splice(targetTabIndex, 0, tab)`）
   - 'after'：插入到目標 tab 之後（`targetGroupItem.tabs.splice(targetTabIndex + 1, 0, tab)`）
8. 保存變更

**注意事項：**
- **不使用索引**：直接通過 `tabUrl` 動態查找目標 tab 位置
- 如果目標是空群組，直接插入到開頭

#### 2.2 其他情況（拖曳到未分組區域）
**行為：** 直接操作 `items` 陣列排序

**實作步驟：**
1. 從 `items` 中找到包含該 tab 的 `ungroup` item（`item.type === 'ungroup' && item.tabs[0]?.url === draggedTabUrl`）
2. 從 `items` 中移除該 `ungroup` item
3. 使用目標 tab 的 `targetTabUrl` 在 `items` 陣列中查找目標 `ungroup` item（`items.findIndex(item => item.type === 'ungroup' && item.tabs[0]?.url === targetTabUrl)`）
4. 根據插入位置（'before'/'after'）決定插入方式：
   - 'before'：插入到目標 item 之前（`items.splice(targetItemIndex, 0, draggedItem)`）
   - 'after'：插入到目標 item 之後（`items.splice(targetItemIndex + 1, 0, draggedItem)`）
5. 如果沒有找到目標（滑鼠在所有元素下方），插入到最後（`items.push(draggedItem)`）
6. 保存變更

**注意事項：**
- **不使用索引**：直接通過 `tabUrl` 動態查找目標位置
- 同清單內拖曳時，如果源位置在目標位置之前，移除後再查找目標位置，會自動找到正確的位置（因為是動態查找）

---

### 3. 群組內分頁拖曳

#### 3.1 同群組內拖曳
**行為：** 直接操作 `tabs` 陣列排序

**實作步驟：**
1. 找到包含該 tab 的群組 item（`type === 'group'` 且 `id === sourceGroupId`）
2. 從群組的 `tabs` 陣列中移除該 tab（使用 `draggedTabUrl` 查找：`groupItem.tabs.findIndex(t => t.url === draggedTabUrl)`）
3. 使用目標 tab 的 `targetTabUrl` 在群組的 `tabs` 陣列中查找目標 tab（`groupItem.tabs.findIndex(t => t.url === targetTabUrl)`）
4. 根據插入位置（'before'/'after'）決定插入方式：
   - 'before'：插入到目標 tab 之前（`groupItem.tabs.splice(targetTabIndex, 0, tab)`）
   - 'after'：插入到目標 tab 之後（`groupItem.tabs.splice(targetTabIndex + 1, 0, tab)`）
5. 如果沒有找到目標（不應該發生），插入到最後（`groupItem.tabs.push(tab)`）
6. 保存變更

**注意事項：**
- **不使用索引**：直接通過 `tabUrl` 動態查找目標 tab 位置
- 不需要修改 `items` 陣列的順序，只需要修改群組內部的 `tabs` 陣列
- 同群組內拖曳時，如果源位置在目標位置之前，移除後再查找目標位置，會自動找到正確的位置（因為是動態查找）

#### 3.2 跨群組拖曳
**行為：** 移除原 tab，加入目標群組

**實作步驟：**
1. 找到來源群組 item（`type === 'group'` 且 `id === sourceGroupId`）
2. 從來源群組的 `tabs` 陣列中移除該 tab（使用 `draggedTabUrl` 查找）
3. 找到目標群組 item（`type === 'group'` 且 `id === targetGroupId`）
4. 如果目標是空群組的 drop target：直接插入到群組開頭（`targetGroupItem.tabs.unshift(tab)`）
5. 如果目標是群組內的分頁：使用 `targetTabUrl` 在目標群組的 `tabs` 陣列中查找目標 tab（`targetGroupItem.tabs.findIndex(t => t.url === targetTabUrl)`）
6. 根據插入位置（'before'/'after'）決定插入方式：
   - 'before'：插入到目標 tab 之前（`targetGroupItem.tabs.splice(targetTabIndex, 0, tab)`）
   - 'after'：插入到目標 tab 之後（`targetGroupItem.tabs.splice(targetTabIndex + 1, 0, tab)`）
7. 保存變更

**注意事項：**
- **不使用索引**：直接通過 `tabUrl` 動態查找目標 tab 位置
- 不需要修改 `items` 陣列的順序，只需要修改兩個群組內部的 `tabs` 陣列
- 跨群組拖曳時，不需要考慮索引調整（因為是從不同陣列移除和插入）

#### 3.3 拖曳到未分組區域
**行為：** 移除原 tab，新增 `ungroup` item

**實作步驟：**
1. 找到來源群組 item（`type === 'group'` 且 `id === sourceGroupId`）
2. 從來源群組的 `tabs` 陣列中移除該 tab（使用 `draggedTabUrl` 查找）
3. 創建新的 `ungroup` item，包含該 tab
4. 使用目標 tab 的 `targetTabUrl` 在 `items` 陣列中查找目標 `ungroup` item（`items.findIndex(item => item.type === 'ungroup' && item.tabs[0]?.url === targetTabUrl)`）
5. 根據插入位置（'before'/'after'）決定插入方式：
   - 'before'：插入到目標 item 之前（`items.splice(targetItemIndex, 0, newUngroupItem)`）
   - 'after'：插入到目標 item 之後（`items.splice(targetItemIndex + 1, 0, newUngroupItem)`）
6. 如果沒有找到目標（滑鼠在所有元素下方），插入到最後（`items.push(newUngroupItem)`）
7. 保存變更

**注意事項：**
- **不使用索引**：直接通過 `tabUrl` 動態查找目標位置
- 需要修改 `items` 陣列的順序

---

## 拖曳目標位置偵測

### 為什麼需要偵測插入位置？

插入位置（'before'/'after'）是必要的，原因如下：

1. **視覺反饋需求**：
   - 用戶拖曳時，需要看到 placeholder 顯示在目標元素之前或之後
   - 這讓用戶清楚知道元素會被插入到哪個位置
   - 如果沒有插入位置，placeholder 無法正確顯示

2. **精確定位**：
   - 如果只知道目標元素，但不知道是插入到它之前還是之後，就無法確定最終位置
   - 例如：拖曳元素 A 到元素 B，如果不知道是 'before' 還是 'after'，就無法確定 A 應該在 B 的前面還是後面
   - 兩個相鄰元素之間有兩個可能的插入位置（前一個的 'after' 或後一個的 'before'），需要根據滑鼠位置判斷

3. **配合 ID/URL 查找策略**：
   - 雖然不使用索引，但 'before'/'after' 仍然需要，因為：
     - 找到目標元素後，需要知道是插入到它之前還是之後
     - 例如：找到目標 tab 後，'before' 表示插入到該 tab 之前，'after' 表示插入到該 tab 之後
   - 實作方式：
     - 使用目標元素的 `groupId` 或 `tabUrl` 在陣列中查找目標位置
     - 找到目標位置後，根據 'before'/'after' 決定插入方式：
       - 'before'：`array.splice(targetIndex, 0, newItem)`
       - 'after'：`array.splice(targetIndex + 1, 0, newItem)`

4. **使用者體驗**：
   - 用戶可以通過滑鼠位置精確控制插入位置
   - 滑鼠在元素上半部 → 'before'
   - 滑鼠在元素下半部 → 'after'
   - 這符合直覺的拖曳操作體驗

### 功能需求

在拖曳過程中，需要持續偵測：
1. **目標元素**：滑鼠位置對應的 DOM 元素（分頁、群組或空群組 drop target）
2. **插入位置**：'before'（插入到目標元素之前）或 'after'（插入到目標元素之後）
3. **目標元素的識別資訊**：
   - 如果目標是群組：記錄 `groupId`
   - 如果目標是未分組分頁：記錄 `tabUrl`
   - 如果目標是群組內的分頁：記錄 `groupId` 和 `tabUrl`
   - 如果目標是空群組 drop target：記錄 `groupId`
4. **不需要索引**：直接使用識別資訊在陣列中動態查找目標元素

### 實作步驟

#### 1. 獲取所有可拖曳目標
- 查詢清單容器內的所有可拖曳元素：
  - `li[data-drag-type="tab"]` - 分頁元素
  - `.tab-group[data-drag-type="group"]` - 群組元素
  - `.empty-group-drop-target[data-drag-type="group-empty"]` - 空群組 drop target
- 過濾掉被拖曳的源元素
- 只包含與源元素在同一個清單容器內的元素

#### 2. 過濾可見目標
- 檢查每個目標元素是否在視窗可見區域內
- 只保留可見的元素，用於碰撞檢測

#### 3. 碰撞檢測
- 按垂直位置排序所有可見目標
- 找出最接近滑鼠位置的目標元素：
  - 檢查滑鼠是否在元素的水平範圍內（相對於清單容器）
  - 檢查滑鼠是否在元素的垂直範圍內
  - 計算滑鼠與元素中點的距離
- 確定插入位置：
  - 使用元素中點（midpoint）判斷 'before' 或 'after'
  - 加入滯後機制（hysteresis）避免在邊界附近來回切換

#### 4. 穩定性檢查
- 檢查是否應該更新 placeholder 位置
- 如果目標元素或位置改變，需要移動足夠的距離才更新
- 如果是在相鄰元素之間切換，需要更大的移動距離

#### 5. 更新 Placeholder
- 根據目標元素和插入位置，更新 placeholder 的 DOM 位置
- 確保 placeholder 顯示在正確的位置，提供視覺反饋

#### 6. 提取目標識別資訊
- 根據目標元素，提取識別資訊：
  - 如果目標是群組：提取 `groupId`
  - 如果目標是未分組分頁：提取 `tabUrl`
  - 如果目標是群組內的分頁：提取 `groupId` 和 `tabUrl`
  - 如果目標是空群組 drop target：提取 `groupId`
- **簡化策略**：不需要計算索引，直接使用 id/URL 識別資訊在陣列中動態查找目標位置

### 核心函數

#### `getAllDraggableTargets()`
獲取所有可拖曳目標元素
- 輸入：無（使用 `pointerDragState.sourceElement` 和 `sourceListId`）
- 輸出：`Array<{element: HTMLElement, type: string, location: Object}>`
- 功能：
  - 獲取源元素所在的清單容器
  - 查詢容器內的所有可拖曳元素
  - 構建每個元素的 location 對象
  - 返回目標陣列

#### `isElementInViewport(rect)`
檢查元素是否在視窗可見區域內
- 輸入：`DOMRect` 對象
- 輸出：`boolean`
- 功能：檢查元素是否與視窗有交集

#### `performCollisionDetection()`
執行碰撞檢測，找出目標元素和插入位置
- 輸入：無（使用 `pointerDragState.currentPosition`）
- 輸出：無（更新 `pointerDragState.currentTarget` 和 `currentInsertType`）
- 功能：
  - 獲取所有可拖曳目標
  - 過濾可見目標
  - 按垂直位置排序
  - 找出最接近滑鼠位置的目標
  - 確定插入位置（考慮滯後機制）
  - 更新 placeholder 位置

#### `shouldUpdatePlaceholder(newTarget, newPosition, mouseY)`
檢查是否應該更新 placeholder 位置（穩定性判斷）
- 輸入：新的目標元素、新的插入位置、當前滑鼠 Y 座標
- 輸出：`boolean`
- 功能：
  - 檢查目標元素或位置是否改變
  - 檢查滑鼠移動距離是否足夠
  - 檢查是否為相鄰元素切換（需要更大的移動距離）

#### `updatePlaceholderPosition(targetElement, insertPosition)`
更新 placeholder 的位置（動態移動到目標位置）
- 輸入：目標元素、插入位置
- 輸出：無
- 功能：
  - 檢查目標元素是否在視窗內和源容器內
  - 確定目標父容器
  - 移動 placeholder 到正確位置
  - 調整 placeholder 樣式（根據父容器類型）

#### `extractTargetInfo(targetElement)`
根據目標元素，提取識別資訊
- 輸入：目標 DOM 元素
- 輸出：`{targetType, targetGroupId, targetTabUrl}` 或 `null`（如果沒有目標）
- 功能：
  - 根據目標元素的 `data-drag-type` 判斷類型（'tab'/'group'/'group-empty'）
  - 提取 `data-group-id` 作為 `targetGroupId`（如果有）
  - 提取 `data-tab-url` 作為 `targetTabUrl`（如果有）
  - **簡化**：只提取識別資訊，不計算索引

### 注意事項

1. **效能優化：**
   - 使用節流（throttle）限制碰撞檢測的執行頻率（約 60fps）
   - 只檢測可見區域內的元素

2. **穩定性：**
   - 使用滯後機制避免 placeholder 在邊界附近來回切換
   - 檢查移動距離，只有移動足夠遠才更新位置

3. **視覺反饋：**
   - placeholder 應該平滑移動到目標位置
   - 根據父容器類型調整 placeholder 樣式

4. **邊界情況：**
   - 滑鼠在所有元素上方：選擇第一個元素，插入位置為 'before'
   - 滑鼠在所有元素下方：選擇最後一個元素，插入位置為 'after'
   - 沒有目標元素：插入到最後

---

## 實作架構

### 核心函數

#### 1. `reorderGroupInItems(listId, draggedGroupId, targetGroupId, insertPosition, sourceListId, sourceLocation)`
處理群組拖曳排序
- 輸入：清單 ID、被拖曳的群組 ID、目標群組 ID、插入位置（'before'/'after'）、來源清單 ID、來源位置
- 輸出：無（直接修改 `items` 並保存）
- **簡化**：使用 `targetGroupId` 直接查找目標位置，不使用索引

#### 2. `reorderUngroupedTabInItems(listId, draggedTabUrl, targetTabUrl, insertPosition, sourceListId, sourceLocation)`
處理未分組分頁拖曳排序（拖曳到未分組區域）
- 輸入：清單 ID、被拖曳的分頁 URL、目標分頁 URL、插入位置（'before'/'after'）、來源清單 ID、來源位置
- 輸出：無（直接修改 `items` 並保存）
- **簡化**：使用 `targetTabUrl` 直接查找目標位置，不使用索引

#### 3. `moveTabToGroup(listId, draggedTabUrl, targetGroupId, targetTabUrl, insertPosition, sourceListId, sourceLocation)`
處理分頁拖曳進群組
- 輸入：清單 ID、被拖曳的分頁 URL、目標群組 ID、目標分頁 URL（可選，如果是空群組則為 null）、插入位置（'before'/'after'）、來源清單 ID、來源位置
- 輸出：無（直接修改 `items` 並保存）
- **簡化**：使用 `targetTabUrl` 直接查找目標 tab 位置，不使用索引

#### 4. `reorderTabInGroup(listId, groupId, draggedTabUrl, targetTabUrl, insertPosition, sourceLocation)`
處理同群組內分頁拖曳排序
- 輸入：清單 ID、群組 ID、被拖曳的分頁 URL、目標分頁 URL、插入位置（'before'/'after'）、來源位置
- 輸出：無（直接修改群組的 `tabs` 陣列並保存）
- **簡化**：使用 `targetTabUrl` 直接查找目標 tab 位置，不使用索引

#### 5. `moveTabBetweenGroups(listId, draggedTabUrl, sourceGroupId, targetGroupId, targetTabUrl, insertPosition, sourceListId, sourceLocation)`
處理跨群組分頁拖曳
- 輸入：清單 ID、被拖曳的分頁 URL、來源群組 ID、目標群組 ID、目標分頁 URL（可選，如果是空群組則為 null）、插入位置（'before'/'after'）、來源清單 ID、來源位置
- 輸出：無（直接修改兩個群組的 `tabs` 陣列並保存）
- **簡化**：使用 `targetTabUrl` 直接查找目標 tab 位置，不使用索引

#### 6. `moveTabFromGroupToUngrouped(listId, draggedTabUrl, sourceGroupId, targetTabUrl, insertPosition, sourceListId, sourceLocation)`
處理群組內分頁拖曳到未分組區域
- 輸入：清單 ID、被拖曳的分頁 URL、來源群組 ID、目標分頁 URL、插入位置（'before'/'after'）、來源清單 ID、來源位置
- 輸出：無（直接修改 `items` 並保存）
- **簡化**：使用 `targetTabUrl` 直接查找目標位置，不使用索引

### 輔助函數

#### `findItemByGroupId(list, groupId)`
根據群組 ID，找到對應的 item
- 輸入：清單對象、群組 ID
- 輸出：`{ itemIndex, item }` 或 `null`
- 功能：
  - 在 `items` 陣列中查找 `type === 'group'` 且 `id === groupId` 的 item
  - 返回 item 的索引和 item 對象

#### `findItemByTabUrl(list, tabUrl)`
根據 tab URL，找到對應的 `ungroup` item
- 輸入：清單對象、分頁 URL
- 輸出：`{ itemIndex, item }` 或 `null`
- 功能：
  - 在 `items` 陣列中查找 `type === 'ungroup'` 且 `tabs[0]?.url === tabUrl` 的 item
  - 返回 item 的索引和 item 對象

#### `findTabInGroup(groupItem, tabUrl)`
根據 tab URL，找到對應的 tab 在群組 `tabs` 陣列中的位置
- 輸入：群組 item 對象、分頁 URL
- 輸出：`{ tabIndex, tab }` 或 `null`
- 功能：
  - 在群組的 `tabs` 陣列中查找 `url === tabUrl` 的 tab
  - 返回 tab 的索引和 tab 對象

#### `insertItemAtPosition(items, targetItemIndex, newItem, insertPosition)`
將新 item 插入到目標 item 的指定位置
- 輸入：items 陣列、目標 item 索引、新的 item、插入位置（'before'/'after'）
- 輸出：無（直接修改陣列）
- 功能：
  - 如果 `targetItemIndex >= 0`：
    - 'before'：使用 `items.splice(targetItemIndex, 0, newItem)`
    - 'after'：使用 `items.splice(targetItemIndex + 1, 0, newItem)`
  - 如果 `targetItemIndex === -1`（沒有找到目標），使用 `items.push(newItem)`

#### `insertTabAtPosition(tabs, targetTabIndex, newTab, insertPosition)`
將新 tab 插入到目標 tab 的指定位置
- 輸入：tabs 陣列、目標 tab 索引、新的 tab、插入位置（'before'/'after'）
- 輸出：無（直接修改陣列）
- 功能：
  - 如果 `targetTabIndex >= 0`：
    - 'before'：使用 `tabs.splice(targetTabIndex, 0, newTab)`
    - 'after'：使用 `tabs.splice(targetTabIndex + 1, 0, newTab)`
  - 如果 `targetTabIndex === -1`（沒有找到目標），使用 `tabs.push(newTab)`

---

## 實作順序

### 階段 0：實作拖曳目標位置偵測

1. **實作基礎函數**
   - `getAllDraggableTargets()` - 獲取所有可拖曳目標
   - `isElementInViewport()` - 檢查元素是否可見

2. **實作碰撞檢測**
   - `performCollisionDetection()` - 執行碰撞檢測
   - `shouldUpdatePlaceholder()` - 穩定性檢查
   - `updatePlaceholderPosition()` - 更新 placeholder 位置

3. **實作識別資訊提取**
   - `extractTargetInfo()` - 從目標 DOM 元素提取識別資訊（groupId/tabUrl）

4. **整合到拖曳系統**
   - 在 `handlePointerMove` 中調用 `performCollisionDetection`
   - 在 `endPointerDrag` 中調用 `extractTargetInfo`

### 階段 1：實作排序輔助函數

1. **實作查找函數**
   - `findItemByGroupId` - 根據群組 ID 查找 item
   - `findItemByTabUrl` - 根據 tab URL 查找 ungroup item
   - `findTabInGroup` - 根據 tab URL 在群組中查找 tab
   - `insertItemAtPosition` - 將 item 插入到目標 item 的指定位置
   - `insertTabAtPosition` - 將 tab 插入到目標 tab 的指定位置

### 階段 2：實作群組拖曳排序

1. **實作群組拖曳**
   - `reorderGroupInItems` - 處理群組拖曳排序

### 階段 3：實作未分組分頁拖曳排序

1. **實作未分組分頁拖曳**
   - `reorderUngroupedTabInItems` - 處理未分組分頁拖曳到未分組區域
   - `moveTabToGroup` - 處理分頁拖曳進群組

### 階段 4：實作群組內分頁拖曳排序

1. **實作群組內分頁拖曳**
   - `reorderTabInGroup` - 處理同群組內分頁拖曳排序
   - `moveTabBetweenGroups` - 處理跨群組分頁拖曳
   - `moveTabFromGroupToUngrouped` - 處理群組內分頁拖曳到未分組區域

### 階段 5：整合排序邏輯

1. **整合到拖曳系統**
   - 更新 `endPointerDrag` 函數，根據偵測到的目標位置調用對應的排序函數
   - 更新 `handleTabDrop` 和 `handleGroupDrop` 函數（如果仍在使用）

---

## 注意事項

1. **不使用索引，直接通過 ID/URL 查找：**
   - **完全避免索引錯誤**：不依賴索引，直接通過 id/URL 動態查找目標位置
   - 同清單內拖曳時，移除源元素後再查找目標位置，會自動找到正確的位置（因為是動態查找）
   - 同群組內拖曳時，移除源 tab 後再查找目標 tab 位置，會自動找到正確的位置（因為是動態查找）
   - **優點**：id/URL 是唯一識別符，不會因為陣列變化而改變，更可靠

2. **插入位置處理：**
   - 'before'：插入到目標元素之前
   - 'after'：插入到目標元素之後
   - 如果找不到目標元素（滑鼠在所有元素下方），插入到最後

3. **跨清單拖曳：**
   - 跨清單拖曳時，分頁的 `pinned` 狀態應重置為 `false`
   - 需要同時保存來源清單和目標清單

4. **No-Op 檢查：**
   - 在執行排序前，檢查是否為 No-Op（位置沒有改變）
   - 如果為 No-Op，直接返回，不執行任何操作
   - 檢查方式：比較源元素的 id/URL 和目標元素的 id/URL，以及插入位置

5. **錯誤處理：**
   - 所有函數都應該檢查必要的 item 是否存在
   - 如果找不到對應的 item，應該記錄錯誤並返回
   - 如果找不到目標位置，插入到最後

6. **向後兼容：**
   - 如果 `list.items` 不存在，應該初始化為空陣列
   - 可以考慮在必要時從舊結構遷移

