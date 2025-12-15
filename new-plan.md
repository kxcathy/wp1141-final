# 拖曳排序與架構重構實作計畫（Visual-First Refactor）

## 概述

本計畫旨在解決現有架構中「索引計算複雜」、「群組與未分組分頁分離導致的排序錯亂」以及「拖曳手感生硬」的問題。我們將採用 AutoAnimate 處理視覺動畫，並將資料結構扁平化為多型列表（Polymorphic List）。

---

## 核心策略變更

### 1. 資料結構
**放棄** `groups` 與 `ungroupedTabs` 分離的雙軌制，**改為**單一 `items` 陣列，內容混裝 `TabItem` 與 `GroupItem`。

### 2. 拖曳邏輯
**放棄**數學計算插入點，**改為**直接操作 DOM（DOM Manipulation），並搭配 AutoAnimate 自動補間動畫。

### 3. 資料保存
**採用** DOM 快照（DOM Snapshot）／所見即所得（WYSIWYG）策略，拖曳結束時根據目前 DOM 順序反推資料結構並存檔。

---

## 一、資料結構重構（Backend）

### 1.1 新的資料模型（background.js）

#### 舊結構（Deprecate）
```javascript
{
  id: "list-1",
  groups: [ ... ],
  ungroupedTabs: [ ... ]
}
```

#### 新結構（Target）
```javascript
{
  id: "list-1",
  items: [
    {
      type: "tab",
      id: "tab-1",
      url: "...",
      title: "Google",
      pinned: true
    },
    {
      type: "group",
      id: "group-1",
      name: "工作",
      color: "blue",
      pinned: false,
      tabs: [
        { type: "tab", id: "tab-2", url: "..." },
        { type: "tab", id: "tab-3", url: "..." }
      ]
    },
    {
      type: "tab",
      id: "tab-4",
      url: "..."
    }
  ]
}
```

### 1.2 資料遷移（Migration）

在 `loadState` 後檢查是否為舊結構，若是則執行轉換。

#### 轉換邏輯說明
1. 依據 `_insertAfterUngroupedIndex` 將 `groups` 插入 `ungroupedTabs` 的對應位置
2. 合併為新的 `items` 陣列

---

## 二、前端渲染重寫（lists-ui.js）

### 2.1 引入 AutoAnimate

安裝或引入 `@formkit/auto-animate`。

#### 初始化位置
- `listEl`（外層清單容器）
- 每個 `group` 的 `tabs-container`

```javascript
autoAnimate(listEl)
autoAnimate(groupTabsContainer)
```

### 2.2 重寫渲染迴圈（Render Loop）

#### 廢棄項目
- `renderGroupsForList`
- `buildVisualOrder`
- 所有 index 計算邏輯

#### 新渲染流程
```javascript
for (const item of list.items) {
  if (item.type === 'tab') {
    renderTab(item)
  }
  if (item.type === 'group') {
    renderGroup(item)
  }
}
```

#### 關鍵規則
- 每個 DOM 元素必須包含 `data-id` 與 `data-type`
- 作為 DOM 反序列化的唯一依據

---

## 三、拖曳互動實作（Visual-First DnD）

### 3.1 事件處理（Event Handlers）

#### dragstart
- 記錄 `draggedElement`
- 設定 `e.dataTransfer.effectAllowed = 'move'`
- 加上 `.dragging` 樣式

#### dragover
- 呼叫 `e.preventDefault()`

#### DOM 操作邏輯
```javascript
container.insertBefore(draggedElement, targetElement)
// 或使用 targetElement.nextSibling
```

> **注意**：AutoAnimate 會自動補間動畫，無需手寫 transition。

#### drop
- 不做位置計算
- 呼叫 `persistDOMState()`
- 移除 `.dragging` 樣式

### 3.2 狀態持久化（Persistence）

#### `persistDOMState` 流程說明

1. 遍歷 `listEl` 的子元素
2. 依 `data-type` 與 `data-id` 重建 `items`
3. 若為 `group`，遍歷其子容器重建 `group.tabs`
4. 傳送更新訊息給 `background.js`

```javascript
chrome.runtime.sendMessage({
  type: 'update-list-items',
  listId: listId,
  items: items
})
```

---

## 四、後端邏輯修正（background.js）

### 4.1 delete-tab
- 遞迴搜尋 `items` tree
- 找到後直接 `splice` 移除

### 4.2 move-tab-to-group
1. 從 `items` 頂層移除 `tab`
2. 找到目標 `group`
3. 將 `tab` push 進 `group.tabs`

### 4.3 create-group
- `items.unshift(newGroup)` 或 `items.push(newGroup)`

---

## 五、實作階段規劃

### Phase 1：基礎建設與遷移（Foundation）
- [ ] 修改 `background.js`
- [ ] 實作 `items` 結構與 migration
- [ ] 更新 `loadState`
- **驗證**：Console 可印出正確結構

### Phase 2：UI 渲染與動畫（Visuals）
- [ ] 引入 AutoAnimate
- [ ] 重寫 render loop
- **驗證**：操作 `items` 時 UI 自動滑動更新

### Phase 3：拖曳邏輯替換（Interaction）
- [ ] 移除舊 `dragState` 與 `placeholder`
- [ ] 改用 DOM reorder
- [ ] 串接 `serializeFromDOM`
- **驗證**：拖曳順暢，重整後順序保留

### Phase 4：邊界情況處理（Edge Cases）
- [ ] 跨群組拖曳
- [ ] 群組與未分組互拖
- [ ] 空群組可接收 drop

### Phase 5：清理與優化（Cleanup）
- [ ] 移除 `_insertAfterUngroupedIndex`
- [ ] 移除手寫 CSS transition
- [ ] 全面功能回歸測試

---

## 六、預期效益

### 排序 Bug 根治
陣列順序即為唯一真理

### 程式碼簡化
移除大量索引與邊界判斷

### 體驗升級
原生 App 等級的 60fps 拖曳動畫

---

## 七、技術細節

### 7.1 資料遷移函數

```javascript
function migrateToItemsStructure(list) {
  // 將 groups + ungroupedTabs 轉換為 items 陣列
  // 依據 _insertAfterUngroupedIndex 排序
}
```

### 7.2 DOM 序列化函數

```javascript
function serializeFromDOM(listEl) {
  // 遍歷 DOM，根據 data-type 和 data-id 重建 items
  // 返回新的 items 陣列
}
```

### 7.3 向後相容

- 保留舊結構的讀取能力（migration）
- 新資料一律使用 `items` 結構
- 舊資料在首次載入時自動遷移
