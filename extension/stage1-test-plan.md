# 階段1測試計劃

## 測試目標
確保所有排序輔助函數正確實作，能夠正確查找和插入 items/tabs。

## 測試環境準備

### 測試資料結構範例
```javascript
const testList = {
  id: 'test-list-1',
  items: [
    {
      type: 'ungroup',
      id: 'ungroup-1',
      pinned: false,
      tabs: [{ url: 'https://example.com/tab1', title: 'Tab 1' }]
    },
    {
      type: 'group',
      id: 'group-1',
      name: '群組1',
      color: 'blue',
      pinned: false,
      tabs: [
        { url: 'https://example.com/group1-tab1', title: 'Group1 Tab1' },
        { url: 'https://example.com/group1-tab2', title: 'Group1 Tab2' }
      ]
    },
    {
      type: 'ungroup',
      id: 'ungroup-2',
      pinned: false,
      tabs: [{ url: 'https://example.com/tab2', title: 'Tab 2' }]
    },
    {
      type: 'group',
      id: 'group-2',
      name: '群組2',
      color: 'red',
      pinned: false,
      tabs: [
        { url: 'https://example.com/group2-tab1', title: 'Group2 Tab1' }
      ]
    }
  ]
};
```

---

## 1. `findItemByGroupId(list, groupId)` 測試

### 測試案例 1.1：找到存在的群組
**輸入：**
- `list`: testList
- `groupId`: 'group-1'

**預期結果：**
```javascript
{
  itemIndex: 1,
  item: {
    type: 'group',
    id: 'group-1',
    name: '群組1',
    color: 'blue',
    pinned: false,
    tabs: [...]
  }
}
```

### 測試案例 1.2：找不到群組（不存在）
**輸入：**
- `list`: testList
- `groupId`: 'non-existent-group'

**預期結果：** `null`

### 測試案例 1.3：list 為 null/undefined
**輸入：**
- `list`: null
- `groupId`: 'group-1'

**預期結果：** `null`

### 測試案例 1.4：list.items 不存在
**輸入：**
- `list`: { id: 'test' }
- `groupId`: 'group-1'

**預期結果：** `null`

### 測試案例 1.5：list.items 不是陣列
**輸入：**
- `list`: { items: 'not-an-array' }
- `groupId`: 'group-1'

**預期結果：** `null`

### 測試案例 1.6：找到第二個群組
**輸入：**
- `list`: testList
- `groupId`: 'group-2'

**預期結果：**
```javascript
{
  itemIndex: 3,
  item: {
    type: 'group',
    id: 'group-2',
    ...
  }
}
```

---

## 2. `findItemByTabUrl(list, tabUrl)` 測試

### 測試案例 2.1：找到存在的 ungroup item
**輸入：**
- `list`: testList
- `tabUrl`: 'https://example.com/tab1'

**預期結果：**
```javascript
{
  itemIndex: 0,
  item: {
    type: 'ungroup',
    id: 'ungroup-1',
    tabs: [{ url: 'https://example.com/tab1', ... }]
  }
}
```

### 測試案例 2.2：找到第二個 ungroup item
**輸入：**
- `list`: testList
- `tabUrl`: 'https://example.com/tab2'

**預期結果：**
```javascript
{
  itemIndex: 2,
  item: {
    type: 'ungroup',
    id: 'ungroup-2',
    tabs: [{ url: 'https://example.com/tab2', ... }]
  }
}
```

### 測試案例 2.3：找不到 tab（不存在）
**輸入：**
- `list`: testList
- `tabUrl`: 'https://example.com/non-existent'

**預期結果：** `null`

### 測試案例 2.4：list 為 null/undefined
**輸入：**
- `list`: null
- `tabUrl`: 'https://example.com/tab1'

**預期結果：** `null`

### 測試案例 2.5：list.items 不存在
**輸入：**
- `list`: { id: 'test' }
- `tabUrl`: 'https://example.com/tab1'

**預期結果：** `null`

### 測試案例 2.6：ungroup item 的 tabs 為空
**輸入：**
- `list`: { items: [{ type: 'ungroup', id: 'empty', tabs: [] }] }
- `tabUrl`: 'https://example.com/tab1'

**預期結果：** `null`

### 測試案例 2.7：不應該匹配 group item 中的 tab
**輸入：**
- `list`: testList
- `tabUrl`: 'https://example.com/group1-tab1'

**預期結果：** `null`（因為這個 tab 在 group item 中，不在 ungroup item 中）

---

## 3. `findTabInGroup(groupItem, tabUrl)` 測試

### 測試案例 3.1：找到存在的 tab
**輸入：**
- `groupItem`: testList.items[1] (group-1)
- `tabUrl`: 'https://example.com/group1-tab1'

**預期結果：**
```javascript
{
  tabIndex: 0,
  tab: { url: 'https://example.com/group1-tab1', title: 'Group1 Tab1' }
}
```

