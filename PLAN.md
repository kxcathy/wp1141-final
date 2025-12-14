以下是拖曳排序的實作計畫：

## 拖曳排序實作計畫

### 一、架構設計

#### 1.1 核心模組劃分

```
DragSortManager (主控制器)
├── DragState (狀態管理)
├── DragPreview (視覺預覽)
├── PlaceholderManager (插入位置指示器)
├── ElementTracker (元素追蹤與碰撞檢測)
└── AnimationController (動畫控制)
```

#### 1.2 狀態管理結構

```javascript
dragState = {
  // 基本資訊
  isActive: boolean,
  type: 'tab' | 'group',
  sourceElement: HTMLElement,
  sourceListId: string,
  sourceLocation: LocationObject, // { locationType, groupId, tabIndex, ... }
  
  // 拖曳過程
  startPosition: { x, y },
  currentPosition: { x, y },
  offset: { x, y }, // 滑鼠相對於元素的偏移
  
  // 視覺元素
  previewElement: HTMLElement,
  placeholderElement: HTMLElement,
  
  // 目標追蹤
  currentTarget: HTMLElement | null,
  currentInsertIndex: number | null,
  currentInsertType: 'before' | 'after' | null
}
```

### 二、實作階段

#### 階段 1：基礎拖曳系統（不使用 HTML5 DnD）

1. 事件綁定
   - 移除所有 `draggable` 屬性與 HTML5 DnD 事件監聽器
   - 在可拖曳元素上綁定 `pointerdown`（支援觸控）
   - 使用 `pointermove` 與 `pointerup` 處理拖曳

2. 拖曳啟動邏輯
   - 在 `pointerdown` 判斷是否為拖曳（移動閾值，例如 5px）
   - 建立 `dragState` 並記錄起始位置
   - 建立 drag preview（複製元素，固定定位，跟隨滑鼠）
   - 在原位置建立 placeholder（保持版面穩定）

3. 拖曳過程處理
   - `pointermove` 更新 preview 位置
   - 執行碰撞檢測，找出目標元素與插入位置
   - 更新 placeholder 位置
   - 觸發自動捲動（接近視窗邊緣時）

4. 拖曳結束處理
   - `pointerup` 或 `pointercancel` 時執行 drop
   - 清理視覺元素（preview、placeholder）
   - 呼叫對應的 drop handler 更新資料

#### 階段 2：碰撞檢測與插入位置判斷

1. 元素追蹤系統
   - 建立可拖曳目標的索引（群組、未分組分頁、群組內分頁）
   - 使用 `buildVisualOrder()` 取得視覺順序
   - 為每個元素建立碰撞區域（bounding box）

2. 插入位置判斷
   - 使用 midpoint 判斷：比較滑鼠 Y 座標與元素中心點
   - 支援三種插入類型：
     - `before`: 插入到目標元素之前
     - `after`: 插入到目標元素之後
     - `inside`: 插入到群組內部（僅限分頁拖入群組）

3. 碰撞檢測演算法
   ```javascript
   function findInsertPosition(mouseY, elements) {
     for (const element of elements) {
       const rect = element.getBoundingClientRect();
       const midpoint = rect.top + rect.height / 2;
       
       if (mouseY < midpoint) {
         return { element, position: 'before' };
       }
     }
     return { element: lastElement, position: 'after' };
   }
   ```

#### 階段 3：視覺回饋系統

1. Drag Preview
   - 複製原始元素（包含樣式）
   - 使用 `position: fixed` 跟隨滑鼠
   - 添加半透明效果（`opacity: 0.8`）
   - 添加陰影與縮放效果
   - 原始元素設為 `opacity: 0.3`（保持佔位）

2. Placeholder
   - 建立與原始元素相同尺寸的占位元素
   - 使用虛線邊框或背景色標示插入位置
   - 平滑移動到目標位置（使用 CSS transition 或 requestAnimationFrame）
   - 其他元素平滑位移（使用 transform）

3. 動畫策略
   - 使用 CSS `transform: translateY()` 而非改變 `top/left`（效能較好）
   - 使用 `requestAnimationFrame` 控制動畫
   - 拖曳過程中：即時更新（無動畫）
   - 插入位置改變時：平滑過渡（transition 約 150ms）

#### 階段 4：支援所有拖曳情境

1. 情境分類與處理

| 情境 | 來源 | 目標 | 處理邏輯 |
|------|------|------|----------|
| 群組 ↔ 群組 | Group | Group | 調整群組順序（更新 `_insertAfterUngroupedIndex`） |
| 群組 ↔ 未分組分頁 | Group | Ungrouped Tab | 調整群組的 `_insertAfterUngroupedIndex` |
| 群組內分頁 ↔ 同群組分頁 | Tab in Group | Tab in Same Group | 調整群組內 `tabs[]` 順序 |
| 群組內分頁 ↔ 跨群組分頁 | Tab in Group | Tab in Other Group | 從來源群組移除，加入目標群組 |
| 群組內分頁 ↔ 未分組分頁 | Tab in Group | Ungrouped Tab | 從群組移除，加入 `ungroupedTabs[]` |
| 未分組分頁 ↔ 未分組分頁 | Ungrouped Tab | Ungrouped Tab | 調整 `ungroupedTabs[]` 順序 |
| 未分組分頁 ↔ 群組內分頁 | Ungrouped Tab | Tab in Group | 從 `ungroupedTabs[]` 移除，加入群組 |

