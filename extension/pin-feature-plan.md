# 釘選功能調整實作計畫

## 目標

調整釘選功能，使其支援群組和未分組分頁，並實現以下行為：
1. 群組和未分組分頁都可以釘選（顯示釘選按鈕）
2. 被釘選的 item，移動到 items 陣列的最前面
3. 取消釘選，移動到最後一個釘選 item 的後面
4. 拖曳到被釘選 item 前面或之間，自動加上釘選
5. 拖曳到未釘選 item 之間或後面，自動移除釘選狀態

## 目前狀況

### 已實作的功能
- `togglePinForUngroupedTab` - 處理未分組分頁的釘選，但邏輯有問題（只檢查 ungroup item）
- `toggleGroupPin` - 有函數，但需要檢查是否正確處理 items 陣列排序
- `toggle-group-pin` message handler - 在 background.js 中已實作

### 問題
1. 釘選按鈕只在未分組分頁顯示，群組沒有釘選按鈕
2. `togglePinForUngroupedTab` 的邏輯只檢查 `ungroup` item，沒有統一處理所有 item
3. 取消釘選的邏輯只檢查 `ungroup` item，應該檢查所有 item
4. 拖曳時沒有自動釘選的邏輯

## 實作計畫

### 階段 1：統一釘選函數邏輯

#### 1.1 重構 `togglePinForUngroupedTab` 為 `togglePinForItem`
- **目標**：統一處理群組和未分組分頁的釘選
- **輸入參數**：
  - `listId` - 清單 ID
  - `itemId` - item ID（可以是 group ID 或 ungroup item ID）
  - `shouldPin` - 是否釘選
- **實作步驟**：
  1. 找到對應的 item（使用 `findItemById`）
  2. 更新 item 的 `pinned` 狀態
  3. 如果是 `ungroup` item，同時更新 `tabs[0].pinned`
  4. 從 items 陣列中移除該 item
  5. 根據 `shouldPin` 決定插入位置：
     - `shouldPin === true`：插入到 items 陣列最前面（`items.unshift(item)`）
     - `shouldPin === false`：找到最後一個已釘選 item 的位置，插入到其後面
  6. 保存變更

#### 1.2 更新 `toggleGroupPin` 函數
- **目標**：使用新的統一邏輯
- **實作步驟**：
  1. 找到群組 item（使用 `findItemById`）
  2. 調用 `togglePinForItem` 或直接實作相同邏輯
  3. 更新 background.js 的 handler（如果需要）

#### 1.3 更新 background.js 的 `toggle-group-pin` handler
- **目標**：確保正確處理 items 陣列排序
- **實作步驟**：
  1. 找到群組 item
  2. 更新 `pinned` 狀態
  3. 從 items 陣列中移除
  4. 根據 `pinned` 狀態重新插入到正確位置
  5. 保存變更

### 階段 2：更新 UI 顯示釘選按鈕

#### 2.1 在群組 header 添加釘選按鈕
- **位置**：`renderGroup` 函數中的 `group-header`
- **實作步驟**：
  1. 在群組 header 中添加釘選按鈕（類似未分組分頁的實作）
  2. 綁定點擊事件，調用 `toggleGroupPin`
  3. 根據群組的 `pinned` 狀態顯示不同的 icon 和樣式

#### 2.2 確保未分組分頁的釘選按鈕正確顯示
- **檢查**：確認 `renderTabInGroup` 中未分組分頁的釘選按鈕邏輯正確
- **更新**：如果需要，更新為使用新的統一函數

### 階段 3：實作拖曳時自動釘選/取消釘選

#### 3.1 在 `endPointerDrag` 中添加自動釘選/取消釘選邏輯
- **目標**：
  - 當拖曳到被釘選 item 前面或之間時，自動加上釘選
  - 當拖曳到未釘選 item 之間或後面時，自動移除釘選狀態