### 測試案例 3.2：找到第二個 tab
**輸入：**
- `groupItem`: testList.items[1] (group-1)
- `tabUrl`: 'https://example.com/group1-tab2'

**預期結果：**
```javascript
{
  tabIndex: 1,
  tab: { url: 'https://example.com/group1-tab2', title: 'Group1 Tab2' }
}
```

### 測試案例 3.3：找不到 tab（不存在）
**輸入：**
- `groupItem`: testList.items[1] (group-1)
- `tabUrl`: 'https://example.com/non-existent'

**預期結果：** `null`

### 測試案例 3.4：groupItem 為 null/undefined
**輸入：**
- `groupItem`: null
- `tabUrl`: 'https://example.com/group1-tab1'

**預期結果：** `null`

### 測試案例 3.5：groupItem.tabs 不存在
**輸入：**
- `groupItem`: { type: 'group', id: 'group-1', tabs: undefined }
- `tabUrl`: 'https://example.com/group1-tab1'

**預期結果：** `null`

### 測試案例 3.6：groupItem.tabs 不是陣列
**輸入：**
- `groupItem`: { type: 'group', id: 'group-1', tabs: 'not-an-array' }
- `tabUrl`: 'https://example.com/group1-tab1'

**預期結果：** `null`

### 測試案例 3.7：groupItem.tabs 為空陣列
**輸入：**
- `groupItem`: { type: 'group', id: 'group-1', tabs: [] }
- `tabUrl`: 'https://example.com/group1-tab1'

**預期結果：** `null`

---

## 4. `insertItemAtPosition(items, targetItemIndex, newItem, insertPosition)` 測試

### 測試案例 4.1：'before' 插入到開頭
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }, { id: 3 }]
- `targetItemIndex`: 0
- `newItem`: { id: 0 }
- `insertPosition`: 'before'

**預期結果：**
```javascript
[{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }]
```

### 測試案例 4.2：'before' 插入到中間
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }, { id: 3 }]
- `targetItemIndex`: 1
- `newItem`: { id: 1.5 }
- `insertPosition`: 'before'

**預期結果：**
```javascript
[{ id: 1 }, { id: 1.5 }, { id: 2 }, { id: 3 }]
```

### 測試案例 4.3：'after' 插入到中間
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }, { id: 3 }]
- `targetItemIndex`: 1
- `newItem`: { id: 2.5 }
- `insertPosition`: 'after'

**預期結果：**
```javascript
[{ id: 1 }, { id: 2 }, { id: 2.5 }, { id: 3 }]
```

### 測試案例 4.4：'after' 插入到最後
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }, { id: 3 }]
- `targetItemIndex`: 2
- `newItem`: { id: 4 }
- `insertPosition`: 'after'

**預期結果：**
```javascript
[{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
```

### 測試案例 4.5：targetItemIndex === -1（插入到最後）
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }, { id: 3 }]
- `targetItemIndex`: -1
- `newItem`: { id: 4 }
- `insertPosition`: 'after'（應該被忽略）

**預期結果：**
```javascript
[{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
```

### 測試案例 4.6：空陣列插入
**輸入：**
- `items`: []
- `targetItemIndex`: -1
- `newItem`: { id: 1 }
- `insertPosition`: 'before'

**預期結果：**
```javascript
[{ id: 1 }]
```

### 測試案例 4.7：無效的 insertPosition
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }]
- `targetItemIndex`: 0
- `newItem`: { id: 0 }
- `insertPosition`: 'invalid'

**預期結果：** 陣列不變，console.error 輸出錯誤訊息

### 測試案例 4.8：targetItemIndex 超出範圍（負數）
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }]
- `targetItemIndex`: -2
- `newItem`: { id: 0 }
- `insertPosition`: 'before'

**預期結果：** 陣列不變，console.error 輸出錯誤訊息

### 測試案例 4.9：targetItemIndex 超出範圍（太大）
**輸入：**
- `items`: [{ id: 1 }, { id: 2 }]
- `targetItemIndex`: 10
- `newItem`: { id: 3 }
- `insertPosition`: 'after'

**預期結果：** 陣列不變，console.error 輸出錯誤訊息

### 測試案例 4.10：items 不是陣列
**輸入：**
- `items`: 'not-an-array'
- `targetItemIndex`: 0
- `newItem`: { id: 1 }
- `insertPosition`: 'before'

**預期結果：** 不執行操作，console.error 輸出錯誤訊息

---

## 5. `insertTabAtPosition(tabs, targetTabIndex, newTab, insertPosition)` 測試

### 測試案例 5.1：'before' 插入到開頭
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }, { url: 'url3' }]
- `targetTabIndex`: 0
- `newTab`: { url: 'url0' }
- `insertPosition`: 'before'

**預期結果：**
```javascript
[{ url: 'url0' }, { url: 'url1' }, { url: 'url2' }, { url: 'url3' }]
```