2. 統一處理函數
   - 使用現有的 `reorderUnitByVisualIndex()` 作為核心邏輯
   - 在 drop 時計算目標 `visualIndex`
   - 根據 `dragState.type` 與目標類型決定處理方式

#### 階段 5：效能優化

1. 大量元素優化
   - 使用 `IntersectionObserver` 或虛擬滾動（如需要）
   - 碰撞檢測使用空間分割（如四叉樹，但可能過度設計）
   - 限制碰撞檢測頻率（throttle，例如每 16ms 一次）

2. 動畫效能
   - 使用 `will-change: transform` 提示瀏覽器
   - 避免觸發 layout（避免讀寫 `offsetTop` 等）
   - 使用 `transform` 與 `opacity` 進行動畫（GPU 加速）

3. 記憶體管理
   - 拖曳結束後清理所有臨時元素
   - 移除事件監聽器
   - 重置狀態

### 三、技術實作細節

#### 3.1 事件處理流程

```
pointerdown
  ↓
判斷是否為拖曳（移動閾值）
  ↓
建立 dragState
  ↓
建立 preview 與 placeholder
  ↓
pointermove (持續)
  ↓
更新 preview 位置
  ↓
碰撞檢測
  ↓
更新 placeholder 位置
  ↓
觸發其他元素位移動畫
  ↓
pointerup
  ↓
執行 drop 邏輯
  ↓
清理視覺元素
  ↓
更新資料並重新渲染
```

#### 3.2 關鍵函數設計

1. `initDragSort()` - 初始化拖曳系統
   - 綁定所有可拖曳元素的事件
   - 建立全域事件監聽器

2. `startDrag(event, element, type, location)` - 開始拖曳
   - 建立 dragState
   - 建立視覺元素
   - 綁定全域事件

3. `updateDrag(event)` - 更新拖曳狀態
   - 更新 preview 位置
   - 執行碰撞檢測
   - 更新 placeholder

4. `endDrag(event)` - 結束拖曳
   - 計算最終插入位置
   - 執行 drop 邏輯
   - 清理資源

5. `findInsertPosition(x, y)` - 找出插入位置
   - 遍歷所有可插入目標
   - 使用 midpoint 判斷
   - 返回目標元素與插入類型

#### 3.3 CSS 樣式需求

```css
/* Drag Preview */
.drag-preview {
  position: fixed;
  pointer-events: none;
  opacity: 0.8;
  transform: scale(1.05);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
  z-index: 10000;
}

/* Placeholder */
.drag-placeholder {
  height: [原始元素高度];
  background: #e0e7ff;
  border: 2px dashed #6366f1;
  border-radius: 4px;
  transition: transform 0.15s ease-out;
}

/* 被拖曳的原始元素 */
.dragging-source {
  opacity: 0.3;
  pointer-events: none;
}

/* 位移中的元素 */
.drag-shifting {
  transition: transform 0.15s ease-out;
  will-change: transform;
}
```

### 四、實作順序建議

1. 第一週：基礎拖曳系統
   - 移除 HTML5 DnD
   - 實作 pointer events 基礎拖曳
   - 實作 preview 跟隨滑鼠

2. 第二週：碰撞檢測與 placeholder
   - 實作碰撞檢測演算法
   - 實作 placeholder 顯示
   - 實作元素位移動畫

3. 第三週：支援所有情境
   - 實作所有拖曳情境的處理邏輯
   - 整合現有的 `reorderUnitByVisualIndex()`
   - 測試跨清單拖曳

4. 第四週：優化與測試
   - 效能優化
   - 邊界情況處理（自動捲動、觸控支援等）
   - 完整測試所有情境

### 五、注意事項

1. 向後相容
   - 保留現有的 drop handler 函數（`handleTabDrop`, `handleGroupDrop` 等）
   - 僅修改事件綁定方式，不改變資料處理邏輯

2. 觸控支援
   - 使用 `pointer` events 而非 `mouse` events
   - 處理 `pointercancel` 事件（例如來電中斷）

3. 可訪問性
   - 保留鍵盤操作（如需要）
   - 確保拖曳不影響其他互動（點擊、選擇文字等）

4. 測試重點
   - 大量分頁時的效能
   - 快速拖曳時的穩定性
   - 跨清單拖曳的正確性
   - 群組收合狀態下的拖曳

此計畫提供清晰的實作路徑。需要我開始實作，或先針對某個部分深入設計？