- **實作步驟**：
  1. 在 `endPointerDrag` 中，執行排序後，檢查目標位置
  2. **自動釘選邏輯**（如果目標是已釘選的 item）：
     - 檢查 `insertType`：
       - `'before'`：被拖曳的 item 應該被釘選（因為插入到釘選 item 前面）
       - `'after'`：需要檢查目標 item 後面是否還有釘選 item
         - 如果後面還有釘選 item，被拖曳的 item 應該被釘選
         - 如果後面沒有釘選 item，被拖曳的 item 不應該被釘選
  3. **自動取消釘選邏輯**（如果目標是未釘選的 item）：
     - 檢查 `insertType`：
       - `'before'`：需要檢查目標 item 前面是否還有未釘選 item
         - 如果前面還有未釘選 item，被拖曳的 item 應該取消釘選
         - 如果前面沒有未釘選 item（即目標是第一個未釘選 item），被拖曳的 item 應該取消釘選
       - `'after'`：被拖曳的 item 應該取消釘選（因為插入到未釘選 item 後面）
  4. **邊界情況處理**：
     - 如果拖曳到已釘選區域和未釘選區域的邊界：
       - 拖曳到最後一個已釘選 item 後面（第一個未釘選 item 前面）：根據 `insertType` 決定
         - `'before'`：取消釘選（插入到第一個未釘選 item 前面）
         - `'after'`：保持釘選（插入到最後一個已釘選 item 後面）
  5. 如果被拖曳的 item 需要改變釘選狀態：
     - 調用 `togglePinForItem` 或直接更新 `pinned` 狀態並重新排序
  6. 保存變更

#### 3.2 處理特殊情況
- **情況 1**：拖曳到第一個已釘選 item 前面
  - 被拖曳的 item 應該被釘選，並插入到最前面
- **情況 2**：拖曳到最後一個已釘選 item 後面（第一個未釘選 item 前面）
  - `'before'`：取消釘選（插入到未釘選區域）
  - `'after'`：保持釘選（仍在釘選區域）
- **情況 3**：拖曳到兩個已釘選 item 之間
  - 被拖曳的 item 應該被釘選
- **情況 4**：拖曳到兩個未釘選 item 之間
  - 被拖曳的 item 應該取消釘選
- **情況 5**：拖曳到未釘選 item 後面
  - 被拖曳的 item 應該取消釘選

### 階段 4：更新排序函數以保持釘選順序

#### 4.1 更新 `reorderItemInItems` 函數
- **目標**：確保排序時保持釘選 item 在最前面
- **實作步驟**：
  1. 在排序後，檢查是否有未釘選的 item 被插入到釘選 item 前面
  2. 如果有，自動調整順序，確保所有釘選 item 都在最前面
  3. 或者，在排序前就檢查目標位置，如果目標是釘選 item，自動釘選被拖曳的 item

#### 4.2 更新其他排序函數
- **檢查**：`reorderUngroupedTabInItems`、`moveTabToGroup`、`moveTabBetweenGroups`、`moveTabFromGroupToUngrouped`、`reorderTabInGroup`
- **更新**：確保這些函數在排序時也考慮釘選狀態

## 實作細節

### 統一釘選函數實作

```javascript
/**
 * 統一處理 item（群組或未分組分頁）的釘選/取消釘選
 * @param {string} listId - 清單 ID
 * @param {string} itemId - item ID（可以是 group ID 或 ungroup item ID）
 * @param {boolean} shouldPin - 是否釘選
 */
async function togglePinForItem(listId, itemId, shouldPin) {
  const list = allLists.find(l => l.id === listId);
  if (!list) throw new Error('找不到清單');
  
  // 確保 list.items 存在
  if (!list.items || !Array.isArray(list.items)) {
    list.items = [];
  }
  
  const items = list.items;
  
  // 找到對應的 item
  const itemResult = findItemById(list, itemId);
  if (!itemResult) throw new Error('找不到 item');
  
  const { itemIndex, item } = itemResult;
  
  // 更新釘選狀態
  item.pinned = shouldPin;
  
  // 如果是 ungroup item，同時更新 tab 的 pinned 狀態
  if (item.type === 'ungroup' && item.tabs.length > 0) {
    item.tabs[0].pinned = shouldPin;
  }
  
  // 從 items 中移除
  items.splice(itemIndex, 1);
  
  // 重新插入到正確位置
  if (shouldPin) {
    // 釘選：移動到最前面
    items.unshift(item);
  } else {
    // 取消釘選：移動到最後一個已釘選 item 之後
    let insertIndex = 0;
    while (insertIndex < items.length) {
      const currentItem = items[insertIndex];
      if (currentItem.pinned) {
        insertIndex++;
      } else {
        break;
      }
    }
    items.splice(insertIndex, 0, item);
  }
  
  // 保存變更
  await persistItemsOrder(listId, list.items);
  await fetchAllLists();
}
```

### 拖曳時自動釘選/取消釘選邏輯

在 `endPointerDrag` 中，執行排序後添加：