### 測試案例 5.2：'before' 插入到中間
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }, { url: 'url3' }]
- `targetTabIndex`: 1
- `newTab`: { url: 'url1.5' }
- `insertPosition`: 'before'

**預期結果：**
```javascript
[{ url: 'url1' }, { url: 'url1.5' }, { url: 'url2' }, { url: 'url3' }]
```

### 測試案例 5.3：'after' 插入到中間
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }, { url: 'url3' }]
- `targetTabIndex`: 1
- `newTab`: { url: 'url2.5' }
- `insertPosition`: 'after'

**預期結果：**
```javascript
[{ url: 'url1' }, { url: 'url2' }, { url: 'url2.5' }, { url: 'url3' }]
```

### 測試案例 5.4：'after' 插入到最後
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }, { url: 'url3' }]
- `targetTabIndex`: 2
- `newTab`: { url: 'url4' }
- `insertPosition`: 'after'

**預期結果：**
```javascript
[{ url: 'url1' }, { url: 'url2' }, { url: 'url3' }, { url: 'url4' }]
```

### 測試案例 5.5：targetTabIndex === -1（插入到最後）
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }]
- `targetTabIndex`: -1
- `newTab`: { url: 'url3' }
- `insertPosition`: 'after'（應該被忽略）

**預期結果：**
```javascript
[{ url: 'url1' }, { url: 'url2' }, { url: 'url3' }]
```

### 測試案例 5.6：空陣列插入
**輸入：**
- `tabs`: []
- `targetTabIndex`: -1
- `newTab`: { url: 'url1' }
- `insertPosition`: 'before'

**預期結果：**
```javascript
[{ url: 'url1' }]
```

### 測試案例 5.7：無效的 insertPosition
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }]
- `targetTabIndex`: 0
- `newTab`: { url: 'url0' }
- `insertPosition`: 'invalid'

**預期結果：** 陣列不變，console.error 輸出錯誤訊息

### 測試案例 5.8：targetTabIndex 超出範圍（負數）
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }]
- `targetTabIndex`: -2
- `newTab`: { url: 'url0' }
- `insertPosition`: 'before'

**預期結果：** 陣列不變，console.error 輸出錯誤訊息

### 測試案例 5.9：targetTabIndex 超出範圍（太大）
**輸入：**
- `tabs`: [{ url: 'url1' }, { url: 'url2' }]
- `targetTabIndex`: 10
- `newTab`: { url: 'url3' }
- `insertPosition`: 'after'

**預期結果：** 陣列不變，console.error 輸出錯誤訊息

### 測試案例 5.10：tabs 不是陣列
**輸入：**
- `tabs`: 'not-an-array'
- `targetTabIndex`: 0
- `newTab`: { url: 'url1' }
- `insertPosition`: 'before'

**預期結果：** 不執行操作，console.error 輸出錯誤訊息

---

## 整合測試

### 整合測試 1：完整的查找和插入流程
1. 使用 `findItemByGroupId` 找到群組
2. 使用 `findTabInGroup` 找到群組中的 tab
3. 使用 `insertTabAtPosition` 在同一個群組中插入新的 tab
4. 驗證 tab 已正確插入

### 整合測試 2：跨 item 操作
1. 使用 `findItemByTabUrl` 找到 ungroup item
2. 使用 `findItemByGroupId` 找到目標群組
3. 將 tab 從 ungroup item 移動到群組（需要配合後續階段的函數）

---

## 測試執行方式

### 方式 1：在瀏覽器 Console 中測試
1. 打開擴充功能的 popup 或 options 頁面
2. 打開開發者工具的 Console
3. 複製測試資料和測試案例到 Console
4. 逐一執行測試案例並檢查結果

### 方式 2：建立測試腳本
在 `extension/` 目錄下建立 `test-stage1.js`，包含所有測試案例，然後在 Console 中載入執行。

### 方式 3：在實際使用中測試
1. 建立測試清單，包含多個群組和未分組分頁
2. 在實際拖曳操作中觀察這些函數的行為
3. 檢查 Console 是否有錯誤訊息

---

## 預期結果檢查清單

- [ ] 所有查找函數在找到目標時返回正確的索引和對象
- [ ] 所有查找函數在找不到目標時返回 `null`
- [ ] 所有查找函數在輸入無效時返回 `null` 或適當處理
- [ ] 所有插入函數正確插入元素到指定位置
- [ ] 所有插入函數在輸入無效時不執行操作並輸出錯誤訊息
- [ ] 沒有記憶體洩漏（陣列引用正確）
- [ ] 沒有副作用（不修改不應該修改的資料）

---

## 注意事項

1. **測試時要確保 `list.items` 存在**：在實際使用中，如果 `list.items` 不存在，應該先初始化
2. **URL 比對**：確保 URL 比對是精確的（可能需要 normalize）
3. **陣列修改**：插入函數會直接修改陣列，測試時要注意不要影響原始資料
4. **錯誤處理**：檢查所有錯誤情況都有適當的處理和錯誤訊息