```javascript
// 檢查是否需要自動釘選/取消釘選
if (targetItemId) {
  // 重新查找目標 item（因為排序後位置可能改變）
  const targetItemResult = findItemById(list, targetItemId);
  if (targetItemResult) {
    const targetItem = targetItemResult.item;
    const draggedItemResult = findItemById(list, draggedItemId);
    if (draggedItemResult) {
      const draggedItem = draggedItemResult.item;
      const targetPinned = targetItem.pinned;
      const draggedPinned = draggedItem.pinned;
      
      // 只有在釘選狀態不一致時才需要處理
      if (targetPinned !== draggedPinned) {
        let shouldChangePin = false;
        let newPinState = null;
        
        if (targetPinned) {
          // 目標是已釘選的 item：可能需要自動釘選
          if (!draggedPinned) {
            // 被拖曳的 item 未釘選
            if (insertType === 'before') {
              // 插入到釘選 item 前面，應該釘選
              shouldChangePin = true;
              newPinState = true;
            } else if (insertType === 'after') {
              // 插入到釘選 item 後面，檢查後面是否還有釘選 item
              const targetIndex = targetItemResult.itemIndex;
              // 檢查後面是否還有釘選 item
              for (let i = targetIndex + 1; i < list.items.length; i++) {
                if (list.items[i].pinned) {
                  shouldChangePin = true;
                  newPinState = true;
                  break;
                }
              }
              // 如果後面沒有釘選 item，不應該釘選（保持在未釘選區域）
            }
          }
        } else {
          // 目標是未釘選的 item：可能需要自動取消釘選
          if (draggedPinned) {
            // 被拖曳的 item 已釘選
            if (insertType === 'after') {
              // 插入到未釘選 item 後面，應該取消釘選
              shouldChangePin = true;
              newPinState = false;
            } else if (insertType === 'before') {
              // 插入到未釘選 item 前面，檢查前面是否還有未釘選 item
              const targetIndex = targetItemResult.itemIndex;
              // 檢查前面是否還有未釘選 item
              let hasUnpinnedBefore = false;
              for (let i = 0; i < targetIndex; i++) {
                if (!list.items[i].pinned) {
                  hasUnpinnedBefore = true;
                  break;
                }
              }
              // 如果前面有未釘選 item，應該取消釘選
              // 如果前面沒有未釘選 item（即目標是第一個未釘選 item），也應該取消釘選
              shouldChangePin = true;
              newPinState = false;
            }
          }
        }
        
        if (shouldChangePin && newPinState !== null) {
          // 自動改變釘選狀態
          await togglePinForItem(listId, draggedItemId, newPinState);
        }
      }
    }
  }
}
```

## 注意事項

1. **向後兼容**：確保舊的 `togglePinForUngroupedTab` 函數仍然可以工作（可以內部調用新的統一函數）
2. **性能**：自動釘選邏輯應該在排序完成後執行，避免重複排序
3. **用戶體驗**：自動釘選應該有視覺反饋，讓用戶知道 item 被自動釘選了
4. **邊界情況**：
   - 如果所有 item 都已釘選，取消釘選應該插入到最後
   - 如果沒有已釘選的 item，釘選應該插入到最前面
   - 拖曳到已釘選 item 之間時，應該自動釘選

## 測試計劃

1. **釘選功能測試**：
   - 釘選未分組分頁，確認移動到最前面
   - 取消釘選未分組分頁，確認移動到最後一個釘選 item 後面
   - 釘選群組，確認移動到最前面
   - 取消釘選群組，確認移動到最後一個釘選 item 後面

2. **拖曳自動釘選/取消釘選測試**：
   - **自動釘選測試**：
     - 拖曳未釘選 item 到已釘選 item 前面，確認自動釘選
     - 拖曳未釘選 item 到已釘選 item 之間，確認自動釘選
     - 拖曳未釘選 item 到最後一個已釘選 item 後面（後面還有釘選 item），確認自動釘選
     - 拖曳未釘選 item 到最後一個已釘選 item 後面（後面沒有釘選 item），確認不自動釘選
   - **自動取消釘選測試**：
     - 拖曳已釘選 item 到未釘選 item 後面，確認自動取消釘選
     - 拖曳已釘選 item 到未釘選 item 之間，確認自動取消釘選
     - 拖曳已釘選 item 到第一個未釘選 item 前面，確認自動取消釘選
     - 拖曳已釘選 item 到最後一個已釘選 item 後面（第一個未釘選 item 前面），根據 insertType 確認行為
   - **邊界情況測試**：
     - 拖曳到已釘選區域和未釘選區域的邊界，確認行為正確
     - 拖曳已釘選 item 到已釘選區域，確認不會取消釘選
     - 拖曳未釘選 item 到未釘選區域，確認不會自動釘選

3. **UI 測試**：
   - 確認群組 header 顯示釘選按鈕
   - 確認未分組分頁顯示釘選按鈕
   - 確認釘選按鈕的 icon 和樣式正確

