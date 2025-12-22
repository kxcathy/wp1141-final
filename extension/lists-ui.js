const listEl = document.getElementById('tabList');
const captureButton = document.getElementById('captureButton');
const toastContainer = document.getElementById('toast-container');
// statusEl 已移除，改用 toast 通知系統
// 為了向後相容，創建一個輔助函數
const getStatusEl = () => {
  // 在 page view 中返回 null，使用 toast
  // 在 popup view 中可能需要保留原有邏輯
  return isPageView ? null : document.getElementById('status');
};
let allLists = [];
let currentListId = null;
const collapsedLists = new Set(); 
const collapsedGroups = new Set(); // 收合的群組 
const viewMode = document.body?.dataset?.view || 'popup';
const isPageView = viewMode === 'page';
const openFullPageButton = document.getElementById('openFullPageButton');
// 左側欄相關變數
const sidebarEl = document.getElementById('sidebar');
const listNavigationEl = document.getElementById('list-navigation');
let focusedListId = null;
let focusedGroupId = null;
const sidebarCollapsedLists = new Set(); // 左側欄中折疊的清單
let isInitialLoad = true; // 標記是否為首次載入
const getShareApiUrl = () =>
  (typeof window !== 'undefined' && window.SHARE_API_URL) || 'http://localhost:3000/api/lists';
const sharePendingMap = new Map();
const activeDropdowns = new Set();
// 舊的 HTML5 Drag & Drop 相關變數已移除
// 現在使用 pointerDragState（見下方）
let activeAddForm = null;
let activeAddFormSection = null;
let captureMode = 'close';
let autoOpenListId = null;
let autoOpenHandled = false;
let autoOpenGroupId = null;
let autoOpenGroupListId = null;
let autoOpenGroupHandled = false;

// 暫存清單的特殊 ID（與 background.js 中的 STASH_LIST_ID 一致）
const STASH_LIST_ID = '__stash__';

// 檢查是否為暫存清單
function isStashList(list) {
  return list?.id === STASH_LIST_ID || list?.isStash === true;
}

// URL 標準化：統一格式以便比較
function normalizeUrl(url) {
  if (!url) return '';
  
  try {
    const urlObj = new URL(url);
    // 移除 trailing slash（除了根路徑）
    let pathname = urlObj.pathname;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    
    // 重建 URL（不包含 hash 和部分 query，但保留基本結構）
    // 為了更精確的匹配，我們保留完整的 URL
    return urlObj.href;
  } catch (e) {
    // 如果不是有效的 URL，返回原始字串（小寫）
    return url.toLowerCase().trim();
  }
}

/**
 * 根據 location 對象獲取分頁（前端版本）
 * @param {Object} list - 清單對象
 * @param {Object} location - location 對象 {locationType, groupId, groupIndex, tabIndex}
 * @returns {Object|null} - {group, tabIndex, tab, isUngrouped} 或 null
 */
function getTabByLocation(list, location) {
  if (!list || !location) return null;
  
  // 優先使用最新結構（items）
  if (list.items && Array.isArray(list.items)) {
    let currentVisualIndex = 0;
    
    for (const item of list.items) {
      if (item.type === 'group') {
        // 群組：檢查是否在目標群組內
        if (location.locationType === 'group' && item.id === location.groupId) {
          // 優先使用 tabUrl 匹配（更可靠）
          if (location.tabUrl) {
            const tabIndex = item.tabs.findIndex(tab => tab.url === location.tabUrl);
            if (tabIndex !== -1) {
              return {
                group: {
                  id: item.id,
                  name: item.name || '未命名群組',
                  color: item.color || 'grey',
                  tabs: item.tabs || [],
                  pinned: item.pinned || false,
                },
                tabIndex: tabIndex,
                tab: item.tabs[tabIndex],
                isUngrouped: false
              };
            }
          } else if (location.tabIndex >= 0 && location.tabIndex < item.tabs.length) {
            // 向後兼容：使用 tabIndex
            return {
              group: {
                id: item.id,
                name: item.name || '未命名群組',
                color: item.color || 'grey',
                tabs: item.tabs || [],
                pinned: item.pinned || false,
              },
              tabIndex: location.tabIndex,
              tab: item.tabs[location.tabIndex],
              isUngrouped: false
            };
          }
        }
        currentVisualIndex++; // 群組佔用一個視覺位置
      } else if (item.type === 'ungroup') {
        // 未分組分頁：使用 tabUrl 或 itemId 匹配（更可靠）
        if (location.locationType === 'ungrouped' && item.tabs.length > 0) {
          const tab = item.tabs[0];
          let shouldMatch = false;
          
          // 優先使用 itemId 匹配（最可靠）
          if (location.itemId && item.id === location.itemId) {
            shouldMatch = true;
          }
          // 其次使用 tabUrl 匹配
          else if (location.tabUrl && tab.url === location.tabUrl) {
            shouldMatch = true;
          }
          // 向後兼容：使用視覺索引匹配
          else if (location.tabIndex !== undefined && currentVisualIndex === location.tabIndex) {
            shouldMatch = true;
          }
          
          if (shouldMatch) {
            return {
              group: null,
              tabIndex: location.tabIndex !== undefined ? location.tabIndex : currentVisualIndex,
              tab: tab,
              isUngrouped: true
            };
          }
          currentVisualIndex++;
        }
      }
    }
    
    return null;
  }
  
  // 向後兼容：使用舊結構
  if (location.locationType === 'ungrouped') {
    // 從 ungroupedTabs 獲取
    if (!list.ungroupedTabs || location.tabIndex < 0 || location.tabIndex >= list.ungroupedTabs.length) {
      return null;
    }
    return {
      group: null,
      tabIndex: location.tabIndex,
      tab: list.ungroupedTabs[location.tabIndex],
      isUngrouped: true
    };
  } else if (location.locationType === 'group') {
    // 從群組中獲取
    let group = null;
    
    // 優先使用 groupIndex（如果提供）
    if (location.groupIndex !== null && location.groupIndex !== undefined) {
      if (!list.groups || location.groupIndex < 0 || location.groupIndex >= list.groups.length) {
        return null;
      }
      group = list.groups[location.groupIndex];
    } else if (location.groupId) {
      // 如果沒有 groupIndex，使用 groupId 查找
      group = list.groups?.find(g => g.id === location.groupId);
    }
    
    if (!group || !group.tabs || location.tabIndex < 0 || location.tabIndex >= group.tabs.length) {
      return null;
    }
    
    return {
      group,
      tabIndex: location.tabIndex,
      tab: group.tabs[location.tabIndex],
      isUngrouped: false
    };
  }
  
  return null;
}

// 取得清單中所有分頁及其位置資訊
function getAllTabsFromList(list) {
  if (!list) return [];
  
  const tabs = [];
  
  // 優先使用新的 items 結構
  if (list.items && Array.isArray(list.items)) {
    let ungroupedIndex = 0;
    let groupIndex = 0;
    
    list.items.forEach((item, itemIndex) => {
      if (item.type === 'ungroup') {
        // 未分組分頁
        const tab = item.tabs?.[0]; // ungroup 類型只有一個 tab
        if (tab) {
          tabs.push({
            tab,
            location: {
              locationType: 'ungrouped',
              groupId: null,
              groupIndex: null,
              tabIndex: ungroupedIndex,
              itemId: item.id,
              itemIndex: itemIndex
            }
          });
          ungroupedIndex++;
        }
      } else if (item.type === 'group') {
        // 群組內分頁
        const groupTabs = item.tabs || [];
        groupTabs.forEach((tab, tabIndex) => {
          tabs.push({
            tab,
            location: {
              locationType: 'group',
              groupId: item.id,
              groupIndex: groupIndex,
              tabIndex: tabIndex,
              itemId: item.id,
              itemIndex: itemIndex
            }
          });
        });
        groupIndex++;
      }
    });
  } else {
    // 向後兼容：使用舊結構
  // 1. 未分組分頁
  const ungroupedTabs = list.ungroupedTabs || [];
  ungroupedTabs.forEach((tab, index) => {
    tabs.push({
      tab,
      location: {
        locationType: 'ungrouped',
        groupId: null,
        groupIndex: null,
        tabIndex: index
      }
    });
  });
  
  // 2. 群組內分頁
  const groups = list.groups || [];
  groups.forEach((group, groupIndex) => {
    const groupTabs = group.tabs || [];
    groupTabs.forEach((tab, tabIndex) => {
      tabs.push({
        tab,
        location: {
          locationType: 'group',
          groupId: group.id,
          groupIndex: groupIndex,
          tabIndex: tabIndex
        }
      });
    });
  });
  }
  
  return tabs;
}

// 檢測清單中的重複項目
function findDuplicateTabs(targetListId) {
  const targetList = allLists.find((l) => l.id === targetListId);
  
  if (!targetList) {
    return {
      duplicates: [],
      totalCount: 0
    };
  }

  // 使用 getAllTabsFromList 取得目標清單的所有分頁
  const targetTabsWithLocation = getAllTabsFromList(targetList);
  
  if (targetTabsWithLocation.length === 0) {
    return {
      duplicates: [],
      totalCount: 0
    };
  }

  const duplicates = [];

  // 遍歷目標清單的每個分頁
  targetTabsWithLocation.forEach(({ tab: targetTab, location: targetLocation }) => {
    if (!targetTab.url) return;

    const normalizedTargetUrl = normalizeUrl(targetTab.url);
    const otherListsWithDuplicate = [];

    // 檢查其他所有清單
    allLists.forEach((otherList) => {
      // 跳過目標清單本身
      if (otherList.id === targetListId) return;

      // 使用 getAllTabsFromList 取得其他清單的所有分頁
      const otherTabsWithLocation = getAllTabsFromList(otherList);
      
      if (otherTabsWithLocation.length === 0) return;

      // 檢查其他清單中是否有相同 URL 的分頁
      otherTabsWithLocation.forEach(({ tab: otherTab, location: otherLocation }) => {
        if (!otherTab.url) return;

        const normalizedOtherUrl = normalizeUrl(otherTab.url);

        if (normalizedTargetUrl === normalizedOtherUrl) {
          // 取得群組名稱（如果在群組中）
          let groupName = null;
          if (otherLocation.locationType === 'group') {
            // 優先使用新的 items 結構
            if (otherList.items && Array.isArray(otherList.items) && otherLocation.itemId) {
              const groupItem = otherList.items.find(item => item.id === otherLocation.itemId && item.type === 'group');
              if (groupItem) {
                groupName = groupItem.name || '未命名群組';
              }
            } else if (otherList.groups && otherLocation.groupIndex !== null) {
              // 向後兼容：使用舊結構
            const group = otherList.groups[otherLocation.groupIndex];
            if (group) {
              groupName = group.name || '未命名群組';
              }
            }
          }
          
          otherListsWithDuplicate.push({
            listId: otherList.id,
            listName: otherList.name || '未命名清單',
            location: otherLocation,
            groupName: groupName,
            tab: otherTab
          });
        }
      });
    });

    // 如果找到重複項目，記錄下來
    if (otherListsWithDuplicate.length > 0) {
      // 取得目標清單中的群組名稱（如果在群組中）
      let targetGroupName = null;
      if (targetLocation.locationType === 'group') {
        // 優先使用新的 items 結構
        if (targetList.items && Array.isArray(targetList.items) && targetLocation.itemId) {
          const groupItem = targetList.items.find(item => item.id === targetLocation.itemId && item.type === 'group');
          if (groupItem) {
            targetGroupName = groupItem.name || '未命名群組';
          }
        } else if (targetList.groups && targetLocation.groupIndex !== null) {
          // 向後兼容：使用舊結構
        const group = targetList.groups[targetLocation.groupIndex];
        if (group) {
          targetGroupName = group.name || '未命名群組';
          }
        }
      }
      
      duplicates.push({
        tab: targetTab,
        targetLocation: targetLocation,
        targetGroupName: targetGroupName,
        targetListId: targetListId,
        targetListName: targetList.name || '未命名清單',
        otherLists: otherListsWithDuplicate
      });
    }
  });

  return {
    duplicates,
    totalCount: duplicates.length,
    targetListName: targetList.name || '未命名清單'
  };
}

function closeAllDropdowns() {
  activeDropdowns.forEach((menu) => menu.classList.remove('is-open'));
  activeDropdowns.clear();
}

// 舊的 clearDragVisuals 函數已移除
// 現在使用 cleanupPointerDrag（見下方）

// ============================================================================
// 新的拖曳排序系統（使用 Pointer Events，取代 HTML5 Drag & Drop）
// ============================================================================

// 拖曳狀態結構
let pointerDragState = {
  isActive: false,
  type: null, // 'tab' | 'group'
  sourceElement: null,
  sourceListId: null,
  sourceLocation: null, // { locationType, groupId, tabIndex, ... }
  startPosition: { x: 0, y: 0 },
  currentPosition: { x: 0, y: 0 },
  offset: { x: 0, y: 0 }, // 滑鼠相對於元素的偏移
  previewElement: null,
  placeholderElement: null,
  currentTarget: null,
  currentInsertIndex: null,
  currentInsertType: null, // 'before' | 'after' | 'inside'
  hasMoved: false, // 是否已經移動超過閾值
  moveThreshold: 5, // 拖曳啟動閾值（像素）
  pointerId: null, // 記錄 pointer ID，用於釋放 capture
  originalGroupCollapsedStates: null, // 記錄所有群組的原始收合狀態（Map<groupKey, boolean>）
  lastPlaceholderTarget: null, // 上次的 placeholder 目標元素（用於穩定性判斷）
  lastPlaceholderPosition: null, // 上次的 placeholder 插入位置（'before' | 'after'）
  lastPlaceholderUpdateY: null // 上次更新 placeholder 時的 Y 座標（用於穩定性判斷）
};

// 全域事件處理器引用（用於清理）
let globalPointerMoveHandler = null;
let globalPointerUpHandler = null;
let globalPointerCancelHandler = null;
let globalSelectStartHandler = null; // 禁止文字選取的事件處理器

// 碰撞檢測節流（避免過於頻繁的計算）
let lastCollisionCheckTime = 0;
const COLLISION_CHECK_THROTTLE = 16; // 約 60fps

// 穩定性閾值（避免 placeholder 在相鄰位置間來回切換）
// 穩定性閾值與滯後值：
// 提高數值可以減少在相鄰位置間來回切換造成的閃爍
const PLACEHOLDER_STABILITY_THRESHOLD = 12;
const PLACEHOLDER_HYSTERESIS = 10;

// 自動捲動相關
let autoScrollAnimationFrame = null; // requestAnimationFrame ID
let currentScrollSpeed = 0; // 當前滾動速度（像素/幀）
const AUTO_SCROLL_THRESHOLD = 100; // 觸發自動捲動的邊界距離（像素）
const AUTO_SCROLL_MAX_SPEED = 20; // 最大滾動速度（像素/幀）
const AUTO_SCROLL_MIN_SPEED = 2; // 最小滾動速度（像素/幀）

/**
 * 處理 pointerdown 事件（拖曳開始）
 * @param {PointerEvent} event - pointerdown 事件
 * @param {HTMLElement} element - 被拖曳的元素
 * @param {string} type - 'tab' | 'group'
 * @param {Object} location - 位置資訊 { locationType, groupId, tabIndex, ... }
 * @param {string} listId - 清單 ID
 */
function handlePointerDown(event, element, type, location, listId) {
  // 只在 page view 中啟用拖曳
  if (!isPageView) return;
  
  // 避免在按鈕、輸入框等互動元素上觸發拖曳
  if (event.target.closest('button') || 
      event.target.closest('input') || 
      event.target.closest('textarea') ||
      event.target.closest('a') ||
      event.target.closest('.group-collapse-button') ||
      event.target.closest('.delete-button') ||
      event.target.closest('.group-color-select-container') ||
      event.target.closest('.group-name')) {
    return;
  }

  // 記錄起始位置
  const startX = event.clientX;
  const startY = event.clientY;
  
  // 計算滑鼠相對於元素的偏移
  const rect = element.getBoundingClientRect();
  const offsetX = startX - rect.left;
  const offsetY = startY - rect.top;

  // 初始化拖曳狀態
  pointerDragState = {
    isActive: false, // 尚未啟動，等待移動超過閾值
    type: type,
    sourceElement: element,
    sourceListId: listId,
    sourceLocation: location,
    startPosition: { x: startX, y: startY },
    currentPosition: { x: startX, y: startY },
    offset: { x: offsetX, y: offsetY },
    previewElement: null,
    placeholderElement: null,
    currentTarget: null,
    currentInsertIndex: null,
    currentInsertType: null,
    hasMoved: false,
    moveThreshold: 5,
    pointerId: event.pointerId,
    originalGroupCollapsedStates: null,
    lastPlaceholderTarget: null,
    lastPlaceholderPosition: null,
    lastPlaceholderUpdateY: null
  };

  // 綁定全域事件監聽器
  globalPointerMoveHandler = handlePointerMove.bind(null, event.pointerId);
  globalPointerUpHandler = handlePointerUp.bind(null, event.pointerId);
  globalPointerCancelHandler = handlePointerCancel.bind(null, event.pointerId);

  document.addEventListener('pointermove', globalPointerMoveHandler, { passive: false });
  document.addEventListener('pointerup', globalPointerUpHandler);
  document.addEventListener('pointercancel', globalPointerCancelHandler);

  // 立即禁止文字選取（在拖曳開始時就禁止，不等到拖曳啟動）
  disableTextSelection();

  // 設定 pointer capture（確保後續事件都會被這個元素接收）
  element.setPointerCapture(event.pointerId);
}

/**
 * 處理 pointermove 事件（拖曳過程）
 * @param {number} pointerId - pointer ID
 * @param {PointerEvent} event - pointermove 事件
 */
function handlePointerMove(pointerId, event) {
  // 只處理對應的 pointer ID
  if (event.pointerId !== pointerId) return;

  if (!pointerDragState.sourceElement) {
    cleanupPointerDrag();
    return;
  }

  const currentX = event.clientX;
  const currentY = event.clientY;

  // 計算移動距離
  const deltaX = currentX - pointerDragState.startPosition.x;
  const deltaY = currentY - pointerDragState.startPosition.y;
  const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

  // 如果尚未啟動拖曳，檢查是否超過閾值
  if (!pointerDragState.isActive) {
    if (distance < pointerDragState.moveThreshold) {
      // 尚未超過閾值，不啟動拖曳
      return;
    }
    // 超過閾值，啟動拖曳
    startPointerDrag();
  }

  // 更新當前位置
  pointerDragState.currentPosition = { x: currentX, y: currentY };
  pointerDragState.hasMoved = true;

  // 防止預設行為（例如文字選擇）
  event.preventDefault();

  // 更新 preview 位置（跟隨滑鼠）
  if (pointerDragState.previewElement) {
    updateDragPreviewPosition();
  }

  // 執行碰撞檢測（節流）
  const now = Date.now();
  if (now - lastCollisionCheckTime >= COLLISION_CHECK_THROTTLE) {
    performCollisionDetection();
    lastCollisionCheckTime = now;
  }

  // 觸發自動捲動
  autoScrollDuringDrag(event);
}

/**
 * 更新 drag preview 的位置（跟隨滑鼠）
 */
function updateDragPreviewPosition() {
  if (!pointerDragState.previewElement || !pointerDragState.sourceElement) return;

  const { currentPosition, offset } = pointerDragState;
  
  // 計算 preview 的位置（滑鼠位置減去 offset）
  const left = currentPosition.x - offset.x;
  const top = currentPosition.y - offset.y;
  
  // 更新位置
  pointerDragState.previewElement.style.left = `${left}px`;
  pointerDragState.previewElement.style.top = `${top}px`;
}

/**
 * 獲取源元素所在的清單容器（groups-container 或 list-section）
 * @returns {HTMLElement|null}
 */
function getSourceListContainer() {
  if (!pointerDragState.sourceElement) return null;
  
  // 嘗試找到 groups-container
  let container = pointerDragState.sourceElement.closest('.groups-container');
  if (container) return container;
  
  // 如果沒有找到，嘗試找到 list-section
  container = pointerDragState.sourceElement.closest('.list-section');
  if (container) return container;
  
  // 如果還是沒有，嘗試找到包含 listId 的容器
  const listId = pointerDragState.sourceListId;
  if (listId) {
    container = document.querySelector(`.list-section[data-list-id="${listId}"]`);
    if (container) return container;
  }
  
  return null;
}

/**
 * 獲取所有可拖曳目標元素（用於碰撞檢測）
 * 只獲取與源元素在同一個清單容器內的元素
 * @returns {Array<{element: HTMLElement, type: string, groupId?: string, tabUrl?: string}>}
 */
function getAllDraggableTargets() {
  const targets = [];
  
  // 獲取源元素所在的清單容器
  const sourceContainer = getSourceListContainer();
  if (!sourceContainer) {
    // 如果找不到容器，返回空陣列（不允許跨清單拖曳）
    return targets;
  }
  
  // 獲取容器內的分頁元素
  const tabElements = sourceContainer.querySelectorAll('li[data-drag-type="tab"]');
  tabElements.forEach((element) => {
    // 跳過被拖曳的原始元素
    if (element === pointerDragState.sourceElement) return;
    
    // 確保元素在源容器內
    if (!sourceContainer.contains(element)) return;
    
    const groupId = element.dataset.groupId;
    const tabUrl = element.dataset.tabUrl;
    
    targets.push({
      element: element,
      type: 'tab',
      groupId: groupId && groupId !== 'ungrouped' && groupId !== null ? groupId : null,
      tabUrl: tabUrl
    });
  });
  
  // 獲取容器內的群組元素
  const groupElements = sourceContainer.querySelectorAll('.tab-group[data-drag-type="group"]');
  groupElements.forEach((element) => {
    // 跳過被拖曳的原始元素
    if (element === pointerDragState.sourceElement) return;
    
    // 確保元素在源容器內
    if (!sourceContainer.contains(element)) return;
    
    const groupId = element.dataset.groupId;
    
    targets.push({
      element: element,
      type: 'group',
      groupId: groupId
    });
  });
  
  // 獲取空群組的 drop target 區域
  const emptyGroupDropTargets = sourceContainer.querySelectorAll('.empty-group-drop-target[data-drag-type="group-empty"]');
  emptyGroupDropTargets.forEach((element) => {
    // 跳過被拖曳的原始元素
    if (element === pointerDragState.sourceElement) return;
    
    // 確保元素在源容器內
    if (!sourceContainer.contains(element)) return;
    
    const groupId = element.dataset.groupId;
    
    targets.push({
      element: element,
      type: 'group-empty',
      groupId: groupId
    });
  });
  
  return targets;
}

/**
 * 檢查元素是否在視窗可見區域內
 * @param {DOMRect} rect - 元素的 bounding rect
 * @returns {boolean}
 */
function isElementInViewport(rect) {
  const viewportTop = 0;
  const viewportBottom = window.innerHeight;
  const viewportLeft = 0;
  const viewportRight = window.innerWidth;
  
  // 檢查元素是否與視窗有交集（至少有一部分可見）
  return !(
    rect.bottom < viewportTop ||
    rect.top > viewportBottom ||
    rect.right < viewportLeft ||
    rect.left > viewportRight
  );
}

/**
 * 檢查是否應該更新 placeholder 位置（穩定性判斷）
 * @param {HTMLElement} newTarget - 新的目標元素
 * @param {string} newPosition - 新的插入位置（'before'/'after'）
 * @param {number} mouseY - 當前滑鼠 Y 座標
 * @returns {boolean} - 是否應該更新
 */
function shouldUpdatePlaceholder(newTarget, newPosition, mouseY) {
  const lastTarget = pointerDragState.lastPlaceholderTarget;
  const lastPosition = pointerDragState.lastPlaceholderPosition;
  const lastUpdateY = pointerDragState.lastPlaceholderUpdateY;
  
  // 如果沒有上次記錄，直接更新
  if (!lastTarget || !lastPosition || lastUpdateY === null) {
    return true;
  }
  
  // 如果目標元素或位置改變了，需要檢查穩定性
  if (newTarget !== lastTarget || newPosition !== lastPosition) {
    // 計算滑鼠移動距離
    const deltaY = Math.abs(mouseY - lastUpdateY);
    
    // 如果移動距離小於閾值，不更新（保持穩定性）
    if (deltaY < PLACEHOLDER_STABILITY_THRESHOLD) {
      return false;
    }
    
    // 如果是在相鄰元素之間切換，需要更大的移動距離（滯後機制）
    if (newTarget !== lastTarget) {
      // 檢查是否為相鄰元素
      const isAdjacent = (
        (newTarget.nextSibling === lastTarget) ||
        (lastTarget.nextSibling === newTarget) ||
        (newTarget.previousSibling === lastTarget) ||
        (lastTarget.previousSibling === newTarget)
      );
      
      if (isAdjacent && deltaY < PLACEHOLDER_STABILITY_THRESHOLD + PLACEHOLDER_HYSTERESIS) {
        return false;
      }
    }
  }
  
  // 如果目標和位置相同，但滑鼠移動距離足夠大，也更新（確保跟隨滑鼠）
  if (newTarget === lastTarget && newPosition === lastPosition) {
    const deltaY = Math.abs(mouseY - lastUpdateY);
    if (deltaY >= PLACEHOLDER_STABILITY_THRESHOLD) {
      return true;
    }
    return false; // 位置相同且移動距離小，不更新
  }
  
  return true;
}

/**
 * 執行碰撞檢測，找出目標元素和插入位置
 * 更新 pointerDragState.currentTarget 和 currentInsertType
 */
function performCollisionDetection() {
  if (!pointerDragState.isActive || !pointerDragState.sourceElement) return;

  const { currentPosition } = pointerDragState;
  const mouseY = currentPosition.y;
  const mouseX = currentPosition.x;
  
  // 獲取所有可拖曳目標
  const targets = getAllDraggableTargets();
  
  if (targets.length === 0) {
    // 沒有目標，保持 placeholder 在原位置
    return;
  }
  
  // 獲取源元素所在的清單容器
  const sourceContainer = getSourceListContainer();
  if (!sourceContainer) {
    return;
  }
  
  // 過濾出可見區域內的元素，並按垂直位置排序
  const visibleTargets = [];
  for (const target of targets) {
    // 群組目標只使用 group header 的範圍，避免在群組內部（tabs 區域）判定成「整個群組」
    let rectElement = target.element;
    if (target.type === 'group') {
      const header = target.element.querySelector('.group-header');
      if (header) {
        rectElement = header;
      }
    }

    const rect = rectElement.getBoundingClientRect();
    if (isElementInViewport(rect)) {
      visibleTargets.push({ ...target, rect, rectElement });
    }
  }
  
  // 如果沒有可見目標，保持 placeholder 在原位置
  if (visibleTargets.length === 0) {
    return;
  }
  
  // 按垂直位置排序（從上到下）
  visibleTargets.sort((a, b) => a.rect.top - b.rect.top);
  
  // 找出最接近滑鼠位置的目標元素
  let closestTarget = null;
  let closestDistance = Infinity;
  let insertPosition = 'after'; // 'before' | 'after'
  
  // 首先檢查滑鼠是否直接在某個元素上
  for (const target of visibleTargets) {
    const rect = target.rect;
    const centerY = rect.top + rect.height / 2;
    
    // 檢查滑鼠是否在元素的水平範圍內（對於群組，使用整個容器寬度）
    const containerRect = sourceContainer.getBoundingClientRect();
    const isInHorizontalRange = mouseX >= containerRect.left && mouseX <= containerRect.right;
    
    if (!isInHorizontalRange) {
      continue; // 滑鼠不在清單容器的水平範圍內
    }
    
    // 檢查滑鼠是否在元素的垂直範圍內
    const isInVerticalRange = mouseY >= rect.top && mouseY <= rect.bottom;
    
    if (isInVerticalRange) {
      // 滑鼠在元素上，使用 midpoint 判斷
      const distance = Math.abs(mouseY - centerY);
      
      if (distance < closestDistance) {
        closestDistance = distance;
        closestTarget = target;
        
        // 特殊處理：如果目標是空群組的 drop target，總是設置為 'before'
        if (target.type === 'group-empty') {
          insertPosition = 'before';
        } else {
          // 使用 midpoint 判斷插入位置（加入滯後機制）
          const lastTarget = pointerDragState.lastPlaceholderTarget;
          const lastPosition = pointerDragState.lastPlaceholderPosition;
          
          // 如果上次的目標是這個元素，使用滯後機制
          if (lastTarget === target.element && lastPosition) {
            // 計算邊界位置（考慮滯後）
            const hysteresisOffset = PLACEHOLDER_HYSTERESIS;
            const adjustedCenterY = lastPosition === 'before' 
              ? centerY + hysteresisOffset 
              : centerY - hysteresisOffset;
            
            if (mouseY < adjustedCenterY) {
              insertPosition = 'before';
            } else {
              insertPosition = 'after';
            }
          } else {
            // 首次判斷或不同目標，使用標準 midpoint
            if (mouseY < centerY) {
              insertPosition = 'before';
            } else {
              insertPosition = 'after';
            }
          }
        }
      }
    }
  }
  
  // 如果沒有找到直接命中，檢查滑鼠是否在兩個元素之間
  if (!closestTarget) {
    for (let i = 0; i < visibleTargets.length; i++) {
      const currentTarget = visibleTargets[i];
      const currentRect = currentTarget.rect;
      const nextTarget = visibleTargets[i + 1];
      
      // 檢查滑鼠是否在當前元素下方
      if (mouseY > currentRect.bottom) {
        // 檢查滑鼠是否在容器水平範圍內
        const containerRect = sourceContainer.getBoundingClientRect();
        const isInHorizontalRange = mouseX >= containerRect.left && mouseX <= containerRect.right;
        
        if (!isInHorizontalRange) {
          continue;
        }
        
        if (nextTarget) {
          // 檢查滑鼠是否在下一個元素上方（即在兩個元素之間）
          if (mouseY < nextTarget.rect.top) {
            // 滑鼠在兩個元素之間，選擇距離更近的那個
            const distanceToCurrent = mouseY - currentRect.bottom;
            const distanceToNext = nextTarget.rect.top - mouseY;
            
            if (distanceToCurrent < distanceToNext) {
              closestTarget = currentTarget;
              insertPosition = 'after';
            } else {
              closestTarget = nextTarget;
              insertPosition = 'before';
            }
            break;
          }
        } else {
          // 沒有下一個元素，滑鼠在最後一個元素下方（清單末尾）
          closestTarget = currentTarget;
          insertPosition = 'after';
          break;
        }
      }
    }
    
    // 如果滑鼠在所有元素上方，選擇第一個元素
    if (!closestTarget && visibleTargets.length > 0) {
      const firstTarget = visibleTargets[0];
      const containerRect = sourceContainer.getBoundingClientRect();
      const isInHorizontalRange = mouseX >= containerRect.left && mouseX <= containerRect.right;
      
      if (isInHorizontalRange && mouseY < firstTarget.rect.top) {
        closestTarget = firstTarget;
        insertPosition = 'before';
      }
    }
  }
  
  // 如果找到目標，檢查是否應該更新 placeholder 位置
  if (closestTarget) {
    // 穩定性檢查：只有當滿足條件時才更新
    if (shouldUpdatePlaceholder(closestTarget.element, insertPosition, mouseY)) {
      pointerDragState.currentTarget = closestTarget.element;
      pointerDragState.currentInsertType = insertPosition;
      updatePlaceholderPosition(closestTarget.element, insertPosition);
      
      // 記錄更新
      pointerDragState.lastPlaceholderTarget = closestTarget.element;
      pointerDragState.lastPlaceholderPosition = insertPosition;
      pointerDragState.lastPlaceholderUpdateY = mouseY;
    }
  }
  // 如果沒有找到目標，保持 placeholder 在原位置（不更新）
}

/**
 * 更新 placeholder 的位置（動態移動到目標位置）
 * @param {HTMLElement} targetElement - 目標元素
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 */
function updatePlaceholderPosition(targetElement, insertPosition) {
  if (!pointerDragState.placeholderElement) return;
  
  const placeholder = pointerDragState.placeholderElement;
  const sourceElement = pointerDragState.sourceElement;
  let currentParent = placeholder.parentNode;
  
  if (!currentParent) return;
  
  // 獲取源元素所在的清單容器
  const sourceContainer = getSourceListContainer();
  if (!sourceContainer) {
    // 如果找不到容器，不移動 placeholder
    return;
  }
  
  // 如果目標元素存在，進行多項檢查
  if (targetElement) {
    // 1. 檢查目標元素是否在視窗可見區域內
    const targetRect = targetElement.getBoundingClientRect();
    if (!isElementInViewport(targetRect)) {
      // 目標元素不在視窗內，不移動 placeholder
      return;
    }
    
    // 2. 檢查目標元素是否在源清單容器內
    if (!sourceContainer.contains(targetElement)) {
      // 目標元素不在源容器內（例如在左側邊欄或其他清單），不移動 placeholder
      return;
    }
  }
  
  // 確定目標父容器和插入位置
  let targetParent = currentParent;
  let insertBeforeElement = null;
  
  if (targetElement) {
    // 獲取目標元素的父容器
    // 對於群組，父容器是 .groups-container
    // 對於分頁，父容器可能是 .tabs-container 或 .groups-container（未分組分頁）
    targetParent = targetElement.parentNode;
    
    if (!targetParent) {
      // 目標元素沒有父容器，無法插入
      return;
    }
    
    // 確保目標父容器也在源清單容器內
    if (!sourceContainer.contains(targetParent)) {
      // 目標父容器不在源容器內，不移動 placeholder
      return;
    }
    
    // 檢查目標元素和 placeholder 是否在同一個父容器中
    if (targetParent !== currentParent) {
      // 不在同一個父容器，需要將 placeholder 移動到目標元素的父容器
      // 先移除 placeholder
      placeholder.remove();
      currentParent = targetParent;
    }
    
    // 特殊處理：如果目標是空群組的 drop target，placeholder 應該替換它
    const targetType = targetElement.dataset.dragType;
    if (targetType === 'group-empty') {
      // 對於空群組的 drop target，placeholder 應該替換它的位置
      if (targetParent.contains(targetElement)) {
        insertBeforeElement = targetElement;
        insertPosition = 'before'; // 強制使用 'before'，這樣 placeholder 會顯示在 drop target 的位置
      } else {
        return;
      }
    } else if (insertPosition === 'before') {
      // 插入到目標元素之前
      // 確保目標元素在父容器中
      if (targetParent.contains(targetElement)) {
        insertBeforeElement = targetElement;
      } else {
        return; // 目標元素不在父容器中，無法插入
      }
    } else {
      // 插入到目標元素之後
      // 需要考慮 sourceElement 的位置
      let nextSibling = targetElement.nextSibling;
      
      // 跳過 sourceElement（如果它在目標之後）
      while (nextSibling === sourceElement) {
        nextSibling = nextSibling.nextSibling;
      }
      
      // 如果目標是群組，且下一個兄弟節點是另一個群組或未分組分頁容器，
      // 則 placeholder 應該插入到 .groups-container 中，在群組之後
      insertBeforeElement = nextSibling; // null 表示插入到最後
    }
  } else {
    // 沒有目標，插入到當前父容器的最後
    // 但確保當前父容器在源清單容器內
    if (!sourceContainer.contains(currentParent)) {
      // 當前父容器不在源容器內，不移動 placeholder
      return;
    }
    targetParent = currentParent;
    insertBeforeElement = null; // appendChild
  }
  
  // 如果 placeholder 已經被移除（因為父容器不同），需要重新插入
  const placeholderInDOM = placeholder.parentNode !== null;
  
  // 檢查是否需要移動（避免不必要的 DOM 操作）
  if (placeholderInDOM) {
    const currentNextSibling = placeholder.nextSibling;
    
    // 如果已經在正確位置，不需要移動
    if (targetParent === currentParent && currentNextSibling === insertBeforeElement) {
      return; // 已經在正確位置
    }
    
    // 如果 placeholder 緊跟在 sourceElement 之後，且目標位置也是 sourceElement 之後，不需要移動
    if (currentNextSibling === sourceElement && insertBeforeElement === null && 
        currentParent.lastElementChild === sourceElement && targetParent === currentParent) {
      return; // 已經在正確位置
    }
    
    // 在移除 placeholder 之前，重新驗證 insertBeforeElement 是否有效
    // 如果 insertBeforeElement 是 targetElement 的 nextSibling，需要重新獲取
    if (insertBeforeElement && targetElement) {
      // 如果 insertBeforeElement 是基於 targetElement.nextSibling 計算的，
      // 移除 placeholder 可能會影響它，所以需要重新獲取
      if (insertPosition === 'after' && insertBeforeElement === targetElement.nextSibling) {
        // 重新獲取 nextSibling（跳過 placeholder 和 sourceElement）
        let nextSibling = targetElement.nextSibling;
        while (nextSibling === placeholder || nextSibling === sourceElement) {
          nextSibling = nextSibling?.nextSibling;
        }
        insertBeforeElement = nextSibling; // 可能是 null
      }
    }
    
    // 移除 placeholder（準備移動到新位置）
    placeholder.remove();
  }
  
  // 根據目標父容器調整 placeholder 的樣式
  // 如果目標父容器是 .groups-container，placeholder 應該是 block 元素
  // 如果目標父容器是 .tabs-container（ul），placeholder 應該是 list-item
  if (targetParent.classList && targetParent.classList.contains('tabs-container')) {
    // 在 tabs-container 中，placeholder 應該是 list-item
    placeholder.style.display = 'list-item';
  } else if (targetParent.classList && targetParent.classList.contains('groups-container')) {
    // 在 groups-container 中，placeholder 應該是 block
    placeholder.style.display = 'block';
  }
  
  // 啟用過渡效果（平滑移動）
  placeholder.style.transition = 'transform 0.15s ease-out';
  
  // 插入到新位置
  if (insertBeforeElement) {
    // 確保 insertBeforeElement 是 targetParent 的子節點
    if (targetParent.contains(insertBeforeElement) && insertBeforeElement.parentNode === targetParent) {
    targetParent.insertBefore(placeholder, insertBeforeElement);
  } else {
      // 如果 insertBeforeElement 不在 targetParent 中，插入到最後
      console.warn('[Drag] insertBeforeElement 不在 targetParent 中，插入到最後');
    targetParent.appendChild(placeholder);
  }
  } else {
    targetParent.appendChild(placeholder);
  }

  // 調整虛線框內層（drag-placeholder-inner）的水平對齊：
  // - 拖曳分頁時：左側應與原始分頁元素對齊（不受群組寬度或不同容器 padding 影響）
  // - 拖曳群組時：左側應與原始群組卡片對齊（不受未分組區域 padding 影響）
  try {
    if ((pointerDragState.type === 'tab' || pointerDragState.type === 'group') && sourceElement) {
      const inner = placeholder.querySelector('.drag-placeholder-inner');
      if (inner) {
        const sourceRect = sourceElement.getBoundingClientRect();
        const placeholderRect = placeholder.getBoundingClientRect();
        const deltaLeft = sourceRect.left - placeholderRect.left;

        // 僅在差異明顯時才調整，避免浮點誤差導致抖動
        if (Math.abs(deltaLeft) > 0.5) {
          inner.style.marginLeft = `${deltaLeft}px`;
        } else {
          inner.style.marginLeft = '0px';
        }

        // Debug：紀錄最終位置，方便檢查對齊是否正確
        const innerRect = inner.getBoundingClientRect();
        console.log('[DragDebug] placeholder final position', {
          draggedType: pointerDragState.type,
          parentClass: placeholder.parentElement && placeholder.parentElement.className,
          sourceLeft: sourceRect.left,
          placeholderLeft: placeholderRect.left,
          innerLeft: innerRect.left,
          marginLeft: inner.style.marginLeft,
        });
      }
    }
  } catch (e) {
    // 忽略水平對齊的例外，不影響主要拖曳流程
  }
}

/**
 * 根據目標元素，提取識別資訊（統一使用 itemId）
 * @param {HTMLElement} targetElement - 目標 DOM 元素
 * @param {Object} list - 清單對象（用於查找 itemId）
 * @returns {{targetType: string, targetItemId?: string, targetGroupId?: string, targetTabUrl?: string} | null}
 */
function extractTargetInfo(targetElement, list = null) {
  if (!targetElement) return null;
  
  const targetType = targetElement.dataset.dragType;
  
  if (!targetType) {
    return null;
  }
  
  const result = {
    targetType: targetType
  };
  
  // 根據目標類型提取識別資訊
  if (targetType === 'group' || targetType === 'group-empty') {
    // 群組或空群組 drop target：提取 groupId（就是 itemId）
    const groupId = targetElement.dataset.groupId;
    if (groupId) {
      result.targetItemId = groupId; // 對於群組，id 就是 groupId
      result.targetGroupId = groupId; // 向後兼容
    }
  } else if (targetType === 'tab') {
    // 分頁：需要找到該 tab 所在的 item，提取 itemId
    const groupId = targetElement.dataset.groupId;
    const tabUrl = targetElement.dataset.tabUrl;
    
    // 無論是否在群組中，都應該設置 targetTabUrl（用於插入位置判斷）
    if (tabUrl) {
      result.targetTabUrl = tabUrl;
    }
    
    if (groupId && groupId !== 'ungrouped' && groupId !== null) {
      // tab 在群組中，itemId 就是 groupId
      result.targetItemId = groupId;
      result.targetGroupId = groupId; // 向後兼容
    } else if (tabUrl && list) {
      // tab 是未分組的，需要找到該 tab 所在的 ungroup item
      const ungroupItemResult = findItemByTabUrl(list, tabUrl);
      if (ungroupItemResult) {
        result.targetItemId = ungroupItemResult.item.id;
      }
    }
  }
  
  return result;
}

/**
 * 根據 item ID，找到對應的 item（統一處理群組和未分組分頁）
 * @param {Object} list - 清單對象
 * @param {string} itemId - item ID
 * @returns {{itemIndex: number, item: Object} | null}
 */
function findItemById(list, itemId) {
  if (!list || !list.items || !Array.isArray(list.items)) {
    return null;
  }
  
  const itemIndex = list.items.findIndex(item => item.id === itemId);
  
  if (itemIndex === -1) {
    return null;
  }
  
  return {
    itemIndex: itemIndex,
    item: list.items[itemIndex]
  };
}

/**
 * 根據群組 ID，找到對應的 item（向後兼容，內部使用 findItemById）
 * @param {Object} list - 清單對象
 * @param {string} groupId - 群組 ID
 * @returns {{itemIndex: number, item: Object} | null}
 */
function findItemByGroupId(list, groupId) {
  // 對於群組，id 就是 groupId，所以可以直接使用 findItemById
  return findItemById(list, groupId);
}

/**
 * 根據 tab URL，找到對應的 `ungroup` item
 * @param {Object} list - 清單對象
 * @param {string} tabUrl - 分頁 URL
 * @returns {{itemIndex: number, item: Object} | null}
 */
function findItemByTabUrl(list, tabUrl) {
  if (!list || !list.items || !Array.isArray(list.items)) {
    return null;
  }
  
  const itemIndex = list.items.findIndex(item => 
    item.type === 'ungroup' && item.tabs && item.tabs.length > 0 && item.tabs[0].url === tabUrl
  );
  
  if (itemIndex === -1) {
    return null;
  }
  
  return {
    itemIndex: itemIndex,
    item: list.items[itemIndex]
  };
}

/**
 * 根據 tab URL，找到對應的 tab 在群組 `tabs` 陣列中的位置
 * @param {Object} groupItem - 群組 item 對象
 * @param {string} tabUrl - 分頁 URL
 * @returns {{tabIndex: number, tab: Object} | null}
 */
function findTabInGroup(groupItem, tabUrl) {
  if (!groupItem || !groupItem.tabs || !Array.isArray(groupItem.tabs)) {
    return null;
  }
  
  const tabIndex = groupItem.tabs.findIndex(tab => tab.url === tabUrl);
  
  if (tabIndex === -1) {
    return null;
  }
  
  return {
    tabIndex: tabIndex,
    tab: groupItem.tabs[tabIndex]
  };
}

/**
 * 將新 item 插入到目標 item 的指定位置
 * @param {Array} items - items 陣列
 * @param {number} targetItemIndex - 目標 item 索引（-1 表示插入到最後）
 * @param {Object} newItem - 新的 item
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 */
function insertItemAtPosition(items, targetItemIndex, newItem, insertPosition) {
  if (!Array.isArray(items)) {
    console.error('[Drag] insertItemAtPosition: items 不是陣列');
    return;
  }
  
  if (targetItemIndex === -1) {
    // 沒有找到目標，插入到最後
    items.push(newItem);
    return;
  }
  
  if (targetItemIndex < 0 || targetItemIndex >= items.length) {
    console.error('[Drag] insertItemAtPosition: targetItemIndex 超出範圍', targetItemIndex, items.length);
    return;
  }
  
  if (insertPosition === 'before') {
    items.splice(targetItemIndex, 0, newItem);
  } else if (insertPosition === 'after') {
    items.splice(targetItemIndex + 1, 0, newItem);
  } else {
    console.error('[Drag] insertItemAtPosition: 無效的 insertPosition', insertPosition);
  }
}

/**
 * 將新 tab 插入到目標 tab 的指定位置
 * @param {Array} tabs - tabs 陣列
 * @param {number} targetTabIndex - 目標 tab 索引（-1 表示插入到最後）
 * @param {Object} newTab - 新的 tab
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 */
function insertTabAtPosition(tabs, targetTabIndex, newTab, insertPosition) {
  if (!Array.isArray(tabs)) {
    console.error('[Drag] insertTabAtPosition: tabs 不是陣列');
    return;
  }
  
  if (targetTabIndex === -1) {
    // 沒有找到目標，插入到最後
    tabs.push(newTab);
    return;
  }
  
  if (targetTabIndex < 0 || targetTabIndex >= tabs.length) {
    console.error('[Drag] insertTabAtPosition: targetTabIndex 超出範圍', targetTabIndex, tabs.length);
    return;
  }
  
  if (insertPosition === 'before') {
    tabs.splice(targetTabIndex, 0, newTab);
  } else if (insertPosition === 'after') {
    tabs.splice(targetTabIndex + 1, 0, newTab);
  } else {
    console.error('[Drag] insertTabAtPosition: 無效的 insertPosition', insertPosition);
  }
}

/**
 * 處理 item 拖曳排序（統一處理群組和未分組分頁）
 * @param {string} listId - 清單 ID
 * @param {string} draggedItemId - 被拖曳的 item ID
 * @param {string} targetItemId - 目標 item ID（null 表示插入到最後）
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 * @param {string} sourceListId - 來源清單 ID（可選，用於跨清單拖曳）
 * @param {Object} sourceLocation - 來源位置（可選）
 */
async function reorderItemInItems(listId, draggedItemId, targetItemId, insertPosition, sourceListId = null, sourceLocation = null) {
  // 獲取目標清單
  const targetList = allLists.find(l => l.id === listId);
  if (!targetList) {
    console.error('[Drag] reorderItemInItems: 找不到目標清單', listId);
    return;
  }

  // 確保 items 陣列存在
  if (!targetList.items || !Array.isArray(targetList.items)) {
    console.error('[Drag] reorderItemInItems: 目標清單沒有 items 陣列', listId);
    return;
  }
  
  // 找到被拖曳的 item（使用統一的 id 查找）
  const draggedItemResult = findItemById(targetList, draggedItemId);
  if (!draggedItemResult) {
    console.error('[Drag] reorderItemInItems: 找不到被拖曳的 item', draggedItemId);
    return;
  }
  
  const { itemIndex: draggedItemIndex, item: draggedItem } = draggedItemResult;
  
  // 如果是跨清單拖曳，需要從來源清單移除
  if (sourceListId && sourceListId !== listId) {
    const sourceList = allLists.find(l => l.id === sourceListId);
    if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
      const sourceItemResult = findItemById(sourceList, draggedItemId);
      if (sourceItemResult) {
        // 從來源清單移除
        sourceList.items.splice(sourceItemResult.itemIndex, 1);
        // 保存來源清單
        try {
          await persistItemsOrder(sourceListId, sourceList.items);
        } catch (error) {
          console.error('[Drag] reorderItemInItems: 無法保存來源清單', error);
        }
      }
    }
  }
  
  // 如果沒有目標 item（滑鼠在所有元素下方），插入到最後
  if (!targetItemId) {
    // No-Op 檢查：如果已經在最後，不需要操作
    if (draggedItemIndex === targetList.items.length - 1) {
      console.log('[Drag] reorderItemInItems: No-Op，item 已經在最後');
    return;
  }

    // 從原位置移除
    targetList.items.splice(draggedItemIndex, 1);
    // 插入到最後
    targetList.items.push(draggedItem);
  } else {
    // 找到目標 item（使用統一的 id 查找）
    const targetItemResult = findItemById(targetList, targetItemId);
    if (!targetItemResult) {
      console.error('[Drag] reorderItemInItems: 找不到目標 item', targetItemId);
      // 如果找不到目標，插入到最後
      if (draggedItemIndex !== targetList.items.length - 1) {
        targetList.items.splice(draggedItemIndex, 1);
        targetList.items.push(draggedItem);
      }
      return;
    }
    
    const { itemIndex: targetItemIndex } = targetItemResult;
    
    // No-Op 檢查：檢查位置是否真的改變
    let shouldMove = false;
    if (insertPosition === 'before') {
      // 如果插入到目標之前，檢查是否已經在目標之前且緊鄰
      shouldMove = draggedItemIndex !== targetItemIndex - 1;
    } else if (insertPosition === 'after') {
      // 如果插入到目標之後，檢查是否已經在目標之後且緊鄰
      shouldMove = draggedItemIndex !== targetItemIndex + 1;
    }
    
    // 如果源位置和目標位置相同（在同一個位置），不需要移動
    if (draggedItemIndex === targetItemIndex) {
      console.log('[Drag] reorderItemInItems: No-Op，item 已經在目標位置');
      return;
    }
    
    if (!shouldMove && draggedItemIndex === targetItemIndex - 1 && insertPosition === 'before') {
      console.log('[Drag] reorderItemInItems: No-Op，item 已經在正確位置');
      return;
    }
    if (!shouldMove && draggedItemIndex === targetItemIndex + 1 && insertPosition === 'after') {
      console.log('[Drag] reorderItemInItems: No-Op，item 已經在正確位置');
      return;
    }
    
    // 從原位置移除
    targetList.items.splice(draggedItemIndex, 1);
    
    // 重新查找目標位置（因為已經移除了 draggedItem，索引可能改變）
    // 使用動態查找，不依賴索引
    const updatedTargetItemResult = findItemById(targetList, targetItemId);
    if (!updatedTargetItemResult) {
      // 如果找不到目標（不應該發生），插入到最後
      console.warn('[Drag] reorderItemInItems: 移除後找不到目標 item，插入到最後');
      targetList.items.push(draggedItem);
      return;
    }
    
    const { itemIndex: updatedTargetItemIndex } = updatedTargetItemResult;
    
    // 根據插入位置決定最終索引
    if (insertPosition === 'before') {
      // 插入到目標之前
      insertItemAtPosition(targetList.items, updatedTargetItemIndex, draggedItem, 'before');
          } else {
      // 插入到目標之後
      insertItemAtPosition(targetList.items, updatedTargetItemIndex, draggedItem, 'after');
    }
  }
  
  // 保存變更
  try {
    await persistItemsOrder(listId, targetList.items);
    // 重新載入清單以更新 UI
    await fetchAllLists();
    showToast('已重新排序', 'success');
  } catch (error) {
    console.error('[Drag] reorderItemInItems: 無法保存排序', error);
    throw error;
  }
}

/**
 * 處理未分組分頁拖曳排序（拖曳到未分組區域）
 * @param {string} listId - 清單 ID
 * @param {string} draggedTabUrl - 被拖曳的分頁 URL
 * @param {string} targetTabUrl - 目標分頁 URL（null 表示插入到最後）
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 * @param {string} sourceListId - 來源清單 ID（可選，用於跨清單拖曳）
 * @param {Object} sourceLocation - 來源位置（可選）
 */
async function reorderUngroupedTabInItems(listId, draggedTabUrl, targetTabUrl, insertPosition, sourceListId = null, sourceLocation = null) {
  // 獲取目標清單
  const targetList = allLists.find(l => l.id === listId);
  if (!targetList) {
    console.error('[Drag] reorderUngroupedTabInItems: 找不到目標清單', listId);
    return;
  }
  
  // 確保 items 陣列存在
  if (!targetList.items || !Array.isArray(targetList.items)) {
    console.error('[Drag] reorderUngroupedTabInItems: 目標清單沒有 items 陣列', listId);
    return;
  }
  
  // 找到包含被拖曳 tab 的 ungroup item
  const draggedItemResult = findItemByTabUrl(targetList, draggedTabUrl);
  if (!draggedItemResult) {
    console.error('[Drag] reorderUngroupedTabInItems: 找不到被拖曳的分頁', draggedTabUrl);
    return;
  }
  
  const { itemIndex: draggedItemIndex, item: draggedItem } = draggedItemResult;
  
  // 確保是 ungroup item
  if (draggedItem.type !== 'ungroup') {
    console.error('[Drag] reorderUngroupedTabInItems: 被拖曳的 item 不是 ungroup 類型', draggedItem);
    return;
  }
  
  // 如果是跨清單拖曳，需要從來源清單移除
  if (sourceListId && sourceListId !== listId) {
    const sourceList = allLists.find(l => l.id === sourceListId);
    if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
      const sourceItemResult = findItemByTabUrl(sourceList, draggedTabUrl);
      if (sourceItemResult) {
        // 從來源清單移除
        sourceList.items.splice(sourceItemResult.itemIndex, 1);
        // 保存來源清單
        try {
          await persistItemsOrder(sourceListId, sourceList.items);
        } catch (error) {
          console.error('[Drag] reorderUngroupedTabInItems: 無法保存來源清單', error);
        }
      }
    }
  }
  
  // 如果沒有目標 tab（滑鼠在所有元素下方），插入到最後
  if (!targetTabUrl) {
    // No-Op 檢查：如果已經在最後，不需要操作
    if (draggedItemIndex === targetList.items.length - 1) {
      console.log('[Drag] reorderUngroupedTabInItems: No-Op，分頁已經在最後');
      return;
    }
    
    // 從原位置移除
    targetList.items.splice(draggedItemIndex, 1);
    // 插入到最後
    targetList.items.push(draggedItem);
  } else {
    // 找到目標 tab 所在的 ungroup item
    const targetItemResult = findItemByTabUrl(targetList, targetTabUrl);
    if (!targetItemResult) {
      console.error('[Drag] reorderUngroupedTabInItems: 找不到目標分頁', targetTabUrl);
      // 如果找不到目標，插入到最後
      if (draggedItemIndex !== targetList.items.length - 1) {
        targetList.items.splice(draggedItemIndex, 1);
        targetList.items.push(draggedItem);
      }
      return;
    }
    
    const { itemIndex: targetItemIndex } = targetItemResult;
    
    // No-Op 檢查：檢查位置是否真的改變
    let shouldMove = false;
    if (insertPosition === 'before') {
      // 如果插入到目標之前，檢查是否已經在目標之前且緊鄰
      shouldMove = draggedItemIndex !== targetItemIndex - 1;
    } else if (insertPosition === 'after') {
      // 如果插入到目標之後，檢查是否已經在目標之後且緊鄰
      shouldMove = draggedItemIndex !== targetItemIndex + 1;
    }
    
    // 如果源位置和目標位置相同（在同一個位置），不需要移動
    if (draggedItemIndex === targetItemIndex) {
      console.log('[Drag] reorderUngroupedTabInItems: No-Op，分頁已經在目標位置');
      return;
    }
    
    if (!shouldMove && draggedItemIndex === targetItemIndex - 1 && insertPosition === 'before') {
      console.log('[Drag] reorderUngroupedTabInItems: No-Op，分頁已經在正確位置');
      return;
    }
    if (!shouldMove && draggedItemIndex === targetItemIndex + 1 && insertPosition === 'after') {
      console.log('[Drag] reorderUngroupedTabInItems: No-Op，分頁已經在正確位置');
      return;
    }
    
    // 從原位置移除
    targetList.items.splice(draggedItemIndex, 1);
    
    // 重新查找目標位置（因為已經移除了 draggedItem，索引可能改變）
    // 使用動態查找，不依賴索引
    const updatedTargetItemResult = findItemByTabUrl(targetList, targetTabUrl);
    if (!updatedTargetItemResult) {
      // 如果找不到目標（不應該發生），插入到最後
      console.warn('[Drag] reorderUngroupedTabInItems: 移除後找不到目標分頁，插入到最後');
      targetList.items.push(draggedItem);
      return;
    }
    
    const { itemIndex: updatedTargetItemIndex } = updatedTargetItemResult;
    
    // 根據插入位置決定最終索引
    if (insertPosition === 'before') {
      // 插入到目標之前
      insertItemAtPosition(targetList.items, updatedTargetItemIndex, draggedItem, 'before');
    } else {
      // 插入到目標之後
      insertItemAtPosition(targetList.items, updatedTargetItemIndex, draggedItem, 'after');
    }
  }
  
  // 保存變更
  try {
    await persistItemsOrder(listId, targetList.items);
    // 重新載入清單以更新 UI
    await fetchAllLists();
    showToast('已重新排序', 'success');
  } catch (error) {
    console.error('[Drag] reorderUngroupedTabInItems: 無法保存排序', error);
    throw error;
  }
}

/**
 * 處理分頁拖曳進群組
 * @param {string} listId - 清單 ID
 * @param {string} draggedTabUrl - 被拖曳的分頁 URL
 * @param {string} targetGroupId - 目標群組 ID
 * @param {string} targetTabUrl - 目標分頁 URL（可選，如果是空群組則為 null）
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 * @param {string} sourceListId - 來源清單 ID（可選，用於跨清單拖曳）
 * @param {Object} sourceLocation - 來源位置（可選）
 */
async function moveTabToGroup(listId, draggedTabUrl, targetGroupId, targetTabUrl, insertPosition, sourceListId = null, sourceLocation = null) {
  // 獲取目標清單
  const targetList = allLists.find(l => l.id === listId);
  if (!targetList) {
    console.error('[Drag] moveTabToGroup: 找不到目標清單', listId);
    return;
  }
  
  // 確保 items 陣列存在
  if (!targetList.items || !Array.isArray(targetList.items)) {
    console.error('[Drag] moveTabToGroup: 目標清單沒有 items 陣列', listId);
    return;
  }
  
  // 找到包含被拖曳 tab 的 ungroup item
  const draggedItemResult = findItemByTabUrl(targetList, draggedTabUrl);
  if (!draggedItemResult) {
    // 如果是跨清單拖曳，可能找不到，需要從來源清單獲取
    if (sourceListId && sourceListId !== listId) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
        const sourceItemResult = findItemByTabUrl(sourceList, draggedTabUrl);
        if (sourceItemResult && sourceItemResult.item.type === 'ungroup' && sourceItemResult.item.tabs.length > 0) {
          // 從來源清單移除
          sourceList.items.splice(sourceItemResult.itemIndex, 1);
          // 保存來源清單
          try {
            await persistItemsOrder(sourceListId, sourceList.items);
          } catch (error) {
            console.error('[Drag] moveTabToGroup: 無法保存來源清單', error);
          }
          
          // 提取 tab
          const tab = sourceItemResult.item.tabs[0];
          
          // 找到目標群組 item
          const targetGroupItemResult = findItemById(targetList, targetGroupId);
          if (!targetGroupItemResult) {
            console.error('[Drag] moveTabToGroup: 找不到目標群組', targetGroupId);
            return;
          }
          
          const targetGroupItem = targetGroupItemResult.item;
          if (targetGroupItem.type !== 'group') {
            console.error('[Drag] moveTabToGroup: 目標 item 不是群組類型', targetGroupItem);
            return;
          }
          
          // 確保 tabs 陣列存在
          if (!targetGroupItem.tabs || !Array.isArray(targetGroupItem.tabs)) {
            targetGroupItem.tabs = [];
          }
          
          // 如果目標是空群組（沒有 targetTabUrl），直接插入到開頭
          if (!targetTabUrl || targetGroupItem.tabs.length === 0) {
            targetGroupItem.tabs.unshift(tab);
          } else {
            // 找到目標 tab 在群組中的位置
            const targetTabResult = findTabInGroup(targetGroupItem, targetTabUrl);
            if (!targetTabResult) {
              console.error('[Drag] moveTabToGroup: 找不到目標分頁', targetTabUrl);
              // 如果找不到目標，插入到最後
              targetGroupItem.tabs.push(tab);
            } else {
              const { tabIndex: targetTabIndex } = targetTabResult;
              
              // 根據插入位置決定最終索引
              if (insertPosition === 'before') {
                // 插入到目標之前
                insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, tab, 'before');
              } else {
                // 插入到目標之後
                insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, tab, 'after');
              }
            }
          }
          
          // 保存變更
          try {
            await persistItemsOrder(listId, targetList.items);
            // 重新載入清單以更新 UI
            await fetchAllLists();
            // 在重新載入後顯示 toast，避免被清除
            showToast('已重新排序', 'success');
          } catch (error) {
            console.error('[Drag] moveTabToGroup: 無法保存排序', error);
            throw error;
          }
          
        return;
        }
      }
    }
    
    console.error('[Drag] moveTabToGroup: 找不到被拖曳的分頁', draggedTabUrl);
    return;
  }
  
  const { itemIndex: draggedItemIndex, item: draggedItem } = draggedItemResult;
  
  // 確保是 ungroup item
  if (draggedItem.type !== 'ungroup') {
    console.error('[Drag] moveTabToGroup: 被拖曳的 item 不是 ungroup 類型', draggedItem);
    return;
  }
  
  // 提取 tab
  if (!draggedItem.tabs || draggedItem.tabs.length === 0) {
    console.error('[Drag] moveTabToGroup: ungroup item 沒有 tab', draggedItem);
    return;
  }
  
  const tab = draggedItem.tabs[0];
  
  // 如果是跨清單拖曳，需要從來源清單移除
  if (sourceListId && sourceListId !== listId) {
      const sourceList = allLists.find(l => l.id === sourceListId);
    if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
      const sourceItemResult = findItemByTabUrl(sourceList, draggedTabUrl);
      if (sourceItemResult) {
        // 從來源清單移除
        sourceList.items.splice(sourceItemResult.itemIndex, 1);
        // 保存來源清單
        try {
          await persistItemsOrder(sourceListId, sourceList.items);
        } catch (error) {
          console.error('[Drag] moveTabToGroup: 無法保存來源清單', error);
        }
      }
    }
  }
  
  // 從 items 中移除該 ungroup item
  targetList.items.splice(draggedItemIndex, 1);
  
  // 找到目標群組 item
  const targetGroupItemResult = findItemById(targetList, targetGroupId);
  if (!targetGroupItemResult) {
    console.error('[Drag] moveTabToGroup: 找不到目標群組', targetGroupId);
    return;
  }
  
  const targetGroupItem = targetGroupItemResult.item;
  if (targetGroupItem.type !== 'group') {
    console.error('[Drag] moveTabToGroup: 目標 item 不是群組類型', targetGroupItem);
    return;
  }
  
  // 確保 tabs 陣列存在
  if (!targetGroupItem.tabs || !Array.isArray(targetGroupItem.tabs)) {
    targetGroupItem.tabs = [];
  }
  
  // 如果目標是空群組（沒有 targetTabUrl），直接插入到開頭
  if (!targetTabUrl || targetGroupItem.tabs.length === 0) {
    targetGroupItem.tabs.unshift(tab);
  } else {
    // 找到目標 tab 在群組中的位置
    const targetTabResult = findTabInGroup(targetGroupItem, targetTabUrl);
    if (!targetTabResult) {
      console.error('[Drag] moveTabToGroup: 找不到目標分頁', targetTabUrl);
      // 如果找不到目標，插入到最後
      targetGroupItem.tabs.push(tab);
    } else {
      const { tabIndex: targetTabIndex } = targetTabResult;
      
      // 根據插入位置決定最終索引
      if (insertPosition === 'before') {
        // 插入到目標之前
        insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, tab, 'before');
      } else {
        // 插入到目標之後
        insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, tab, 'after');
      }
    }
  }
  
  // 保存變更
  try {
    await persistItemsOrder(listId, targetList.items);
    // 重新載入清單以更新 UI
    await fetchAllLists();
    // 在重新載入後顯示 toast，避免被清除
    showToast('已重新排序', 'success');
  } catch (error) {
    console.error('[Drag] moveTabToGroup: 無法保存排序', error);
    throw error;
  }
}

/**
 * 處理同群組內分頁拖曳排序
 * @param {string} listId - 清單 ID
 * @param {string} groupId - 群組 ID
 * @param {string} draggedTabUrl - 被拖曳的分頁 URL
 * @param {string} targetTabUrl - 目標分頁 URL
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 * @param {Object} sourceLocation - 來源位置（可選）
 */
async function reorderTabInGroup(listId, groupId, draggedTabUrl, targetTabUrl, insertPosition, sourceLocation = null) {
  // 獲取目標清單
  const list = allLists.find(l => l.id === listId);
  if (!list) {
    console.error('[Drag] reorderTabInGroup: 找不到清單', listId);
    return;
  }

  // 確保 items 陣列存在
  if (!list.items || !Array.isArray(list.items)) {
    console.error('[Drag] reorderTabInGroup: 清單沒有 items 陣列', listId);
    return;
  }
  
  // 找到群組 item
  const groupItemResult = findItemById(list, groupId);
  if (!groupItemResult) {
    console.error('[Drag] reorderTabInGroup: 找不到群組', groupId);
    return;
  }
  
  const groupItem = groupItemResult.item;
  if (groupItem.type !== 'group') {
    console.error('[Drag] reorderTabInGroup: item 不是群組類型', groupItem);
    return;
  }
  
  // 確保 tabs 陣列存在
  if (!groupItem.tabs || !Array.isArray(groupItem.tabs)) {
    console.error('[Drag] reorderTabInGroup: 群組沒有 tabs 陣列', groupId);
    return;
  }
  
  // 找到被拖曳的 tab
  const draggedTabResult = findTabInGroup(groupItem, draggedTabUrl);
  if (!draggedTabResult) {
    console.error('[Drag] reorderTabInGroup: 找不到被拖曳的分頁', draggedTabUrl);
    return;
  }
  
  const { tabIndex: draggedTabIndex, tab: draggedTab } = draggedTabResult;
  
  // No-Op 檢查：如果位置沒有改變，直接返回
  const targetTabResult = findTabInGroup(groupItem, targetTabUrl);
  if (!targetTabResult) {
    console.error('[Drag] reorderTabInGroup: 找不到目標分頁', targetTabUrl);
    return;
  }
  
  const { tabIndex: targetTabIndex } = targetTabResult;
  
  // 計算預期的目標索引
  let expectedIndex = targetTabIndex;
  if (insertPosition === 'after') {
    expectedIndex = targetTabIndex + 1;
  }
  
  // 如果被拖曳的 tab 在目標位置之前，移除後目標索引會減 1
  if (draggedTabIndex < targetTabIndex) {
    if (insertPosition === 'after') {
      expectedIndex = targetTabIndex; // 移除後，目標索引不變
          } else {
      expectedIndex = targetTabIndex - 1; // 移除後，目標索引減 1
    }
  }
  
  // 如果位置沒有改變，直接返回
  if (draggedTabIndex === expectedIndex || (draggedTabIndex === targetTabIndex && insertPosition === 'before')) {
    return; // No-Op
  }
  
  // 從 tabs 陣列中移除被拖曳的 tab
  groupItem.tabs.splice(draggedTabIndex, 1);
  
  // 重新查找目標 tab 的位置（因為移除後索引可能改變）
  const newTargetTabResult = findTabInGroup(groupItem, targetTabUrl);
  if (!newTargetTabResult) {
    console.error('[Drag] reorderTabInGroup: 移除後找不到目標分頁', targetTabUrl);
    // 如果找不到目標，插入到最後
    groupItem.tabs.push(draggedTab);
  } else {
    const { tabIndex: newTargetTabIndex } = newTargetTabResult;
    
    // 根據插入位置插入
    insertTabAtPosition(groupItem.tabs, newTargetTabIndex, draggedTab, insertPosition);
  }
  
  // 保存變更
  try {
    await persistItemsOrder(listId, list.items);
    // 重新載入清單以更新 UI
    await fetchAllLists();
    // 在重新載入後顯示 toast，避免被清除
    showToast('已重新排序', 'success');
  } catch (error) {
    console.error('[Drag] reorderTabInGroup: 無法保存排序', error);
    throw error;
  }
}

/**
 * 處理跨群組分頁拖曳
 * @param {string} listId - 清單 ID
 * @param {string} draggedTabUrl - 被拖曳的分頁 URL
 * @param {string} sourceGroupId - 來源群組 ID
 * @param {string} targetGroupId - 目標群組 ID
 * @param {string} targetTabUrl - 目標分頁 URL（可選，如果是空群組則為 null）
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 * @param {string} sourceListId - 來源清單 ID（可選，用於跨清單拖曳）
 * @param {Object} sourceLocation - 來源位置（可選）
 */
async function moveTabBetweenGroups(listId, draggedTabUrl, sourceGroupId, targetGroupId, targetTabUrl, insertPosition, sourceListId = null, sourceLocation = null) {
  // 獲取目標清單
  const targetList = allLists.find(l => l.id === listId);
  if (!targetList) {
    console.error('[Drag] moveTabBetweenGroups: 找不到目標清單', listId);
    return;
  }
  
  // 確保 items 陣列存在
  if (!targetList.items || !Array.isArray(targetList.items)) {
    console.error('[Drag] moveTabBetweenGroups: 目標清單沒有 items 陣列', listId);
    return;
  }
  
  // 找到來源群組 item
  const sourceGroupItemResult = findItemById(targetList, sourceGroupId);
  if (!sourceGroupItemResult) {
    // 如果是跨清單拖曳，從來源清單獲取
    if (sourceListId && sourceListId !== listId) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
        const sourceItemResult = findItemById(sourceList, sourceGroupId);
        if (sourceItemResult && sourceItemResult.item.type === 'group') {
          const sourceGroupItem = sourceItemResult.item;
          
          // 找到被拖曳的 tab
          const draggedTabResult = findTabInGroup(sourceGroupItem, draggedTabUrl);
          if (!draggedTabResult) {
            console.error('[Drag] moveTabBetweenGroups: 找不到被拖曳的分頁', draggedTabUrl);
            return;
          }
          
          const { tabIndex: draggedTabIndex, tab: draggedTab } = draggedTabResult;
          
          // 從來源群組移除 tab
          sourceGroupItem.tabs.splice(draggedTabIndex, 1);
          
          // 保存來源清單
          try {
            await persistItemsOrder(sourceListId, sourceList.items);
          } catch (error) {
            console.error('[Drag] moveTabBetweenGroups: 無法保存來源清單', error);
          }
          
          // 找到目標群組 item
          const targetGroupItemResult = findItemById(targetList, targetGroupId);
          if (!targetGroupItemResult) {
            console.error('[Drag] moveTabBetweenGroups: 找不到目標群組', targetGroupId);
            return;
          }
          
          const targetGroupItem = targetGroupItemResult.item;
          if (targetGroupItem.type !== 'group') {
            console.error('[Drag] moveTabBetweenGroups: 目標 item 不是群組類型', targetGroupItem);
            return;
          }
          
          // 確保 tabs 陣列存在
          if (!targetGroupItem.tabs || !Array.isArray(targetGroupItem.tabs)) {
            targetGroupItem.tabs = [];
          }
          
          // 如果目標是空群組（沒有 targetTabUrl），直接插入到開頭
          if (!targetTabUrl || targetGroupItem.tabs.length === 0) {
            targetGroupItem.tabs.unshift(draggedTab);
          } else {
            // 找到目標 tab 在群組中的位置
            const targetTabResult = findTabInGroup(targetGroupItem, targetTabUrl);
            if (!targetTabResult) {
              console.error('[Drag] moveTabBetweenGroups: 找不到目標分頁', targetTabUrl);
              // 如果找不到目標，插入到最後
              targetGroupItem.tabs.push(draggedTab);
            } else {
              const { tabIndex: targetTabIndex } = targetTabResult;
              
              // 根據插入位置決定最終索引
              if (insertPosition === 'before') {
                // 插入到目標之前
                insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, draggedTab, 'before');
              } else {
                // 插入到目標之後
                insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, draggedTab, 'after');
              }
            }
          }
          
          // 保存變更
          try {
            await persistItemsOrder(listId, targetList.items);
            // 重新載入清單以更新 UI
            await fetchAllLists();
            showToast('已重新排序', 'success');
          } catch (error) {
            console.error('[Drag] moveTabBetweenGroups: 無法保存排序', error);
            throw error;
          }
          
          return;
        }
      }
    }
    
    console.error('[Drag] moveTabBetweenGroups: 找不到來源群組', sourceGroupId);
    return;
  }
  
  const sourceGroupItem = sourceGroupItemResult.item;
  if (sourceGroupItem.type !== 'group') {
    console.error('[Drag] moveTabBetweenGroups: 來源 item 不是群組類型', sourceGroupItem);
    return;
  }
  
  // 找到被拖曳的 tab
  const draggedTabResult = findTabInGroup(sourceGroupItem, draggedTabUrl);
  if (!draggedTabResult) {
    console.error('[Drag] moveTabBetweenGroups: 找不到被拖曳的分頁', draggedTabUrl);
    return;
  }
  
  const { tabIndex: draggedTabIndex, tab: draggedTab } = draggedTabResult;
  
  // 從來源群組移除 tab
  sourceGroupItem.tabs.splice(draggedTabIndex, 1);
  
  // 如果是跨清單拖曳，需要保存來源清單
  if (sourceListId && sourceListId !== listId) {
      const sourceList = allLists.find(l => l.id === sourceListId);
    if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
      try {
        await persistItemsOrder(sourceListId, sourceList.items);
      } catch (error) {
        console.error('[Drag] moveTabBetweenGroups: 無法保存來源清單', error);
      }
    }
  }
  
  // 找到目標群組 item
  const targetGroupItemResult = findItemById(targetList, targetGroupId);
  if (!targetGroupItemResult) {
    console.error('[Drag] moveTabBetweenGroups: 找不到目標群組', targetGroupId);
    return;
  }
  
  const targetGroupItem = targetGroupItemResult.item;
  if (targetGroupItem.type !== 'group') {
    console.error('[Drag] moveTabBetweenGroups: 目標 item 不是群組類型', targetGroupItem);
        return;
      }
      
  // 確保 tabs 陣列存在
  if (!targetGroupItem.tabs || !Array.isArray(targetGroupItem.tabs)) {
    targetGroupItem.tabs = [];
  }
  
  // 如果目標是空群組（沒有 targetTabUrl），直接插入到開頭
  if (!targetTabUrl || targetGroupItem.tabs.length === 0) {
    targetGroupItem.tabs.unshift(draggedTab);
  } else {
    // 找到目標 tab 在群組中的位置
    const targetTabResult = findTabInGroup(targetGroupItem, targetTabUrl);
    if (!targetTabResult) {
      console.error('[Drag] moveTabBetweenGroups: 找不到目標分頁', targetTabUrl);
      // 如果找不到目標，插入到最後
      targetGroupItem.tabs.push(draggedTab);
    } else {
      const { tabIndex: targetTabIndex } = targetTabResult;
      
      // 根據插入位置決定最終索引
      if (insertPosition === 'before') {
        // 插入到目標之前
        insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, draggedTab, 'before');
      } else {
        // 插入到目標之後
        insertTabAtPosition(targetGroupItem.tabs, targetTabIndex, draggedTab, 'after');
      }
    }
  }
  
  // 保存變更
  try {
    await persistItemsOrder(listId, targetList.items);
    // 重新載入清單以更新 UI
    await fetchAllLists();
    showToast('已重新排序', 'success');
  } catch (error) {
    console.error('[Drag] moveTabBetweenGroups: 無法保存排序', error);
    throw error;
  }
}

/**
 * 處理群組內分頁拖曳到未分組區域
 * @param {string} listId - 清單 ID
 * @param {string} draggedTabUrl - 被拖曳的分頁 URL
 * @param {string} sourceGroupId - 來源群組 ID
 * @param {string} targetTabUrl - 目標分頁 URL（null 表示插入到最後或相對於群組）
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 * @param {string} sourceListId - 來源清單 ID（可選，用於跨清單拖曳）
 * @param {Object} sourceLocation - 來源位置（可選）
 * @param {string} targetGroupId - 目標群組 ID（可選，當 targetTabUrl 為 null 時，用於相對於群組插入）
 */
async function moveTabFromGroupToUngrouped(listId, draggedTabUrl, sourceGroupId, targetTabUrl, insertPosition, sourceListId = null, sourceLocation = null, targetGroupId = null) {
  // 獲取目標清單
  const targetList = allLists.find(l => l.id === listId);
  if (!targetList) {
    console.error('[Drag] moveTabFromGroupToUngrouped: 找不到目標清單', listId);
    return;
  }
  
  // 確保 items 陣列存在
  if (!targetList.items || !Array.isArray(targetList.items)) {
    console.error('[Drag] moveTabFromGroupToUngrouped: 目標清單沒有 items 陣列', listId);
    return;
  }
  
  // 找到來源群組 item
  const sourceGroupItemResult = findItemById(targetList, sourceGroupId);
  if (!sourceGroupItemResult) {
    // 如果是跨清單拖曳，從來源清單獲取
    if (sourceListId && sourceListId !== listId) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
        const sourceItemResult = findItemById(sourceList, sourceGroupId);
        if (sourceItemResult && sourceItemResult.item.type === 'group') {
          const sourceGroupItem = sourceItemResult.item;
          
          // 找到被拖曳的 tab
          const draggedTabResult = findTabInGroup(sourceGroupItem, draggedTabUrl);
          if (!draggedTabResult) {
            console.error('[Drag] moveTabFromGroupToUngrouped: 找不到被拖曳的分頁', draggedTabUrl);
            return;
          }
          
          const { tabIndex: draggedTabIndex, tab: draggedTab } = draggedTabResult;
          
          // 從來源群組移除 tab
          sourceGroupItem.tabs.splice(draggedTabIndex, 1);
          
          // 保存來源清單
          try {
            await persistItemsOrder(sourceListId, sourceList.items);
          } catch (error) {
            console.error('[Drag] moveTabFromGroupToUngrouped: 無法保存來源清單', error);
          }
          
          // 創建新的 ungroup item
          const newUngroupItem = {
            type: 'ungroup',
            id: generateId(), // 生成新的 ID
            pinned: false,
            tabs: [draggedTab]
          };
          
          // 如果沒有目標 tab URL
          if (!targetTabUrl) {
            // 如果有目標群組 ID，相對於群組插入
            if (targetGroupId) {
              const targetGroupItemResult = findItemById(targetList, targetGroupId);
              if (targetGroupItemResult) {
                const { itemIndex: targetGroupItemIndex } = targetGroupItemResult;
                // 根據插入位置插入到群組前後
                insertItemAtPosition(targetList.items, targetGroupItemIndex, newUngroupItem, insertPosition);
              } else {
                // 如果找不到群組，插入到最後
                targetList.items.push(newUngroupItem);
              }
            } else {
              // 沒有目標群組 ID，插入到最後
              targetList.items.push(newUngroupItem);
            }
          } else {
            // 找到目標 ungroup item
            const targetItemResult = findItemByTabUrl(targetList, targetTabUrl);
            if (!targetItemResult) {
              // 如果找不到目標，插入到最後
              targetList.items.push(newUngroupItem);
            } else {
              const { itemIndex: targetItemIndex } = targetItemResult;
              
              // 根據插入位置插入
              insertItemAtPosition(targetList.items, targetItemIndex, newUngroupItem, insertPosition);
            }
          }
          
          // 保存變更
          try {
            await persistItemsOrder(listId, targetList.items);
            // 重新載入清單以更新 UI
            await fetchAllLists();
            showToast('已重新排序', 'success');
          } catch (error) {
            console.error('[Drag] moveTabFromGroupToUngrouped: 無法保存排序', error);
            throw error;
          }
          
          return;
        }
      }
    }
    
    console.error('[Drag] moveTabFromGroupToUngrouped: 找不到來源群組', sourceGroupId);
    return;
  }
  
  const sourceGroupItem = sourceGroupItemResult.item;
  if (sourceGroupItem.type !== 'group') {
    console.error('[Drag] moveTabFromGroupToUngrouped: 來源 item 不是群組類型', sourceGroupItem);
    return;
  }
  
  // 找到被拖曳的 tab
  const draggedTabResult = findTabInGroup(sourceGroupItem, draggedTabUrl);
  if (!draggedTabResult) {
    console.error('[Drag] moveTabFromGroupToUngrouped: 找不到被拖曳的分頁', draggedTabUrl);
    return;
  }
  
  const { tabIndex: draggedTabIndex, tab: draggedTab } = draggedTabResult;
  
  // 從來源群組移除 tab
  sourceGroupItem.tabs.splice(draggedTabIndex, 1);
  
  // 如果是跨清單拖曳，需要保存來源清單
  if (sourceListId && sourceListId !== listId) {
    const sourceList = allLists.find(l => l.id === sourceListId);
    if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
      try {
        await persistItemsOrder(sourceListId, sourceList.items);
      } catch (error) {
        console.error('[Drag] moveTabFromGroupToUngrouped: 無法保存來源清單', error);
      }
    }
  }
  
  // 創建新的 ungroup item
  const newUngroupItem = {
    type: 'ungroup',
    id: generateId(), // 生成新的 ID
    pinned: false,
    tabs: [draggedTab]
  };
  
  // 如果沒有目標 tab URL
  if (!targetTabUrl) {
    // 如果有目標群組 ID，相對於群組插入
    if (targetGroupId) {
      const targetGroupItemResult = findItemById(targetList, targetGroupId);
      if (targetGroupItemResult) {
        const { itemIndex: targetGroupItemIndex } = targetGroupItemResult;
        // 根據插入位置插入到群組前後
        insertItemAtPosition(targetList.items, targetGroupItemIndex, newUngroupItem, insertPosition);
      } else {
        // 如果找不到群組，插入到最後
        targetList.items.push(newUngroupItem);
      }
    } else {
      // 沒有目標群組 ID，插入到最後
      targetList.items.push(newUngroupItem);
    }
  } else {
    // 找到目標 ungroup item
    const targetItemResult = findItemByTabUrl(targetList, targetTabUrl);
    if (!targetItemResult) {
      // 如果找不到目標，插入到最後
      targetList.items.push(newUngroupItem);
    } else {
      const { itemIndex: targetItemIndex } = targetItemResult;
      
      // 根據插入位置插入
      insertItemAtPosition(targetList.items, targetItemIndex, newUngroupItem, insertPosition);
    }
  }
  
  // 保存變更
  try {
    await persistItemsOrder(listId, targetList.items);
    // 重新載入清單以更新 UI
    await fetchAllLists();
    showToast('已重新排序', 'success');
  } catch (error) {
    console.error('[Drag] moveTabFromGroupToUngrouped: 無法保存排序', error);
    throw error;
  }
}

/**
 * 處理群組拖曳排序（向後兼容，內部使用 reorderItemInItems）
 * @param {string} listId - 清單 ID
 * @param {string} draggedGroupId - 被拖曳的群組 ID
 * @param {string} targetGroupId - 目標群組 ID（null 表示插入到最後）
 * @param {string} insertPosition - 插入位置（'before'/'after'）
 * @param {string} sourceListId - 來源清單 ID（可選，用於跨清單拖曳）
 * @param {Object} sourceLocation - 來源位置（可選）
 */
async function reorderGroupInItems(listId, draggedGroupId, targetGroupId, insertPosition, sourceListId = null, sourceLocation = null) {
  // 對於群組，id 就是 groupId，所以可以直接使用 reorderItemInItems
  return reorderItemInItems(listId, draggedGroupId, targetGroupId, insertPosition, sourceListId, sourceLocation);
}

/**
 * 處理 pointerup 事件（拖曳結束）
 * @param {number} pointerId - pointer ID
 * @param {PointerEvent} event - pointerup 事件
 */
function handlePointerUp(pointerId, event) {
  // 只處理對應的 pointer ID
  if (event.pointerId !== pointerId) return;

  if (pointerDragState.isActive && pointerDragState.hasMoved) {
    // 拖曳已啟動，需要執行 drop 邏輯
    endPointerDrag(event);
  } else {
    // 如果沒有真正拖曳，只是點擊
    cleanupPointerDrag();
  }
}

/**
 * 處理 pointercancel 事件（拖曳取消，例如來電中斷）
 * @param {number} pointerId - pointer ID
 * @param {PointerEvent} event - pointercancel 事件
 */
function handlePointerCancel(pointerId, event) {
  // 只處理對應的 pointer ID
  if (event.pointerId !== pointerId) return;
  
  cleanupPointerDrag();
}

/**
 * 結束拖曳並執行 drop 邏輯
 * @param {PointerEvent} event - pointerup 事件
 */
async function endPointerDrag(event) {
  if (!pointerDragState.isActive || !pointerDragState.sourceElement) {
    cleanupPointerDrag();
    return;
  }

  const { type: draggedType, sourceListId, sourceLocation, currentTarget, currentInsertType } = pointerDragState;
  
  // 獲取目標清單（目前只支援同清單內拖曳）
  const targetListId = sourceListId;
  const list = allLists.find(l => l.id === targetListId);
  
  if (!list) {
    console.error('[Drag] Target list not found:', targetListId);
    cleanupPointerDrag();
    return;
  }

  // 提取目標識別資訊（傳入 list 以便查找 itemId）
  const targetElement = pointerDragState.currentTarget;
  const insertType = pointerDragState.currentInsertType;
  const targetInfo = extractTargetInfo(targetElement, list);
  
  if (!targetInfo) {
    // 沒有目標，清理並返回
    console.log('[Drag] 沒有目標元素，取消拖曳');
    cleanupPointerDrag();
    return;
  }
  
  const { targetType, targetItemId, targetGroupId, targetTabUrl } = targetInfo;
  
  console.log('[Drag] 拖曳資訊:', {
    draggedType,
    targetListId,
    targetElement,
    targetType,
    targetGroupId,
    targetTabUrl,
    insertType,
    sourceListId,
    sourceLocation
  });
  
  // 獲取 draggedId 和 sourceGroupId（用於後續排序）
  let draggedId = null;
  let sourceGroupId = null;
  
  if (draggedType === 'tab') {
    // 優先從 sourceElement 的 data-tab-url 屬性獲取（最可靠）
    if (pointerDragState.sourceElement) {
      const tabUrl = pointerDragState.sourceElement.dataset.tabUrl;
      if (tabUrl) {
        draggedId = tabUrl;
      }
    }
    
    // 如果無法從 sourceElement 獲取，嘗試從 sourceLocation 獲取
    if (!draggedId && sourceLocation) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList) {
        const tabInfo = getTabByLocation(sourceList, sourceLocation);
        if (tabInfo?.tab) {
          draggedId = tabInfo.tab.url;
        }
      }
    }
    
    sourceGroupId = sourceLocation?.locationType === 'group' ? sourceLocation.groupId : null;
  } else if (draggedType === 'group') {
    draggedId = sourceLocation?.groupId || sourceLocation?.id;
    
    // 如果無法從 sourceLocation 獲取，嘗試從 sourceElement 的 data-group-id 屬性獲取
    if (!draggedId && pointerDragState.sourceElement) {
      draggedId = pointerDragState.sourceElement.dataset.groupId;
    }
  }
  
  if (!draggedId) {
    console.error('[Drag] Failed to get draggedId', {
      draggedType,
      sourceLocation,
      sourceElement: pointerDragState.sourceElement,
      sourceElementDataset: pointerDragState.sourceElement?.dataset
    });
    cleanupPointerDrag();
    return;
  }
  
  // 清理視覺元素（在執行 drop 之前清理，避免視覺延遲）
  cleanupPointerDrag();
  
  // 根據拖曳類型執行對應的排序邏輯
  try {
    if (draggedType === 'group') {
      // 群組拖曳排序：使用統一的 itemId
      // targetItemId 已經在 extractTargetInfo 中提取（無論目標是群組還是未分組分頁）
      await reorderItemInItems(
      targetListId,
        draggedId, // 對於群組，draggedId 就是 itemId
        targetItemId || null, // 目標 itemId（null 表示插入到最後）
        insertType,
        sourceListId,
        sourceLocation
      );
    } else if (draggedType === 'tab') {
      // 分頁拖曳排序
      // 檢查被拖曳的分頁是否為未分組分頁
      const isDraggedUngrouped = !sourceGroupId || sourceGroupId === 'ungrouped' || sourceGroupId === null;
      
      if (isDraggedUngrouped) {
        // 未分組分頁拖曳
        if (targetType === 'group-empty') {
          // 目標是空群組 drop target：將分頁移入群組
          await moveTabToGroup(
            targetListId,
            draggedId, // draggedTabUrl
            targetGroupId,
            null, // 空群組沒有 targetTabUrl
            insertType,
            sourceListId,
            sourceLocation
          );
        } else if (targetType === 'group') {
          // 目標是群組容器（.tab-group）：需要判斷是拖曳到群組前後還是移入群組
          // 檢查目標是否是 `.tab-group` 元素本身（不是群組內的分頁）
          const isGroupContainer = targetElement.classList?.contains('tab-group') || 
                                   targetElement.matches?.('.tab-group');
          
          if (isGroupContainer) {
            // 拖曳未分組分頁到群組容器：保持未分組，只改變順序
            // 需要找到被拖曳分頁所在的 ungroup item 的 id
            const draggedItemResult = findItemByTabUrl(list, draggedId);
            if (!draggedItemResult) {
              console.error('[Drag] 找不到被拖曳的未分組分頁', draggedId);
              return;
            }
            
            const draggedItemId = draggedItemResult.item.id;
            
            // 使用統一的 itemId 進行排序
            await reorderItemInItems(
              targetListId,
              draggedItemId, // ungroup item 的 id
              targetItemId || targetGroupId, // 目標群組的 itemId
              insertType,
              sourceListId,
              sourceLocation
            );
          } else {
            // 拖曳到群組內部（tabs container）：移入群組
            await moveTabToGroup(
              targetListId,
              draggedId, // draggedTabUrl
              targetGroupId,
              targetTabUrl || null,
              insertType,
              sourceListId,
              sourceLocation
            );
          }
        } else if (targetType === 'tab') {
          // 目標是 tab：需要判斷是拖曳進群組還是拖曳到未分組區域
          if (targetGroupId) {
            // tab 在群組中：將分頁移入該群組
            await moveTabToGroup(
              targetListId,
              draggedId, // draggedTabUrl
              targetGroupId,
              targetTabUrl,
              insertType,
              sourceListId,
              sourceLocation
            );
          } else {
            // tab 是未分組的：拖曳到未分組區域
            await reorderUngroupedTabInItems(
              targetListId,
              draggedId, // draggedTabUrl
              targetTabUrl,
              insertType,
              sourceListId,
              sourceLocation
            );
          }
        } else {
          // 沒有目標或目標類型未知：插入到最後（未分組區域）
          await reorderUngroupedTabInItems(
            targetListId,
            draggedId, // draggedTabUrl
            null, // 沒有目標 tab
            'after', // 插入到最後
            sourceListId,
            sourceLocation
          );
        }
      } else {
        // 群組內分頁拖曳
        if (targetType === 'group-empty') {
          // 目標是空群組 drop target：跨群組拖曳
          await moveTabBetweenGroups(
            targetListId,
            draggedId, // draggedTabUrl
            sourceGroupId,
            targetGroupId,
            null, // 空群組沒有 targetTabUrl
            insertType,
            sourceListId,
            sourceLocation
          );
        } else if (targetType === 'group') {
          // 目標是群組容器：需要判斷是移出群組還是跨群組拖曳
          // 檢查目標是否是 `.tab-group` 元素本身（不是群組內的分頁）
          const isGroupContainer = targetElement.classList?.contains('tab-group') || 
                                   targetElement.matches?.('.tab-group');
          
          if (isGroupContainer) {
            // 拖曳群組內分頁到群組容器：移出群組，創建 ungroup item
            // 不管 targetGroupId 是不是原本屬於的群組，都要移出群組
            // 將 ungroup item 插入到群組前後
            await moveTabFromGroupToUngrouped(
      targetListId,
              draggedId, // draggedTabUrl
              sourceGroupId,
              null, // 沒有目標 tab URL
              insertType, // 'before' 或 'after'，相對於群組
              sourceListId,
              sourceLocation,
              targetGroupId // 傳入目標群組 ID，用於定位插入位置
            );
          } else {
            // 跨群組拖曳：移入目標群組
            await moveTabBetweenGroups(
              targetListId,
              draggedId, // draggedTabUrl
      sourceGroupId,
      targetGroupId,
              targetTabUrl || null,
              insertType,
      sourceListId,
              sourceLocation
            );
          }
        } else if (targetType === 'tab') {
          // 目標是 tab：需要判斷是同群組內、跨群組還是拖曳到未分組區域
          if (targetGroupId) {
            // tab 在群組中
            if (sourceGroupId === targetGroupId) {
              // 同群組內拖曳
              await reorderTabInGroup(
                targetListId,
                sourceGroupId,
                draggedId, // draggedTabUrl
                targetTabUrl,
                insertType,
      sourceLocation
    );
  } else {
              // 跨群組拖曳
              await moveTabBetweenGroups(
      targetListId,
                draggedId, // draggedTabUrl
      sourceGroupId,
                targetGroupId,
                targetTabUrl,
                insertType,
      sourceListId,
      sourceLocation
    );
            }
          } else {
            // tab 是未分組的：拖曳到未分組區域
            await moveTabFromGroupToUngrouped(
              targetListId,
              draggedId, // draggedTabUrl
              sourceGroupId,
              targetTabUrl,
              insertType,
              sourceListId,
              sourceLocation
            );
          }
        } else {
          // 沒有目標或目標類型未知：拖曳到未分組區域（插入到最後）
          await moveTabFromGroupToUngrouped(
            targetListId,
            draggedId, // draggedTabUrl
            sourceGroupId,
            null, // 沒有目標 tab
            'after', // 插入到最後
            sourceListId,
            sourceLocation
          );
        }
      }
    }
  } catch (error) {
    console.error('[Drag] 執行拖曳排序時發生錯誤:', error);
    return;
  }
  
  // 階段3：自動釘選/取消釘選邏輯
  // 在排序完成後，根據目標位置自動調整釘選狀態
  try {
    await handleAutoPinOnDrag(list, draggedType, draggedId, sourceGroupId, targetInfo, insertType);
  } catch (error) {
    console.error('[Drag] 執行自動釘選邏輯時發生錯誤:', error);
  }
}

/**
 * 處理拖曳時的自動釘選/取消釘選邏輯
 * @param {Object} list - 清單對象
 * @param {string} draggedType - 拖曳類型（'group'/'tab'）
 * @param {string} draggedId - 被拖曳的 ID（群組 ID 或 tab URL）
 * @param {string} sourceGroupId - 來源群組 ID（如果是群組內分頁）
 * @param {Object} targetInfo - 目標資訊
 * @param {string} insertType - 插入位置（'before'/'after'）
 */
async function handleAutoPinOnDrag(list, draggedType, draggedId, sourceGroupId, targetInfo, insertType) {
  if (!list || !list.items || !Array.isArray(list.items)) {
        return;
      }
      
  const { targetType, targetItemId, targetGroupId } = targetInfo;
  
  // 只處理會影響 items 陣列順序的拖曳情況
  // 1. 群組拖曳：直接影響 item 順序
  // 2. 未分組分頁拖曳：影響 ungroup item 順序
  // 3. 群組內分頁拖曳：不影響 item 順序，不需要處理
  
  let draggedItemId = null;
  let targetItem = null;
  
  if (draggedType === 'group') {
    // 群組拖曳：draggedId 就是 itemId
    draggedItemId = draggedId;
    
    // 找到目標 item
    if (targetItemId) {
      const targetItemResult = findItemById(list, targetItemId);
      if (targetItemResult) {
        targetItem = targetItemResult.item;
      }
    }
  } else if (draggedType === 'tab') {
    // 分頁拖曳：需要判斷是否為未分組分頁
    const isDraggedUngrouped = !sourceGroupId || sourceGroupId === 'ungrouped' || sourceGroupId === null;
    
    if (!isDraggedUngrouped) {
      // 群組內分頁拖曳：不影響 item 順序，不需要處理
      return;
    }
    
    // 未分組分頁拖曳：找到對應的 ungroup item
    const draggedItemResult = findItemByTabUrl(list, draggedId);
    if (!draggedItemResult) {
      // 如果找不到，可能是因為分頁被移入群組了，不需要處理
      return;
    }
    
    draggedItemId = draggedItemResult.item.id;
    
    // 找到目標 item
    if (targetType === 'group' || targetType === 'tab') {
      // 如果目標是群組或 tab，需要找到對應的 item
      if (targetItemId) {
        const targetItemResult = findItemById(list, targetItemId);
        if (targetItemResult) {
          targetItem = targetItemResult.item;
        }
      } else if (targetGroupId) {
        // 如果目標是群組，但沒有 targetItemId，嘗試用 targetGroupId 查找
        const targetItemResult = findItemById(list, targetGroupId);
        if (targetItemResult) {
          targetItem = targetItemResult.item;
        }
      } else if (targetType === 'tab') {
        // 如果目標是未分組的 tab，找到對應的 ungroup item
        const targetTabUrl = targetInfo.targetTabUrl;
        if (targetTabUrl) {
          const targetItemResult = findItemByTabUrl(list, targetTabUrl);
          if (targetItemResult) {
            targetItem = targetItemResult.item;
          }
        }
      }
    }
  }
  
  // 如果找不到被拖曳的 item，不需要處理
  if (!draggedItemId) {
    return;
  }
  
  const draggedItemResult = findItemById(list, draggedItemId);
  if (!draggedItemResult) {
    return;
  }
  
  const draggedItem = draggedItemResult.item;
  
  // 如果沒有目標 item（拖曳到最後），根據最後一個 item 的狀態決定
  if (!targetItem) {
    // 如果 items 為空，不需要處理
    if (list.items.length === 0) {
      return;
    }
    
    // 找到最後一個 item
    const lastItem = list.items[list.items.length - 1];
    
    // 如果最後一個 item 是未釘選的，被拖曳的 item 應該取消釘選
    if (!lastItem.pinned && draggedItem.pinned) {
      // 只更新狀態，不重新排序
      draggedItem.pinned = false;
      
      // 如果是 ungroup item，同時更新 tab 的 pinned 狀態
      if (draggedItem.type === 'ungroup' && draggedItem.tabs.length > 0) {
        draggedItem.tabs[0].pinned = false;
      }
      
      // 保存變更（不重新排序，保持拖曳後的順序）
      await persistItemsOrder(list.id, list.items);
      await fetchAllLists();
    }
    return;
  }
  
  // 判斷目標 item 的釘選狀態
  const targetIsPinned = targetItem.pinned || false;
  
  // 判斷被拖曳的 item 應該的釘選狀態
  let shouldBePinned = draggedItem.pinned || false;
  
  if (targetIsPinned) {
    // 目標是已釘選的 item：自動釘選
    if (insertType === 'before') {
      // 拖曳到已釘選 item 前面：應該釘選
      shouldBePinned = true;
    } else if (insertType === 'after') {
      // 拖曳到已釘選 item 後面：需要檢查後面是否還有釘選 item
      const targetItemIndex = list.items.findIndex(item => item.id === targetItem.id);
      if (targetItemIndex !== -1) {
        // 檢查後面是否還有釘選 item
        let hasPinnedAfter = false;
        for (let i = targetItemIndex + 1; i < list.items.length; i++) {
          if (list.items[i].pinned) {
            hasPinnedAfter = true;
            break;
          }
        }
        
        if (hasPinnedAfter) {
          // 後面還有釘選 item：應該釘選
          shouldBePinned = true;
        } else {
          // 後面沒有釘選 item：這是已釘選區域和未釘選區域的邊界
          // 根據計畫，拖曳到最後一個已釘選 item 後面應該保持釘選
          shouldBePinned = true;
        }
      }
    }
  } else {
    // 目標是未釘選的 item：自動取消釘選
    if (insertType === 'before') {
      // 拖曳到未釘選 item 前面：需要檢查前面是否還有未釘選 item
      const targetItemIndex = list.items.findIndex(item => item.id === targetItem.id);
      if (targetItemIndex !== -1) {
        // 檢查前面是否還有未釘選 item
        let hasUnpinnedBefore = false;
        for (let i = targetItemIndex - 1; i >= 0; i--) {
          if (!list.items[i].pinned) {
            hasUnpinnedBefore = true;
            break;
          }
        }
        
        if (hasUnpinnedBefore || targetItemIndex === 0) {
          // 前面還有未釘選 item 或這是第一個 item：應該取消釘選
          shouldBePinned = false;
  } else {
          // 前面沒有未釘選 item（即目標是第一個未釘選 item）：應該取消釘選
          shouldBePinned = false;
        }
      }
    } else if (insertType === 'after') {
      // 拖曳到未釘選 item 後面：應該取消釘選
      shouldBePinned = false;
    }
  }
  
  // 如果釘選狀態需要改變，只更新狀態，不重新排序（順序由拖曳操作決定）
  if (shouldBePinned !== draggedItem.pinned) {
    // 更新 item 的 pinned 狀態
    draggedItem.pinned = shouldBePinned;
    
    // 如果是 ungroup item，同時更新 tab 的 pinned 狀態
    if (draggedItem.type === 'ungroup' && draggedItem.tabs.length > 0) {
      draggedItem.tabs[0].pinned = shouldBePinned;
    }
    
    // 保存變更（不重新排序，保持拖曳後的順序）
    await persistItemsOrder(list.id, list.items);
    await fetchAllLists();
  }
}

/**
 * 建立 drag preview（跟隨滑鼠的視覺預覽）
 */
function createDragPreview() {
  if (!pointerDragState.sourceElement) return null;

  const sourceElement = pointerDragState.sourceElement;
  const rect = sourceElement.getBoundingClientRect();
  const draggedType = pointerDragState.type;
  
  // 複製原始元素（深層複製，包含所有子元素）
  const preview = sourceElement.cloneNode(true);
  preview.classList.add('drag-preview');
  
  // 移除可能影響顯示的 class
  preview.classList.remove('dragging');
  
  // 獲取原始元素的邊框顏色（如果是群組）
  let borderColor = null;
  if (draggedType === 'group') {
    const computedStyle = window.getComputedStyle(sourceElement);
    borderColor = computedStyle.borderColor || computedStyle.getPropertyValue('border-color');
  }
  
  // 計算預覽寬度（如果是未分組分頁，需要排除容器的 padding）
  let previewWidth = rect.width;
  if (draggedType === 'tab') {
    // 檢查是否是未分組分頁（父容器是 .tabs-container.ungrouped-tabs）
    const parentContainer = sourceElement.parentElement;
    if (parentContainer && parentContainer.classList.contains('ungrouped-tabs')) {
      // 獲取容器的 padding
      const computedStyle = window.getComputedStyle(parentContainer);
      const paddingLeft = parseFloat(computedStyle.paddingLeft) || 0;
      const paddingRight = parseFloat(computedStyle.paddingRight) || 0;
      // preview 寬度應該包含容器的 padding（因為 li 的寬度已經減少了 padding）
      previewWidth = rect.width + paddingLeft + paddingRight;
    }
  }
  
  // 設定固定定位樣式（使用 !important 確保覆蓋其他樣式）
  let baseStyles = `
    position: fixed !important;
    left: ${rect.left}px !important;
    top: ${rect.top}px !important;
    width: ${previewWidth}px !important;
    height: ${rect.height}px !important;
    opacity: 0.8 !important;
    pointer-events: none !important;
    z-index: 10000 !important;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3) !important;
    border-radius: 4px !important;
    transition: none !important;
    will-change: transform !important;
    margin: 0 !important;
  `;
  
  // 如果是群組，保持原始邊框顏色
  if (draggedType === 'group' && borderColor) {
    baseStyles += `border-color: ${borderColor} !important;`;
  }
  
  preview.style.cssText = baseStyles;
  
  // 如果是分頁，移除左邊的黑點（list-style）
  if (draggedType === 'tab') {
    // 在 preview 元素本身設置（使用 setProperty 來確保 !important）
    preview.style.setProperty('list-style', 'none', 'important');
    preview.style.setProperty('list-style-type', 'none', 'important');
    
    // 確保所有子元素也沒有 list-style
    const allListItems = preview.querySelectorAll('li');
    allListItems.forEach(li => {
      li.style.setProperty('list-style', 'none', 'important');
      li.style.setProperty('list-style-type', 'none', 'important');
    });
    
    // 創建一個 style 元素來注入更強力的 CSS 規則（使用 ::marker 偽元素）
    const styleId = 'drag-preview-no-marker-style';
    let styleElement = document.getElementById(styleId);
    if (!styleElement) {
      styleElement = document.createElement('style');
      styleElement.id = styleId;
      styleElement.textContent = `
        .drag-preview,
        .drag-preview li {
          list-style: none !important;
          list-style-type: none !important;
        }
        .drag-preview li::marker {
          display: none !important;
          content: '' !important;
        }
      `;
      document.head.appendChild(styleElement);
    }
  }
  
  // 確保 preview 不會影響頁面布局
  preview.style.position = 'fixed';
  
  // 添加到 body（確保在最上層）
  document.body.appendChild(preview);
  
  return preview;
}

/**
 * 建立 placeholder（在原位置顯示插入位置指示器）
 */
function createPlaceholder() {
  if (!pointerDragState.sourceElement) return null;

  const sourceElement = pointerDragState.sourceElement;
  const rect = sourceElement.getBoundingClientRect();
  const computedStyle = window.getComputedStyle(sourceElement);
  const draggedType = pointerDragState.type;
  
  // 建立 placeholder 元素
  const placeholder = document.createElement('div');
  placeholder.classList.add('drag-placeholder');
  
  // 計算 placeholder 寬度：
  // - 拖曳分頁時：統一使用「群組內分頁」的寬度，避免未分組分頁略寬導致拖入群組時右側突出
  // - 拖曳群組時：使用群組卡片本身的寬度
  let placeholderWidth = rect.width;
  if (draggedType === 'tab') {
    // 優先方法：從群組寬度推算分頁寬度（即使群組收合也能正確計算）
    // 群組內分頁寬度 = 群組寬度 - 邊框(4px) - tabs-container padding(24px) = 群組寬度 - 28px
    const firstGroup = document.querySelector('.tab-group[data-drag-type="group"]');
    if (firstGroup) {
      const groupRect = firstGroup.getBoundingClientRect();
      // 計算分頁寬度：群組寬度 - 左邊框(2px) - 左padding(12px) - 右padding(12px) - 右邊框(2px)
      placeholderWidth = groupRect.width - 28;
    } else {
      // 如果沒有群組，嘗試從未分組容器推算
      // 未分組分頁寬度 = 容器寬度 - 左padding(14px) - 右padding(14px) = 容器寬度 - 28px
      const ungroupedContainer = document.querySelector('.tabs-container.ungrouped-tabs');
      if (ungroupedContainer) {
        const containerRect = ungroupedContainer.getBoundingClientRect();
        placeholderWidth = containerRect.width - 28;
      }
      // 如果還是找不到參考，使用當前分頁自身寬度（已設定為 rect.width）
    }
  }

  // 設定外層容器樣式（不負責寬高，只負責在版面中占位）
  // flex: 0 0 auto / align-self: flex-start 確保在 flex 容器中不會被撐高或壓扁
  placeholder.style.cssText = `
    margin: 0 !important;
    padding: 0 !important;
    box-sizing: border-box !important;
    display: block !important;
    align-self: flex-start !important;
    flex: 0 0 auto !important;
  `;

  // 內層實際顯示虛線框的元素，寬高完全由被拖曳元素決定
  const inner = document.createElement('div');
  inner.classList.add('drag-placeholder-inner');
  inner.style.cssText = `
    min-height: ${rect.height}px !important;
    height: ${rect.height}px !important;
    width: ${placeholderWidth}px !important;
  `;
  placeholder.appendChild(inner);

  // Debug：紀錄 placeholder 幾何與拖曳類型，協助觀察是否「看起來不同但程式認為一樣」
  try {
    console.log('[DragDebug] createPlaceholder', {
      draggedType,
      sourceTag: sourceElement.tagName,
      rectHeight: rect.height,
      rectWidth: rect.width,
      placeholderWidth,
      parentDisplay: computedStyle.display,
    });
    // 延遲量測實際渲染後的大小（含布局影響）
    setTimeout(() => {
      const innerRect = inner.getBoundingClientRect();
      const outerRect = placeholder.getBoundingClientRect();
      console.log('[DragDebug] placeholder rendered size', {
        innerHeight: innerRect.height,
        innerWidth: innerRect.width,
        innerLeft: innerRect.left,
        outerLeft: outerRect.left,
        parentClass: placeholder.parentElement && placeholder.parentElement.className,
      });
    }, 0);
  } catch (e) {
    // 忽略 debug 例外，不影響正常流程
  }
  
  // 複製 margin（保持間距）
  const marginTop = computedStyle.marginTop;
  const marginBottom = computedStyle.marginBottom;
  const marginLeft = computedStyle.marginLeft;
  const marginRight = computedStyle.marginRight;
  
  if (marginTop && marginTop !== '0px') placeholder.style.marginTop = marginTop;
  if (marginBottom && marginBottom !== '0px') placeholder.style.marginBottom = marginBottom;
  if (marginLeft && marginLeft !== '0px') placeholder.style.marginLeft = marginLeft;
  if (marginRight && marginRight !== '0px') placeholder.style.marginRight = marginRight;
  
  // 如果是列表項，需要保持列表項的顯示方式，但寬度由上方統一控制
  if (sourceElement.tagName === 'LI') {
    placeholder.style.display = 'list-item';
  } else {
    placeholder.style.display = computedStyle.display || 'block';
  }
  
  // 插入到原始元素的位置
  // 注意：原始元素會變透明但仍在 DOM 中，placeholder 放在它前面作為視覺指示
  // 這樣可以保持版面穩定，同時提供視覺回饋
  const parent = sourceElement.parentNode;
  if (parent) {
    parent.insertBefore(placeholder, sourceElement);
  } else {
    return null;
  }
  
  // 確保 placeholder 有最小高度（如果計算出的高度太小）
  const minVisibleHeight = 40; // 至少 40px 高度才能清楚看到
  if (rect.height < minVisibleHeight) {
    inner.style.minHeight = `${minVisibleHeight}px`;
    inner.style.height = `${minVisibleHeight}px`;
  }
  
  return placeholder;
}

/**
 * 禁止文字選取
 */
function disableTextSelection() {
  // 添加 CSS 類別來禁止文字選取
  document.body.classList.add('drag-no-select');
  
  // 添加全域事件監聽器來阻止文字選取
  globalSelectStartHandler = (e) => {
    e.preventDefault();
    return false;
  };
  document.addEventListener('selectstart', globalSelectStartHandler);
  
  // 也阻止 contextmenu（右鍵選單）中的選取行為
  document.addEventListener('contextmenu', globalSelectStartHandler);
}

/**
 * 恢復文字選取
 */
function enableTextSelection() {
  // 移除 CSS 類別
  document.body.classList.remove('drag-no-select');
  
  // 移除事件監聽器
  if (globalSelectStartHandler) {
    document.removeEventListener('selectstart', globalSelectStartHandler);
    document.removeEventListener('contextmenu', globalSelectStartHandler);
    globalSelectStartHandler = null;
  }
}

/**
 * 收合群組（如果拖曳的是群組，收合同清單內的所有群組）
 */
function collapseGroupIfNeeded() {
  if (pointerDragState.type !== 'group') return;
  
  const sourceElement = pointerDragState.sourceElement;
  const listId = pointerDragState.sourceListId;
  
  // 獲取源元素所在的清單容器
  const sourceContainer = getSourceListContainer();
  if (!sourceContainer) return;
  
  // 獲取清單內的所有群組元素
  const allGroups = sourceContainer.querySelectorAll('.tab-group[data-drag-type="group"]');
  
  // 記錄所有群組的原始收合狀態
  const originalStates = new Map();
  
  // 收合所有群組
  allGroups.forEach((groupElement) => {
    const groupId = groupElement.dataset.groupId;
    if (!groupId) return;
    
    const groupKey = `${listId}-${groupId}`;
    const tabsContainer = groupElement.querySelector('.tabs-container');
    if (!tabsContainer) return;
    
    // 記錄原始狀態
    const isCurrentlyCollapsed = collapsedGroups.has(groupKey);
    originalStates.set(groupKey, isCurrentlyCollapsed);
    
    // 如果群組是展開的，收合它
    if (!isCurrentlyCollapsed) {
      collapsedGroups.add(groupKey);
      tabsContainer.style.display = 'none';
      
      // 更新收合按鈕
      const toggleButton = groupElement.querySelector('.group-collapse-button');
      if (toggleButton) {
        toggleButton.textContent = '▶';
        toggleButton.title = '展開群組';
      }
    }
  });
  
  // 保存原始狀態
  pointerDragState.originalGroupCollapsedStates = originalStates;
}

/**
 * 恢復群組狀態（如果拖曳的是群組，恢復同清單內所有群組的狀態）
 */
function restoreGroupState() {
  if (pointerDragState.type !== 'group' || !pointerDragState.originalGroupCollapsedStates) return;
  
  const listId = pointerDragState.sourceListId;
  const originalStates = pointerDragState.originalGroupCollapsedStates;
  
  // 獲取源元素所在的清單容器
  const sourceContainer = getSourceListContainer();
  if (!sourceContainer) {
    // 如果找不到容器，嘗試使用 listId 查找
    const listSection = document.querySelector(`.list-section[data-list-id="${listId}"]`);
    if (!listSection) return;
    const container = listSection.querySelector('.groups-container');
    if (!container) return;
    restoreGroupsInContainer(container, listId, originalStates);
    return;
  }
  
  // 恢復所有群組的狀態
  restoreGroupsInContainer(sourceContainer, listId, originalStates);
  
  // 重置狀態
  pointerDragState.originalGroupCollapsedStates = null;
}

/**
 * 在指定容器內恢復所有群組的狀態
 * @param {HTMLElement} container - 清單容器
 * @param {string} listId - 清單 ID
 * @param {Map<string, boolean>} originalStates - 原始狀態 Map
 */
function restoreGroupsInContainer(container, listId, originalStates) {
  const allGroups = container.querySelectorAll('.tab-group[data-drag-type="group"]');
  
  allGroups.forEach((groupElement) => {
    const groupId = groupElement.dataset.groupId;
    if (!groupId) return;
    
    const groupKey = `${listId}-${groupId}`;
    const originalState = originalStates.get(groupKey);
    
    // 如果沒有記錄，跳過
    if (originalState === undefined) return;
    
    const tabsContainer = groupElement.querySelector('.tabs-container');
    if (!tabsContainer) return;
    
    // 恢復原始狀態
    if (originalState === false) {
      // 原本是展開的，恢復展開
      collapsedGroups.delete(groupKey);
      tabsContainer.style.display = '';
      
      // 更新收合按鈕
      const toggleButton = groupElement.querySelector('.group-collapse-button');
      if (toggleButton) {
        toggleButton.textContent = '▼';
        toggleButton.title = '收合群組';
      }
    } else if (originalState === true) {
      // 原本是收合的，保持收合
      collapsedGroups.add(groupKey);
      tabsContainer.style.display = 'none';
      
      // 更新收合按鈕
      const toggleButton = groupElement.querySelector('.group-collapse-button');
      if (toggleButton) {
        toggleButton.textContent = '▶';
        toggleButton.title = '展開群組';
      }
    }
  });
}

/**
 * 啟動拖曳（當移動超過閾值時）
 */
function startPointerDrag() {
  if (!pointerDragState.sourceElement) return;

  pointerDragState.isActive = true;
  
  // 禁止文字選取
  disableTextSelection();
  
  // 如果是群組，先收合
  collapseGroupIfNeeded();
  
  // 標記原始元素為拖曳中（半透明）
  pointerDragState.sourceElement.classList.add('dragging');
  pointerDragState.sourceElement.style.opacity = '0.3';
  
  // 建立 drag preview
  pointerDragState.previewElement = createDragPreview();
  
  // 建立 placeholder
  pointerDragState.placeholderElement = createPlaceholder();
  
  // 更新 preview 初始位置（考慮 offset）
  if (pointerDragState.previewElement) {
    updateDragPreviewPosition();
  }
}

/**
 * 清理拖曳狀態
 */
function cleanupPointerDrag() {
  // 停止自動捲動
  stopAutoScroll();
  
  // 恢復文字選取
  enableTextSelection();
  
  // 恢復群組狀態（如果拖曳的是群組）
  restoreGroupState();
  
  // 移除全域事件監聽器
  if (globalPointerMoveHandler) {
    document.removeEventListener('pointermove', globalPointerMoveHandler);
    globalPointerMoveHandler = null;
  }
  if (globalPointerUpHandler) {
    document.removeEventListener('pointerup', globalPointerUpHandler);
    globalPointerUpHandler = null;
  }
  if (globalPointerCancelHandler) {
    document.removeEventListener('pointercancel', globalPointerCancelHandler);
    globalPointerCancelHandler = null;
  }

  // 清理視覺元素
  if (pointerDragState.sourceElement) {
    pointerDragState.sourceElement.classList.remove('dragging');
    pointerDragState.sourceElement.style.opacity = ''; // 恢復原始透明度
    
    // 釋放 pointer capture
    if (pointerDragState.pointerId !== null) {
      try {
        if (pointerDragState.sourceElement.hasPointerCapture(pointerDragState.pointerId)) {
          pointerDragState.sourceElement.releasePointerCapture(pointerDragState.pointerId);
        }
      } catch (e) {
        // 忽略錯誤（可能 pointer 已經被釋放）
      }
    }
  }

  // 清理 drag preview
  if (pointerDragState.previewElement) {
    pointerDragState.previewElement.remove();
    pointerDragState.previewElement = null;
  }

  // 清理 placeholder
  if (pointerDragState.placeholderElement) {
    pointerDragState.placeholderElement.remove();
    pointerDragState.placeholderElement = null;
  }

  // 重置狀態
  pointerDragState = {
    isActive: false,
    type: null,
    sourceElement: null,
    sourceListId: null,
    sourceLocation: null,
    startPosition: { x: 0, y: 0 },
    currentPosition: { x: 0, y: 0 },
    offset: { x: 0, y: 0 },
    previewElement: null,
    placeholderElement: null,
    currentTarget: null,
    currentInsertIndex: null,
    currentInsertType: null,
    hasMoved: false,
    moveThreshold: 5,
    pointerId: null,
    originalGroupCollapsedStates: null,
    lastPlaceholderTarget: null,
    lastPlaceholderPosition: null,
    lastPlaceholderUpdateY: null
  };
}

// 保留舊的 HTML5 DnD 事件監聽器（暫時保留，待所有功能遷移完成後移除）
if (isPageView) {
  // 註解掉舊的 HTML5 DnD 事件監聽器
  // document.addEventListener('dragend', () => {
  //   clearDragVisuals();
  // });
  // document.addEventListener('dragover', (event) => {
  //   if (dragState) {
  //     autoScrollDuringDrag(event);
  //   }
  // }, { capture: true, passive: true });
}

document.addEventListener('click', (event) => {
  if (!event.target.closest('.open-list-control') && 
      !event.target.closest('.open-group-control') &&
      !event.target.closest('.group-color-select-container') &&
      !event.target.closest('.capture-controls')) {
    closeAllDropdowns();
  }
});
openFullPageButton?.addEventListener('click', openFullPageView);

function openFullPageView() {
  const pageUrl = chrome.runtime.getURL('page.html');
  chrome.tabs.create({ url: pageUrl });
}

function setupCaptureModeControls() {
  if (!captureButton) return;

  const wrapper = document.createElement('div');
  wrapper.className = 'capture-controls';

  const parent = captureButton.parentElement;
  if (parent) {
    parent.insertBefore(wrapper, captureButton);
  }
  wrapper.appendChild(captureButton);

  const labelSpan = document.createElement('span');
  labelSpan.className = 'capture-main-label';
  labelSpan.textContent = '建立新清單';

  const modeDisplay = document.createElement('span');
  modeDisplay.className = 'capture-mode-display';

  captureButton.textContent = '';
  captureButton.appendChild(labelSpan);
  captureButton.appendChild(modeDisplay);

  const optionsMenu = document.createElement('div');
  optionsMenu.className = 'capture-options';

  const options = [
    { key: 'close', label: '並關閉視窗' },
    { key: 'keep', label: '保留視窗' },
  ];

  const updateModeLabel = () => {
    const current = options.find((o) => o.key === captureMode);
    modeDisplay.textContent = current ? `${current.label} ▾` : '並關閉視窗 ▾';
  };

  const setSelectedOption = () => {
    options.forEach((option) => {
      const btn = optionsMenu.querySelector(`.capture-option[data-mode="${option.key}"]`);
      if (btn) {
        btn.dataset.active = option.key === captureMode ? 'true' : 'false';
      }
    });
  };

  const closeOptions = () => {
    optionsMenu.classList.remove('is-open');
    activeDropdowns.delete(optionsMenu);
  };

  const openOptions = () => {
    closeAllDropdowns();
    optionsMenu.classList.add('is-open');
    activeDropdowns.add(optionsMenu);
  };

  const toggleOptions = () => {
    if (optionsMenu.classList.contains('is-open')) {
      closeOptions();
    } else {
      openOptions();
    }
  };

  options.forEach((option) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'capture-option';
    btn.textContent = option.label;
    btn.dataset.mode = option.key;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      captureMode = option.key;
      updateModeLabel();
      setSelectedOption();
      closeOptions();
    });
    optionsMenu.appendChild(btn);
  });

  updateModeLabel();
  setSelectedOption();

  captureButton.addEventListener('click', (event) => {
    if (modeDisplay.contains(event.target)) {
      event.stopPropagation();
      toggleOptions();
      return;
    }
    closeOptions();
    createNewList();
  });

  optionsMenu.addEventListener('click', (event) => {
    event.stopPropagation();
  });

  wrapper.appendChild(optionsMenu);
}

// -----------------------------------------------------------------------------
// Drag & Drop Core Logic (Visual Order System)
// -----------------------------------------------------------------------------

/**
 * 從 items 陣列構建視覺順序
 * items 陣列的順序即為視覺順序
 * @param {Object} list - 清單對象
 * @returns {Array} 視覺順序陣列，每個元素為 { type: 'tab'|'group', data: ..., visualIndex: ... }
 */
function buildVisualOrder(list) {
  const items = list.items || [];
  const visualOrder = [];
  
  items.forEach((item, index) => {
    if (item.type === 'group') {
      // 群組：直接添加
      visualOrder.push({
        type: 'group',
        data: item,
        visualIndex: visualOrder.length
      });
    } else if (item.type === 'ungroup') {
      // 未分組分頁：展開 tabs（應該只有一個）
      item.tabs.forEach(tab => {
        visualOrder.push({
          type: 'tab',
          data: tab,
          visualIndex: visualOrder.length
        });
      });
    }
  });
  
  return visualOrder;
}

/**
 * 生成新的 ID（用於 ungroup item）
 * @returns {string} 新的 ID
 */
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/**
 * 根據視覺順序，重建 items 陣列
 * items 陣列的順序即為視覺順序
 * @param {Object} list - 清單對象
 * @param {Array} visualOrder - 視覺順序陣列
 */
function syncStateFromVisualOrder(list, visualOrder) {
  const items = [];

  visualOrder.forEach(unit => {
    if (unit.type === 'tab') {
      // 未分組分頁：創建 ungroup item
      // 嘗試從現有 items 中找到對應的 ungroup item（通過 URL 匹配）
      let existingItem = null;
      if (list.items) {
        existingItem = list.items.find(item => 
          item.type === 'ungroup' && item.tabs[0]?.url === unit.data.url
        );
      }
      
      items.push({
        type: 'ungroup',
        id: existingItem?.id || generateId(),
        pinned: Boolean(unit.data.pinned),
        tabs: [{
          title: unit.data.title || '',
          url: unit.data.url || '',
          note: unit.data.note || '',
          pinned: Boolean(unit.data.pinned)
        }]
      });
    } else if (unit.type === 'group') {
      // 群組：直接添加（已經是完整的 item）
      items.push(unit.data);
    }
  });
  
  list.items = items;
}

/**
 * 從來源清單移除被拖曳的單元（分頁或群組）
 * @param {string} sourceListId - 來源清單 ID
 * @param {string} draggedId - 被拖曳的 ID（分頁 URL 或群組 ID）
 * @param {string} draggedType - 'tab' 或 'group'
 * @param {string|null} sourceGroupId - 來源群組 ID（如果是群組內的分頁）
 * @returns {Object|null} 被移除的資料物件，或 null
 */
// ============================================================================
// 拖曳排序相關函數已移除，將根據新計畫重新實作
// ============================================================================

/**
 * [已移除] 核心重構邏輯：根據視覺索引重新排列單元
 * 將根據新計畫重新實作
 */
/**
 * [已移除] 核心重構邏輯：根據視覺索引重新排列單元
 * 將根據新計畫重新實作
 */
async function reorderUnitByVisualIndex(listId, draggedIdOrLocation, draggedType, targetVisualIndex, sourceGroupId = null, sourceListId = null, sourceLocation = null) {
  console.warn('[Reorder] reorderUnitByVisualIndex 已移除，等待重新實作');
  cleanupPointerDrag();
      return;
}

/**
 * [已移除] 處理分頁在群組內或群組之間的移動
 * 將根據新計畫重新實作
 */
async function moveTabWithinOrBetweenGroups(listId, draggedTabUrl, sourceGroupId, targetGroupId, targetTabIndex, sourceListId = null, sourceLocation = null) {
  console.warn('[MoveTab] moveTabWithinOrBetweenGroups 已移除，等待重新實作');
  cleanupPointerDrag();
    return;
}

// -----------------------------------------------------------------------------
// Drag Handlers
// -----------------------------------------------------------------------------

// ============================================================================
// 舊的 HTML5 Drag & Drop 函數已移除
// 現在使用 Pointer Events 系統（見上方）
// ============================================================================

// -----------------------------------------------------------------------------
// Specialized Drop Handlers
// -----------------------------------------------------------------------------


// -----------------------------------------------------------------------------
// Other Utilities
// -----------------------------------------------------------------------------

async function persistTabsOrder(listId, tabs) {
  try {
    await chrome.runtime.sendMessage({
      type: 'reorder-list-tabs',
      listId,
      tabs,
    });
  } catch (error) {
    console.error('更新分頁順序時發生錯誤:', error);
    throw error;
  }
}

/**
 * 獲取可滾動的容器元素
 * @returns {HTMLElement|null} - 可滾動的容器，優先返回 scroll container，否則返回 window
 */
function getScrollContainer() {
  // 優先查找 #tabList（主要的滾動容器）
  const tabList = document.getElementById('tabList');
  if (tabList) {
    const style = window.getComputedStyle(tabList);
    const overflowY = style.overflowY;
    // 檢查是否可滾動（overflow-y 為 auto 或 scroll，且內容高度大於容器高度）
    if ((overflowY === 'auto' || overflowY === 'scroll') && 
        tabList.scrollHeight > tabList.clientHeight) {
      return tabList;
    }
  }
  
  // 如果找不到，查找源元素所在的清單容器
  const sourceContainer = getSourceListContainer();
  if (sourceContainer) {
    // 檢查容器本身是否可滾動
    const style = window.getComputedStyle(sourceContainer);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && 
        sourceContainer.scrollHeight > sourceContainer.clientHeight) {
      return sourceContainer;
    }
    
    // 查找父元素中的可滾動容器
    let parent = sourceContainer.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const parentStyle = window.getComputedStyle(parent);
      const parentOverflowY = parentStyle.overflowY;
      if ((parentOverflowY === 'auto' || parentOverflowY === 'scroll') && 
          parent.scrollHeight > parent.clientHeight) {
        return parent;
      }
      parent = parent.parentElement;
    }
  }
  
  // 如果找不到，使用 window（檢查 window 是否可滾動）
  if (document.documentElement.scrollHeight > window.innerHeight) {
    return null; // null 表示使用 window
  }
  
  // 如果 window 也不可滾動，返回 null（不會觸發滾動）
  return null;
}

/**
 * 計算滾動速度（根據 pointer 與邊界距離）
 * @param {number} distanceFromEdge - 距離邊界的距離（像素）
 * @param {number} threshold - 觸發區域大小（像素）
 * @returns {number} - 滾動速度（像素/幀），負數表示向上，正數表示向下
 */
function calculateScrollSpeed(distanceFromEdge, threshold) {
  if (distanceFromEdge >= threshold) {
    return 0; // 不在觸發區域內
  }
  
  // 計算速度：距離邊界越近，速度越快
  // 使用平滑的加速曲線（ease-out）
  const ratio = distanceFromEdge / threshold; // 0 到 1 之間
  const normalizedRatio = 1 - ratio; // 反轉：0 = 在邊界，1 = 在觸發區域邊緣
  
  // 使用平方曲線實現平滑加速
  const speedRatio = normalizedRatio * normalizedRatio;
  
  // 計算速度：從最小速度到最大速度
  const speed = AUTO_SCROLL_MIN_SPEED + 
    (AUTO_SCROLL_MAX_SPEED - AUTO_SCROLL_MIN_SPEED) * speedRatio;
  
  return speed;
}

/**
 * 執行滾動動畫（使用 requestAnimationFrame 實現連續滾動）
 */
function performAutoScroll() {
  // 檢查是否應該停止滾動
  if (!pointerDragState.isActive) {
    stopAutoScroll();
    return;
  }
  
  // 如果速度為 0，停止滾動
  if (currentScrollSpeed === 0) {
    autoScrollAnimationFrame = null;
    return;
  }
  
  // 獲取滾動容器
  const scrollContainer = getScrollContainer();
  
  let canScroll = true;
  
  if (scrollContainer) {
    // 檢查是否到達邊界
    const maxScroll = scrollContainer.scrollHeight - scrollContainer.clientHeight;
    const currentScrollTop = scrollContainer.scrollTop;
    
    if (currentScrollSpeed < 0 && currentScrollTop <= 0) {
      // 已到達頂部，停止向上滾動
      canScroll = false;
    } else if (currentScrollSpeed > 0 && currentScrollTop >= maxScroll) {
      // 已到達底部，停止向下滾動
      canScroll = false;
    }
    
    // 執行滾動
    if (canScroll) {
      scrollContainer.scrollTop += currentScrollSpeed;
    } else {
      currentScrollSpeed = 0;
      autoScrollAnimationFrame = null;
      return;
    }
  } else {
    // 滾動 window
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const currentScrollY = window.scrollY;
    
    // 檢查是否到達邊界
    if (currentScrollSpeed < 0 && currentScrollY <= 0) {
      // 已到達頂部，停止向上滾動
      canScroll = false;
    } else if (currentScrollSpeed > 0 && currentScrollY >= maxScroll) {
      // 已到達底部，停止向下滾動
      canScroll = false;
    }
    
    // 執行滾動
    if (canScroll) {
      window.scrollBy(0, currentScrollSpeed);
    } else {
      currentScrollSpeed = 0;
      autoScrollAnimationFrame = null;
      return;
    }
  }
  
  // 繼續下一幀（只要拖曳還在進行且速度不為 0）
  if (pointerDragState.isActive && currentScrollSpeed !== 0) {
    autoScrollAnimationFrame = requestAnimationFrame(performAutoScroll);
  } else {
    autoScrollAnimationFrame = null;
  }
}

/**
 * 停止自動捲動
 */
function stopAutoScroll() {
  currentScrollSpeed = 0;
  if (autoScrollAnimationFrame !== null) {
    cancelAnimationFrame(autoScrollAnimationFrame);
    autoScrollAnimationFrame = null;
  }
}

/**
 * 自動捲動功能（當滑鼠接近 scroll container 邊緣時）
 * @param {PointerEvent} event - pointermove 事件
 */
function autoScrollDuringDrag(event) {
  if (!pointerDragState.isActive) {
    stopAutoScroll();
    return;
  }
  
  const { clientY } = event;
  const scrollContainer = getScrollContainer();
  
  let distanceFromTop, distanceFromBottom;
  
  if (scrollContainer) {
    // 計算容器在視窗中的位置
    const rect = scrollContainer.getBoundingClientRect();
    const containerTop = rect.top;
    const containerBottom = rect.bottom;
    
    // 計算 pointer 距離容器邊界的距離
    // 只考慮 pointer 在容器範圍內的情況
    if (clientY < containerTop) {
      distanceFromTop = 0; // pointer 在容器上方，視為在邊界
      distanceFromBottom = AUTO_SCROLL_THRESHOLD + 1; // 不在觸發區域
    } else if (clientY > containerBottom) {
      distanceFromTop = AUTO_SCROLL_THRESHOLD + 1; // 不在觸發區域
      distanceFromBottom = 0; // pointer 在容器下方，視為在邊界
    } else {
      distanceFromTop = clientY - containerTop;
      distanceFromBottom = containerBottom - clientY;
    }
  } else {
    // 使用 window
    distanceFromTop = clientY;
    distanceFromBottom = window.innerHeight - clientY;
  }
  
  // 計算滾動速度
  let scrollSpeed = 0;
  
  if (distanceFromTop < AUTO_SCROLL_THRESHOLD && distanceFromTop >= 0) {
    // 向上滾動：距離頂部越近，速度越快
    scrollSpeed = -calculateScrollSpeed(distanceFromTop, AUTO_SCROLL_THRESHOLD);
  } else if (distanceFromBottom < AUTO_SCROLL_THRESHOLD && distanceFromBottom >= 0) {
    // 向下滾動：距離底部越近，速度越快
    scrollSpeed = calculateScrollSpeed(distanceFromBottom, AUTO_SCROLL_THRESHOLD);
  }
  
  // 更新滾動速度（即使動畫正在運行也要更新，以實現動態速度調整）
  const previousSpeed = currentScrollSpeed;
  currentScrollSpeed = scrollSpeed;
  
  // 如果速度不為 0 且動畫尚未啟動，啟動動畫
  if (scrollSpeed !== 0) {
    if (autoScrollAnimationFrame === null) {
      // 啟動動畫
      performAutoScroll();
    }
    // 如果動畫正在運行，速度會在下一幀自動使用新的 currentScrollSpeed 值
  } else if (scrollSpeed === 0 && previousSpeed !== 0) {
    // 速度變為 0，停止動畫
    stopAutoScroll();
  }
}

async function togglePinForTab(listId, index, shouldPin) {
  const list = allLists.find((l) => l.id === listId);
  if (!list || !Array.isArray(list.tabs) || index < 0 || index >= list.tabs.length) {
    throw new Error('找不到要更新的分頁');
  }

  const tabs = list.tabs.map((tab, i) =>
    i === index ? { ...tab, pinned: shouldPin } : { ...tab }
  );
  const target = tabs[index];

  const pinned = [];
  const unpinned = [];

  tabs.forEach((tab) => {
    if (tab === target) {
      if (tab.pinned) {
        pinned.push(tab);
      } else {
        unpinned.unshift(tab);
      }
    } else if (tab.pinned) {
      pinned.push(tab);
    } else {
      unpinned.push(tab);
    }
  });

  const reorderedTabs = [...pinned, ...unpinned];
  list.tabs = reorderedTabs;
  await persistTabsOrder(listId, reorderedTabs);
  await fetchAllLists();
}

async function focusPageAndCloseOtherTabs() {
  const pageUrl = chrome.runtime.getURL('page.html');
  return new Promise((resolve) => {
    chrome.windows.getCurrent({ populate: true }, (win) => {
      const err = chrome.runtime.lastError;
      if (err || !win) {
        console.error('取得目前視窗失敗:', err);
        resolve();
        return;
      }

      const existingPageTab =
        win.tabs?.find((tab) => tab.url && tab.url.includes('page.html')) ?? null;

      const activateAndCloseOthers = (pageTab) => {
        chrome.tabs.update(pageTab.id, { active: true }, () => {
          const updateErr = chrome.runtime.lastError;
          if (updateErr) {
            console.error('切換到 page.html 失敗:', updateErr);
          }
          const idsToClose =
            win.tabs
              ?.filter((tab) => tab.id !== pageTab.id)
              .map((tab) => tab.id)
              .filter((id) => typeof id === 'number') ?? [];
          if (idsToClose.length) {
            chrome.tabs.remove(idsToClose, () => {
              const removeErr = chrome.runtime.lastError;
              if (removeErr) {
                console.error('關閉其他分頁失敗:', removeErr);
              }
              resolve();
            });
          } else {
            resolve();
          }
        });
      };

      if (existingPageTab) {
        activateAndCloseOthers(existingPageTab);
        return;
      }

      chrome.tabs.create({ windowId: win.id, url: pageUrl, active: true }, (tab) => {
        const createErr = chrome.runtime.lastError;
        if (createErr || !tab) {
          console.error('開啟 page.html 失敗:', createErr);
          resolve();
          return;
        }
        activateAndCloseOthers(tab);
      });
    });
  });
}

function createNoteRow(listId, tab) {
  const container = document.createElement('div');
  container.className = 'note-row';

  const noteText = document.createElement('div');
  noteText.className = 'tab-note';
  noteText.textContent = tab.note || '';

  if (!tab.note) {
    noteText.classList.add('tab-note--empty');
  }

  container.appendChild(noteText);
  return container;
}

function showNoteEditor(listId, tab, noteTextEl, titleEl = null, location = null) {
  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.note-editor-modal');
  if (existingModal) {
    existingModal.closest('.modal-overlay')?.remove();
  }

  // 如果沒有提供 titleEl，嘗試從 noteTextEl 的父元素找到
  if (!titleEl && noteTextEl) {
    const item = noteTextEl.closest('li');
    if (item) {
      titleEl = item.querySelector('.tab-title');
    }
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'note-editor-modal';

  // 標題行（標題和說明文字在同一行）
  const titleRow = document.createElement('div');
  titleRow.className = 'modal-title-row';
  titleRow.style.display = 'flex';
  titleRow.style.justifyContent = 'space-between';
  titleRow.style.alignItems = 'center';
  titleRow.style.marginBottom = '16px';
  
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '編輯分頁';
  title.style.margin = '0';
  titleRow.appendChild(title);

  // 說明文字
  const description = document.createElement('div');
  description.className = 'modal-description';
  description.textContent = `${tab.title || '未命名分頁'}`;
  description.style.margin = '0';
  description.style.padding = '4px 8px';
  description.style.background = '#eff6ff';
  description.style.borderRadius = '4px';
  description.style.fontSize = '0.9rem';
  description.style.color = '#1e40af';
  titleRow.appendChild(description);
  
  modal.appendChild(titleRow);

  // Tab 切換按鈕
  const tabsContainer = document.createElement('div');
  tabsContainer.className = 'tab-editor-tabs';

  const noteTab = document.createElement('button');
  noteTab.type = 'button';
  noteTab.className = 'tab-editor-tab active';
  noteTab.textContent = '備註';
  noteTab.dataset.tab = 'note';

  const titleTab = document.createElement('button');
  titleTab.type = 'button';
  titleTab.className = 'tab-editor-tab';
  titleTab.textContent = '分頁名稱';
  titleTab.dataset.tab = 'title';

  tabsContainer.appendChild(noteTab);
  tabsContainer.appendChild(titleTab);
  modal.appendChild(tabsContainer);

  // 備註內容區域
  const noteContent = document.createElement('div');
  noteContent.className = 'tab-editor-content active';
  noteContent.dataset.content = 'note';

  const noteInputContainer = document.createElement('div');
  noteInputContainer.className = 'note-editor-input-container';

  const noteTextarea = document.createElement('textarea');
  noteTextarea.rows = 5;
  noteTextarea.className = 'note-editor-input tab-editor-input textarea';
  noteTextarea.value = tab.note || '';
  noteTextarea.placeholder = '輸入備註內容...';
  noteInputContainer.appendChild(noteTextarea);
  noteContent.appendChild(noteInputContainer);

  // 分頁名稱內容區域
  const titleContent = document.createElement('div');
  titleContent.className = 'tab-editor-content';
  titleContent.dataset.content = 'title';

  const titleInputContainer = document.createElement('div');
  titleInputContainer.className = 'note-editor-input-container';

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'tab-editor-input';
  titleInput.value = tab.title || '';
  titleInput.placeholder = '輸入分頁名稱...';
  titleInputContainer.appendChild(titleInput);
  titleContent.appendChild(titleInputContainer);

  modal.appendChild(noteContent);
  modal.appendChild(titleContent);

  // Tab 切換邏輯
  let currentTab = 'note';
  const switchTab = (tabName) => {
    currentTab = tabName;
    // 更新 tab 按鈕狀態
    noteTab.classList.toggle('active', tabName === 'note');
    titleTab.classList.toggle('active', tabName === 'title');
    // 更新內容區域顯示
    noteContent.classList.toggle('active', tabName === 'note');
    titleContent.classList.toggle('active', tabName === 'title');
    // 聚焦到當前輸入框
    setTimeout(() => {
      if (tabName === 'note') {
        noteTextarea.focus();
        noteTextarea.setSelectionRange(noteTextarea.value.length, noteTextarea.value.length);
      } else {
        titleInput.focus();
        titleInput.setSelectionRange(titleInput.value.length, titleInput.value.length);
      }
    }, 50);
  };

  noteTab.addEventListener('click', () => switchTab('note'));
  titleTab.addEventListener('click', () => switchTab('title'));

  // 操作按鈕容器
  const actions = document.createElement('div');
  actions.className = 'modal-actions';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'modal-button modal-button-primary';
  confirmBtn.textContent = '確定';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'modal-button modal-button-cancel';
  cancelBtn.textContent = '取消';

  // 儲存原始值，用於取消時恢復
  const originalNote = tab.note || '';
  const originalTitle = tab.title || '';

  // 關閉彈出視窗的函數
  const closeModal = () => {
    overlay.remove();
    document.removeEventListener('keydown', handleEscKey);
  };

  confirmBtn.addEventListener('click', async () => {
    try {
      if (currentTab === 'note') {
        const newNote = noteTextarea.value.trim();
        await updateTabNote(listId, location, newNote);
      noteTextEl.textContent = newNote;
      if (newNote) {
        noteTextEl.classList.remove('tab-note--empty');
      } else {
        noteTextEl.classList.add('tab-note--empty');
      }
      } else {
        const newTitle = titleInput.value.trim();
        await updateTabTitle(listId, location, newTitle);
        // Note: titleEl will be updated automatically via renderAllLists() in updateTabTitle
      }
      closeModal();
    } catch (error) {
      console.error('更新失敗:', error);
      showStatus('無法更新', 'error');
    }
  });

  cancelBtn.addEventListener('click', () => {
    // 恢復原始值
    noteTextarea.value = originalNote;
    titleInput.value = originalTitle;
    closeModal();
  });

  actions.appendChild(confirmBtn);
  actions.appendChild(cancelBtn);
  modal.appendChild(actions);

  // 點擊遮罩層關閉
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      // 恢復原始值
      noteTextarea.value = originalNote;
      titleInput.value = originalTitle;
      closeModal();
    }
  });

  // ESC 鍵關閉
  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      // 恢復原始值
      noteTextarea.value = originalNote;
      titleInput.value = originalTitle;
      closeModal();
    }
  };
  document.addEventListener('keydown', handleEscKey);

  // 添加到頁面
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  // 自動聚焦到輸入框
  setTimeout(() => {
    noteTextarea.focus();
    noteTextarea.setSelectionRange(noteTextarea.value.length, noteTextarea.value.length);
  }, 100);
}

async function updateTabNote(listId, location, note) {
  const response = await chrome.runtime.sendMessage({
    type: 'update-tab-note',
    listId,
    location,
    note,
  });

  if (response?.status === 'ok') {
    allLists = response.allLists;
    currentListId = response.list?.id ?? currentListId;
    renderAllLists();
  } else if (response) {
    throw new Error(response.message || '更新備註失敗');
  }
}

async function updateTabTitle(listId, location, title) {
  const response = await chrome.runtime.sendMessage({
    type: 'update-tab-title',
    listId,
    location,
    title,
  });

  if (response?.status === 'ok') {
    allLists = response.allLists;
    currentListId = response.list?.id ?? currentListId;
    renderAllLists();
  } else if (response) {
    throw new Error(response.message || '更新分頁名稱失敗');
  }
}

async function toggleGroupPin(listId, groupId, shouldPin) {
  // 使用統一的釘選函數（直接在前端處理，不需要通過 background script）
  // 這樣可以保持一致性，並且減少消息傳遞
  await togglePinForItem(listId, groupId, shouldPin);
}

async function deleteGroup(listId, groupId) {
  const response = await chrome.runtime.sendMessage({
    type: 'delete-group',
    listId,
    groupId
  });

  if (response?.status === 'ok') {
    allLists = response.allLists;
    await fetchAllLists();
    showStatus('已刪除群組', 'success');
  } else {
    throw new Error(response?.message || '無法刪除群組');
  }
}

async function updateGroupName(listId, groupId, newName) {
  const response = await chrome.runtime.sendMessage({
    type: 'update-group-name',
    listId,
    groupId,
    newName
  });

  if (response?.status === 'ok') {
    allLists = response.allLists;
    await fetchAllLists();
  } else {
    throw new Error(response?.message || '無法更新群組名稱');
  }
}

async function updateGroupColor(listId, groupId, color) {
  const response = await chrome.runtime.sendMessage({
    type: 'update-group-color',
    listId,
    groupId,
    color
  });

  if (response?.status === 'ok') {
    allLists = response.allLists;
    await fetchAllLists();
  } else {
    throw new Error(response?.message || '無法更新群組顏色');
  }
}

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
  
  // 根據 item 類型和釘選狀態顯示不同的 toast 訊息
  const itemType = item.type === 'group' ? '群組' : '分頁';
  const action = shouldPin ? '已釘選' : '已取消釘選';
  showToast(`${itemType}${action}`, 'success');
}

/**
 * 處理「未分組頁面」的釘選/取消釘選
 * [向後兼容]：內部調用 togglePinForItem
 */
async function togglePinForUngroupedTab(listId, tabUrl, shouldPin) {
  const list = allLists.find((l) => l.id === listId);
  if (!list) throw new Error('找不到清單');

  // 確保 list.items 存在
  if (!list.items || !Array.isArray(list.items)) {
    list.items = [];
  }

  // 找到包含該 tab 的 ungroup item
  const itemResult = findItemByTabUrl(list, tabUrl);
  if (!itemResult) throw new Error('找不到分頁');
  
  const itemId = itemResult.item.id;
  
  // 使用統一的釘選函數
  await togglePinForItem(listId, itemId, shouldPin);
}

/**
 * 處理「群組內頁面」的釘選/取消釘選
 */
async function toggleTabPinInGroup(listId, groupId, tabUrl, shouldPin) {
  const list = allLists.find((l) => l.id === listId);
  if (!list || !list.groups) throw new Error('找不到清單');

  // 1. 找出群組
  const group = list.groups.find((g) => g.id === groupId);
  if (!group) throw new Error('找不到群組');

  // 2. 找出並更新目標分頁狀態
  const tabIndex = group.tabs.findIndex((t) => t.url === tabUrl);
  if (tabIndex === -1) throw new Error('找不到分頁');

  group.tabs[tabIndex].pinned = shouldPin;

  // 3. 重新排序：已釘選在前，未釘選在後
  const pinned = group.tabs.filter(t => t.pinned);
  const unpinned = group.tabs.filter(t => !t.pinned);
  
  group.tabs = [...pinned, ...unpinned];

  // 4. 儲存 (注意：必須同時傳入 ungroupedTabs 以免資料遺失)
  await persistGroupsOrder(listId, list.groups, list.ungroupedTabs || []);
  await fetchAllLists();
}

/**
 * 保存 items 順序（新結構）
 * @param {string} listId - 清單 ID
 * @param {Array} items - items 陣列
 */
async function persistItemsOrder(listId, items) {
  const response = await chrome.runtime.sendMessage({
    type: 'reorder-list-tabs',
    listId,
    items: items || []
  });

  if (response?.status !== 'ok') {
    throw new Error(response?.message || '無法儲存排序');
  }
}

/**
 * 保存群組和未分組分頁順序（舊結構，向後兼容）
 * @param {string} listId - 清單 ID
 * @param {Array} groups - 群組陣列
 * @param {Array} ungroupedTabs - 未分組分頁陣列
 */
async function persistGroupsOrder(listId, groups, ungroupedTabs) {
  const response = await chrome.runtime.sendMessage({
    type: 'reorder-list-tabs',
    listId,
    groups: groups || [],
    ungroupedTabs: ungroupedTabs || []
  });

  if (response?.status !== 'ok') {
    throw new Error(response?.message || '無法儲存排序');
  }
}

function formatDate(ts) {
  if (!ts) return '';
  const date = typeof ts === 'number' ? new Date(ts) : new Date(ts);
  return date.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function parseDurationInputs(daysValue, hoursValue, minutesValue) {
  const parse = (val) => {
    const num = Number(val);
    if (Number.isNaN(num) || num < 0) return 0;
    return Math.min(num, 999);
  };

  const days = parse(daysValue);
  const hours = parse(hoursValue);
  const minutes = parse(minutesValue);

  if (days === 0 && hours === 0 && minutes === 0) {
    return { valid: false };
  }

  const parts = [];
  if (days > 0) parts.push(`${days}天`);
  if (hours > 0) parts.push(`${hours}小時`);
  if (minutes > 0) parts.push(`${minutes}分鐘`);

  return {
    valid: true,
    durationText: parts.join(''),
  };
}

function renderShareInfo(resultEl, sharedInfo) {
  if (!resultEl || !sharedInfo) return;

  resultEl.innerHTML = '';

  const infoText = document.createElement('div');
  infoText.className = 'share-info';

  const link = document.createElement('a');
  link.href = sharedInfo.shareUrl;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = sharedInfo.shareUrl;

  const linkWrapper = document.createElement('div');
  linkWrapper.className = 'share-info-link';
  linkWrapper.appendChild(document.createTextNode('分享網址：'));
  linkWrapper.appendChild(link);

  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'share-copy-button copy-button';
  copyButton.setAttribute('aria-label', '複製網址');
  copyButton.title = '複製網址';
  
  // 使用 SVG icon
  const copyIcon = createSVGIcon('public/copy.svg');
  if (copyIcon) {
    copyButton.appendChild(copyIcon);
  } else {
    copyButton.textContent = '📋'; // 後備方案
  }
  
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(sharedInfo.shareUrl);
      copyButton.title = '已複製！';
      showStatus('已複製分享清單網址', 'success');
      setTimeout(() => {
        copyButton.title = '複製網址';
      }, 1500);
    } catch {
      copyButton.title = '複製失敗';
      showStatus('複製失敗', 'error');
      setTimeout(() => {
        copyButton.title = '複製網址';
      }, 1500);
    }
  });
  linkWrapper.appendChild(copyButton);

  const meta = document.createElement('div');
  meta.className = 'share-info-meta';
  
  // 自訂 ID 欄位
  const customIdCol = document.createElement('div');
  customIdCol.className = 'share-info-meta-col';
  if (sharedInfo.customId) {
    customIdCol.textContent = `自訂 ID：${sharedInfo.customId}`;
  } else {
    customIdCol.textContent = '自訂 ID：-';
  }
  meta.appendChild(customIdCol);
  
  // 發布時間欄位
  const publishedCol = document.createElement('div');
  publishedCol.className = 'share-info-meta-col';
  if (sharedInfo.publishedAt) {
    publishedCol.textContent = `發布時間：${formatDate(sharedInfo.publishedAt)}`;
  } else {
    publishedCol.textContent = '發布時間：-';
  }
  meta.appendChild(publishedCol);
  
  // 到期時間欄位
  const expireCol = document.createElement('div');
  expireCol.className = 'share-info-meta-col';
  if (sharedInfo.expireTime) {
    expireCol.textContent = `到期時間：${formatDate(sharedInfo.expireTime)}`;
  } else {
    expireCol.textContent = '到期時間：-';
  }
  meta.appendChild(expireCol);

  infoText.appendChild(linkWrapper);
  infoText.appendChild(meta);

  resultEl.appendChild(infoText);
  resultEl.style.color = '#0f172a';
}

function hasActiveShare(sharedInfo) {
  if (!sharedInfo) return false;
  if (sharedInfo.expireTime && sharedInfo.expireTime <= Date.now()) {
    return false;
  }
  return true;
}

async function updateSharedList(listId, resultEl, button) {
  const list = allLists.find((l) => l.id === listId);
  if (!list || !list.sharedInfo) {
    setShareStatusEl(resultEl, '沒有可更新的分享資訊', true);
    return;
  }

  // 準備資料（優先使用新的 items 結構）
  let items = [];
  let groups = [];
  let ungroupedTabs = [];
  let totalTabCount = 0;

  // 優先使用新的 items 結構
  if (list.items && Array.isArray(list.items)) {
    items = list.items
      .map((item) => {
        if (item.type === 'group') {
          // 群組：過濾掉空群組
          const filteredTabs = (item.tabs || [])
            .filter((tab) => tab.url) // 只包含有 URL 的分頁
            .map((tab) => ({
              title: tab.title || '未命名分頁',
              url: tab.url,
              note: tab.note || '',
              favIconUrl: tab.favIconUrl || undefined,
            }));
          
          if (filteredTabs.length === 0) {
            return null; // 過濾掉空群組
          }
          
          return {
            type: 'group',
            id: item.id,
            name: item.name || '未命名群組',
            color: item.color || 'grey',
            pinned: Boolean(item.pinned),
            tabs: filteredTabs,
          };
        } else if (item.type === 'ungroup') {
          // 未分組分頁（每個 ungroup item 只有一個 tab）
          const tab = item.tabs?.[0];
          if (!tab || !tab.url) {
            return null; // 過濾掉沒有 URL 的分頁
          }
          
          return {
            type: 'ungroup',
            id: item.id,
            pinned: Boolean(item.pinned),
            tabs: [{
              title: tab.title || '未命名分頁',
              url: tab.url,
              note: tab.note || '',
              favIconUrl: tab.favIconUrl || undefined,
            }],
          };
        }
        return null;
      })
      .filter((item) => item !== null); // 過濾掉 null
    
    // 計算總分頁數
    items.forEach((item) => {
      if (item.type === 'group') {
        totalTabCount += item.tabs.length;
      } else if (item.type === 'ungroup') {
        totalTabCount += 1;
      }
    });
  } else {
    // 向後兼容：使用舊結構
    groups = (list.groups || []).map((group) => ({
    id: group.id,
    name: group.name || '未命名群組',
    color: group.color || 'grey',
    tabs: (group.tabs || [])
      .filter((tab) => tab.url) // 只包含有 URL 的分頁
      .map((tab) => ({
        title: tab.title || '未命名分頁',
        url: tab.url,
        note: tab.note || '',
          favIconUrl: tab.favIconUrl || undefined,
      })),
    pinned: Boolean(group.pinned),
    _insertAfterUngroupedIndex: group._insertAfterUngroupedIndex,
  }));

    ungroupedTabs = (list.ungroupedTabs || [])
    .filter((tab) => tab.url) // 只包含有 URL 的分頁
    .map((tab) => ({
      title: tab.title || '未命名分頁',
      url: tab.url,
      note: tab.note || '',
        favIconUrl: tab.favIconUrl || undefined,
    }));

  // 計算總分頁數
    totalTabCount = ungroupedTabs.length + groups.reduce((sum, g) => sum + g.tabs.length, 0);
  }

  if (totalTabCount === 0) {
    setShareStatusEl(resultEl, '清單內沒有有效的分頁', true);
    return;
  }

  if (button) button.disabled = true;
  // 不顯示 loading toast，等待成功或失敗訊息

  try {
    // 構建 payload，優先使用新的 items 結構
    const payload = {
      name: list.name || '分享清單',
    };
    
    // 優先使用新的 items 結構
    if (items.length > 0) {
      payload.items = items;
    } else {
      // 向後兼容：使用舊結構
      payload.groups = groups;
      payload.ungroupedTabs = ungroupedTabs;
    }
    
    const response = await fetch(`${getShareApiUrl()}/${list.sharedInfo.randomId}/update`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result?.error || '更新失敗');
    }

    showToast('清單已更新', 'success');
  } catch (error) {
    const message = error instanceof Error ? error.message : '更新失敗';
    showToast(message, 'error');
  } finally {
    if (button) button.disabled = false;
    // 如果 resultEl 存在，更新分享資訊顯示（已分享狀態）
    if (resultEl) {
    renderShareInfo(resultEl, list.sharedInfo);
    }
  }
}

/**
 * 載入 SVG 圖示並插入到元素中
 * @param {string} svgPath - SVG 檔案路徑
 * @param {string} fillColor - 填充顏色（可選）
 * @returns {Promise<HTMLElement>} SVG 元素
 */
async function loadSVGIcon(svgPath, fillColor = 'currentColor') {
  try {
    const response = await fetch(chrome.runtime.getURL(svgPath));
    const svgText = await response.text();
    const parser = new DOMParser();
    const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');
    const svgElement = svgDoc.querySelector('svg');
    
    if (svgElement) {
      // 設置 SVG 屬性
      svgElement.setAttribute('width', '16');
      svgElement.setAttribute('height', '16');
      svgElement.style.fill = fillColor;
      svgElement.style.display = 'block';
      
      // 將 SVG 轉換為可插入的 HTML
      const wrapper = document.createElement('span');
      wrapper.innerHTML = svgElement.outerHTML;
      return wrapper.firstElementChild;
    }
  } catch (error) {
    console.error('載入 SVG 失敗:', error);
  }
  return null;
}

/**
 * 同步載入 SVG 圖示（使用內嵌 SVG）
 * @param {string} svgPath - SVG 檔案路徑
 * @param {string} fillColor - 填充顏色（可選）
 * @returns {HTMLElement} SVG 元素
 */
function createSVGIcon(svgPath, fillColor = 'currentColor') {
  const svgMap = {
    'public/pin.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="16px" viewBox="0 -960 960 960" width="16px" fill="' + fillColor + '"><path d="m640-480 80 80v80H520v240l-40 40-40-40v-240H240v-80l80-80v-280h-40v-80h400v80h-40v280Zm-286 80h252l-46-46v-314H400v314l-46 46Zm126 0Z"/></svg>',
    'public/pin_off.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="16px" viewBox="0 -960 960 960" width="16px" fill="' + fillColor + '"><path d="M680-840v80h-40v327l-80-80v-247H400v87l-87-87-33-33v-47h400ZM480-40l-40-40v-240H240v-80l80-80v-46L56-792l56-56 736 736-58 56-264-264h-6v240l-40 40ZM354-400h92l-44-44-2-2-46 46Zm126-193Zm-78 149Z"/></svg>',
    'public/copy.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="16px" viewBox="0 -960 960 960" width="16px" fill="' + fillColor + '"><path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h167q11-35 43-57.5t70-22.5q40 0 71.5 22.5T594-840h166q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560h-80v120H280v-120h-80v560Zm280-560q17 0 28.5-11.5T520-800q0-17-11.5-28.5T480-840q-17 0-28.5 11.5T440-800q0 17 11.5 28.5T480-760Z"/></svg>',
    'public/delete.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="16px" viewBox="0 -960 960 960" width="16px" fill="' + fillColor + '"><path d="M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z"/></svg>',
    'public/note.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="16px" viewBox="0 -960 960 960" width="16px" fill="' + fillColor + '"><path d="M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z"/></svg>',
    'public/share.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="M680-80q-50 0-85-35t-35-85q0-6 3-28L282-392q-16 15-37 23.5t-45 8.5q-50 0-85-35t-35-85q0-50 35-85t85-35q24 0 45 8.5t37 23.5l281-164q-2-7-2.5-13.5T560-760q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35q-24 0-45-8.5T598-672L317-508q2 7 2.5 13.5t.5 14.5q0 8-.5 14.5T317-452l281 164q16-15 37-23.5t45-8.5q50 0 85 35t35 85q0 50-35 85t-85 35Zm0-80q17 0 28.5-11.5T720-200q0-17-11.5-28.5T680-240q-17 0-28.5 11.5T640-200q0 17 11.5 28.5T680-160ZM200-440q17 0 28.5-11.5T240-480q0-17-11.5-28.5T200-520q-17 0-28.5 11.5T160-480q0 17 11.5 28.5T200-440Zm480-280q17 0 28.5-11.5T720-760q0-17-11.5-28.5T680-800q-17 0-28.5 11.5T640-760q0 17 11.5 28.5T680-720Zm0 520ZM200-480Zm480-280Z"/></svg>',
    'public/add.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>',
    'public/manager.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="M160-240v-480 480Zm0 80q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h240l80 80h320q33 0 56.5 23.5T880-640v132q-19-8-39.5-10.5t-40.5.5v-122H447l-80-80H160v480h324l-4 4v76H160Zm400 80v-123l221-220q9-9 20-13t22-4q12 0 23 4.5t20 13.5l37 37q8 9 12.5 20t4.5 22q0 11-4 22.5T903-300L683-80H560Zm300-263-37-37 37 37ZM620-140h38l121-122-18-19-19-18-122 121v38Zm141-141-19-18 37 37-18-19Z"/></svg>',
    'public/color.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="M346-140 100-386q-10-10-15-22t-5-25q0-13 5-25t15-22l230-229-106-106 62-65 400 400q10 10 14.5 22t4.5 25q0 13-4.5 25T686-386L440-140q-10 10-22 15t-25 5q-13 0-25-5t-22-15Zm47-506L179-432h428L393-646Zm399 526q-36 0-61-25.5T706-208q0-27 13.5-51t30.5-47l42-54 44 54q16 23 30 47t14 51q0 37-26 62.5T792-120Z"/></svg>',
    'public/move_to_list.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="M806-440H320v-80h486l-62-62 56-58 160 160-160 160-56-58 62-62ZM600-600v-160H200v560h400v-160h80v160q0 33-23.5 56.5T600-120H200q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h400q33 0 56.5 23.5T680-760v160h-80Z"/></svg>',
    'public/open.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h560v-280h80v280q0 33-23.5 56.5T760-120H200Zm188-212-56-56 372-372H560v-80h280v280h-80v-144L388-332Z"/></svg>',
    'public/delete_duplicate.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="m840-234-80-80v-326H560v-200H320v86l-80-80v-6q0-33 23.5-56.5T320-920h280l240 240v446Zm-520-46h248L320-528v248ZM820-28 648-200H320q-33 0-56.5-23.5T240-280v-328L28-820l56-56L876-84l-56 56ZM540-577Zm-96 173ZM160-40q-33 0-56.5-23.5T80-120v-520h80v520h480v80H160Z"/></svg>',
    'public/merge.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="m256-120-56-56 193-194q23-23 35-52t12-61v-204l-64 63-56-56 160-160 160 160-56 56-64-63v204q0 32 12 61t35 52l193 194-56 56-224-224-224 224Z"/></svg>'
  };

  const svgText = svgMap[svgPath];
  if (!svgText) {
    console.warn('找不到 SVG:', svgPath);
    return null;
  }
  
  const parser = new DOMParser();
  const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgElement = svgDoc.querySelector('svg');
  
  if (svgElement) {
    svgElement.style.display = 'block';
    return svgElement;
  }
  
  return null;
}

/**
 * 顯示狀態訊息（兼容舊代碼，在 page view 中使用 toast）
 * @param {string} message - 訊息內容
 * @param {string} type - 類型：'success' | 'error' | 'info'
 */
function showStatus(message, type = 'info') {
  if (isPageView) {
    showToast(message, type);
  } else {
    // popup view 仍使用原有方式
    const statusEl = document.getElementById('status');
    if (statusEl) {
      statusEl.textContent = message;
      statusEl.style.color = type === 'error' ? '#dc2626' : '#0f172a';
    }
  }
}

/**
 * 提取驗證錯誤訊息（從 Mongoose 驗證錯誤中提取字段驗證訊息）
 * @param {string} errorMessage - 原始錯誤訊息
 * @returns {string} 提取後的錯誤訊息
 */
function extractValidationErrorMessage(errorMessage) {
  if (!errorMessage || typeof errorMessage !== 'string') {
    return errorMessage;
  }
  
  // 如果錯誤訊息包含 "validation failed: customId:"，提取後面的部分
  if (errorMessage.includes('validation failed') && errorMessage.includes('customId:')) {
    const customIdIndex = errorMessage.indexOf('customId:');
    if (customIdIndex !== -1) {
      const extracted = errorMessage.substring(customIdIndex + 'customId:'.length).trim();
      if (extracted) {
        return extracted;
      }
    }
  }
  
  return errorMessage;
}

/**
 * 顯示 Toast 通知
 * @param {string} message - 訊息內容
 * @param {string} type - 類型：'success' | 'error' | 'info'（不再使用 'loading'，只在成功時顯示）
 * @param {number} duration - 自動消失時間（毫秒），0 表示不自動消失
 * @returns {HTMLElement} toast 元素（可用於手動關閉）
 */
function showToast(message, type = 'info', duration = 10000) {
  if (!toastContainer) return null;

  // 根據類型設定預設時長
  if (duration === 10000) {
    if (type === 'error') {
      duration = 5000; // 錯誤訊息顯示較久
    } else if (type === 'loading') {
      duration = 0; // loading 不自動消失
    } else if (type === 'success') {
      duration = 3000; // 成功訊息較短
    } else if (type === 'info') {
      duration = 3000; // 資訊訊息較短
    }
  }

  // 創建 toast 元素
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  
  // 創建內容
  const content = document.createElement('div');
  content.className = 'toast-content';
  content.textContent = message;
  toast.appendChild(content);

  // 創建關閉按鈕
  const closeBtn = document.createElement('button');
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', '關閉');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    removeToast(toast);
  });
  toast.appendChild(closeBtn);

  // 創建進度條（只有在有 duration 時才顯示）
  let progressBar = null;
  if (duration > 0) {
    const progressContainer = document.createElement('div');
    progressContainer.className = 'toast-progress';
    
    progressBar = document.createElement('div');
    progressBar.className = 'toast-progress-bar';
    progressBar.style.animationDuration = `${duration}ms`;
    
    progressContainer.appendChild(progressBar);
    toast.appendChild(progressContainer);
  }

  // 添加到容器最前面（新 toast 會出現在最上面）
  // 如果容器有子元素，插入到第一個位置；否則直接添加
  if (toastContainer.firstChild) {
    toastContainer.insertBefore(toast, toastContainer.firstChild);
  } else {
    toastContainer.appendChild(toast);
  }

  // 觸發進入動畫（使用 requestAnimationFrame 確保動畫生效）
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
  });

  // 自動消失
  if (duration > 0) {
    setTimeout(() => {
      removeToast(toast);
    }, duration);
  }

  return toast;
}

/**
 * 移除 Toast
 * @param {HTMLElement} toast - toast 元素
 */
function removeToast(toast) {
  if (!toast || !toastContainer) return;
  
  // 停止進度條動畫
  const progressBar = toast.querySelector('.toast-progress-bar');
  if (progressBar) {
    progressBar.style.animationPlayState = 'paused';
  }
  
  // 添加退出動畫 class（會觸發向下滑出）
  toast.classList.add('toast--exiting');
  
  // 動畫結束後移除元素
  // 由於新 toast 在頂部，舊 toast 在底部，底部 toast 消失時不會影響其他 toast
  setTimeout(() => {
    if (toast.parentNode === toastContainer) {
      toastContainer.removeChild(toast);
    }
  }, 300); // 與 CSS transition 時間一致
}

/**
 * 顯示確認 Toast（用於刪除操作）
 * @param {string} message - 確認訊息
 * @param {Function} onConfirm - 確認回調函數
 * @param {Function} onCancel - 取消回調函數（可選）
 * @param {string} confirmText - 確認按鈕文字（預設：'確定'）
 * @param {string} cancelText - 取消按鈕文字（預設：'取消'）
 * @returns {HTMLElement} toast 元素
 */
function showConfirmToast(message, onConfirm, onCancel = null, confirmText = '確定', cancelText = '取消') {
  if (!toastContainer) return null;

  // 創建 toast 元素
  const toast = document.createElement('div');
  toast.className = 'toast toast--info';
  
  // 創建內容容器
  const contentWrapper = document.createElement('div');
  contentWrapper.style.display = 'flex';
  contentWrapper.style.flexDirection = 'column';
  contentWrapper.style.gap = '12px';
  contentWrapper.style.width = '100%';
  
  // 創建訊息內容
  const content = document.createElement('div');
  content.className = 'toast-content';
  content.style.whiteSpace = 'pre-wrap'; // 支持換行符和自動換行
  content.textContent = message;
  contentWrapper.appendChild(content);
  
  // 創建按鈕容器
  const buttonContainer = document.createElement('div');
  buttonContainer.style.display = 'flex';
  buttonContainer.style.gap = '8px';
  buttonContainer.style.justifyContent = 'flex-end';
  
  // 創建取消按鈕
  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = cancelText;
  cancelBtn.style.padding = '6px 12px';
  cancelBtn.style.border = 'none';
  cancelBtn.style.borderRadius = '4px';
  cancelBtn.style.background = 'rgba(255, 255, 255, 0.2)';
  cancelBtn.style.color = '#fff';
  cancelBtn.style.cursor = 'pointer';
  cancelBtn.style.fontSize = '0.9rem';
  cancelBtn.style.fontWeight = '600';
  cancelBtn.addEventListener('click', () => {
    removeToast(toast);
    if (onCancel) {
      onCancel();
    }
  });
  cancelBtn.addEventListener('mouseenter', () => {
    cancelBtn.style.background = 'rgba(255, 255, 255, 0.3)';
  });
  cancelBtn.addEventListener('mouseleave', () => {
    cancelBtn.style.background = 'rgba(255, 255, 255, 0.2)';
  });
  
  // 創建確認按鈕
  const confirmBtn = document.createElement('button');
  confirmBtn.textContent = confirmText;
  confirmBtn.style.padding = '6px 12px';
  confirmBtn.style.border = 'none';
  confirmBtn.style.borderRadius = '4px';
  confirmBtn.style.background = '#fff';
  confirmBtn.style.color = '#ef4444';
  confirmBtn.style.cursor = 'pointer';
  confirmBtn.style.fontSize = '0.9rem';
  confirmBtn.style.fontWeight = '600';
  confirmBtn.addEventListener('click', async () => {
    removeToast(toast);
    if (onConfirm) {
      await onConfirm();
    }
  });
  confirmBtn.addEventListener('mouseenter', () => {
    confirmBtn.style.background = '#fee2e2';
  });
  confirmBtn.addEventListener('mouseleave', () => {
    confirmBtn.style.background = '#fff';
  });
  
  buttonContainer.appendChild(cancelBtn);
  buttonContainer.appendChild(confirmBtn);
  contentWrapper.appendChild(buttonContainer);
  
  toast.appendChild(contentWrapper);
  
  // 添加到容器最前面
  if (toastContainer.firstChild) {
    toastContainer.insertBefore(toast, toastContainer.firstChild);
  } else {
    toastContainer.appendChild(toast);
  }
  
  // 觸發進入動畫
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
  });
  
  return toast;
}

function statusElFor(listId) {
  return listEl.querySelector(`.share-status[data-list-id="${listId}"]`);
}

function setShareStatusEl(resultEl, message, isError = false) {
  // 在 page view 中使用 toast，popup view 仍使用原有方式
  if (isPageView) {
    showToast(message, isError ? 'error' : 'info');
  } else {
    // popup 視圖仍使用原有方式
  if (!resultEl) return;
  resultEl.innerHTML = '';
  resultEl.textContent = message;
  resultEl.style.color = isError ? '#dc2626' : '#0f172a';
  }
}

async function publishListFor(listId, publishOptions, resultEl, button) {
  if (sharePendingMap.get(listId)) return;
  const list = allLists.find((l) => l.id === listId);
  if (!list) {
    setShareStatusEl(resultEl, '找不到該清單', true);
    return;
  }

  // 準備資料（優先使用新的 items 結構）
  let items = [];
  let groups = [];
  let ungroupedTabs = [];
  let totalTabCount = 0;

  // 優先使用新的 items 結構
  if (list.items && Array.isArray(list.items)) {
    items = list.items
      .map((item) => {
        if (item.type === 'group') {
          // 群組：過濾掉空群組
          const filteredTabs = (item.tabs || [])
            .filter((tab) => tab.url) // 只包含有 URL 的分頁
            .map((tab) => ({
              title: tab.title || '未命名分頁',
              url: tab.url,
              note: tab.note || '',
              favIconUrl: tab.favIconUrl || undefined,
            }));
          
          if (filteredTabs.length === 0) {
            return null; // 過濾掉空群組
          }
          
          return {
            type: 'group',
            id: item.id,
            name: item.name || '未命名群組',
            color: item.color || 'grey',
            pinned: Boolean(item.pinned),
            tabs: filteredTabs,
          };
        } else if (item.type === 'ungroup') {
          // 未分組分頁（每個 ungroup item 只有一個 tab）
          const tab = item.tabs?.[0];
          if (!tab || !tab.url) {
            return null; // 過濾掉沒有 URL 的分頁
          }
          
          return {
            type: 'ungroup',
            id: item.id,
            pinned: Boolean(item.pinned),
            tabs: [{
              title: tab.title || '未命名分頁',
              url: tab.url,
              note: tab.note || '',
              favIconUrl: tab.favIconUrl || undefined,
            }],
          };
        }
        return null;
      })
      .filter((item) => item !== null); // 過濾掉 null
    
    // 計算總分頁數
    items.forEach((item) => {
      if (item.type === 'group') {
        totalTabCount += item.tabs.length;
      } else if (item.type === 'ungroup') {
        totalTabCount += 1;
      }
    });
  } else {
    // 向後兼容：使用舊結構
    groups = (list.groups || [])
    .filter((group) => group.id) // 只包含有 id 的群組
    .map((group) => {
      const filteredTabs = (group.tabs || [])
      .filter((tab) => tab.url) // 只包含有 URL 的分頁
      .map((tab) => ({
        title: tab.title || '未命名分頁',
        url: tab.url,
        note: tab.note || '',
            favIconUrl: tab.favIconUrl || undefined,
        }));
      
      return {
        id: group.id,
        name: group.name || '未命名群組',
        color: group.color || 'grey',
        tabs: filteredTabs,
    pinned: Boolean(group.pinned),
      };
    })
    .filter((group) => group.tabs.length > 0); // 過濾掉空群組

    ungroupedTabs = (list.ungroupedTabs || [])
    .filter((tab) => tab.url) // 只包含有 URL 的分頁
    .map((tab) => ({
      title: tab.title || '未命名分頁',
      url: tab.url,
      note: tab.note || '',
        favIconUrl: tab.favIconUrl || undefined,
    }));

  // 計算總分頁數
    totalTabCount = ungroupedTabs.length + groups.reduce((sum, g) => sum + g.tabs.length, 0);
  }

  if (totalTabCount === 0) {
    setShareStatusEl(resultEl, '清單內沒有有效的分頁', true);
    return;
  }

  sharePendingMap.set(listId, true);
  if (button) button.disabled = true;
  // 不顯示 loading toast，等待成功或失敗訊息

  try {
    // 構建 payload，優先使用新的 items 結構
    const payload = {
      name: list.name || '分享清單',
    };
    
    // 優先使用新的 items 結構
    if (items.length > 0) {
      payload.items = items;
    } else {
      // 向後兼容：使用舊結構
      payload.groups = groups.length > 0 ? groups : [];
      payload.ungroupedTabs = ungroupedTabs.length > 0 ? ungroupedTabs : [];
    }

    // 添加自訂 ID（如果有）
    if (publishOptions?.customId) {
      payload.customId = publishOptions.customId.trim();
    }

    if (publishOptions?.expireDuration) {
      payload.expireDuration = publishOptions.expireDuration;
    } else if (typeof publishOptions?.expireDays === 'number') {
      payload.expireDays = publishOptions.expireDays;
    } else {
      payload.expireDays = 7;
    }

    const response = await fetch(getShareApiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const responseText = await response.text();
    let result;
    try {
    if (response.headers.get('content-type')?.includes('application/json')) {
      result = JSON.parse(responseText);
      }
    } catch (e) {
      console.error('解析響應失敗:', e, '響應內容:', responseText);
    }

    if (!response.ok) {
      let message = result?.error || responseText || '分享失敗';
      message = extractValidationErrorMessage(message);
      
      console.error('發布失敗:', {
        status: response.status,
        statusText: response.statusText,
        error: message,
        payload: payload,
      });
      throw new Error(message);
    }

    if (!result?.success) {
      throw new Error(result?.error || '分享失敗');
    }

    const shareUrl = result.data?.url;
    if (!shareUrl) {
      throw new Error('未取得分享網址');
    }

    const shareData = {
      randomId: result.data.randomId,
      customId: result.data.customId || '',
      shareUrl,
      publishedAt: Date.now(),
      expireTime: result.data.expireTime ? new Date(result.data.expireTime).getTime() : null,
    };

    list.sharedInfo = shareData;
    const listIndex = allLists.findIndex((l) => l.id === listId);
    if (listIndex !== -1) {
      allLists[listIndex] = { ...list };
    }

    chrome.runtime.sendMessage(
      {
        type: 'mark-shared-info',
        listId,
        sharedInfo: shareData,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error('Failed to persist shared info:', chrome.runtime.lastError);
        } else if (response?.status !== 'ok') {
          console.error('Failed to persist shared info:', response?.message);
        }
      }
    );

    // 如果 resultEl 存在，更新分享資訊顯示（已分享狀態）
    if (resultEl) {
    renderShareInfo(resultEl, shareData);
    } else {
      // 使用 toast 顯示成功訊息
      showToast('清單已成功發布', 'success');
    }
    
    if (button) {
      button.textContent = '重新發布';
    }

    await fetchAllLists();
  } catch (error) {
    const message = error instanceof Error ? error.message : '分享失敗';
    setShareStatusEl(resultEl, message, true);
  } finally {
    sharePendingMap.delete(listId);
    if (button) button.disabled = false;
  }
}

function createCustomIdEditor(list) {
  const wrapper = document.createElement('div');
  wrapper.className = 'custom-id-editor';

  const label = document.createElement('label');
  label.textContent = '自訂 ID';
  label.setAttribute('for', `customId-${list.id}`);

  const input = document.createElement('input');
  input.type = 'text';
  input.id = `customId-${list.id}`;
  input.placeholder = '例如：my-list';
  input.value = list.sharedInfo?.customId || '';
  input.pattern = '^[A-Za-z0-9_-]+$';

  const controls = document.createElement('div');
  controls.className = 'custom-id-controls';

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '更新自訂 ID';

  const message = document.createElement('div');
  message.className = 'custom-id-status';

  button.addEventListener('click', async () => {
    const value = input.value.trim();
    if (!/^[A-Za-z0-9_-]+$/.test(value)) {
      message.textContent = '自訂 ID 僅能包含字母、數字、連字號(-)、底線(_)';
      message.className = 'custom-id-status error';
      return;
    }
    message.textContent = '更新中…';
    message.className = 'custom-id-status';
    button.disabled = true;
    try {
      const response = await fetch(`${getShareApiUrl()}/${list.sharedInfo.randomId}/custom-id`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customId: value }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result?.error || '更新失敗');
      }
      list.sharedInfo.customId = value;
      const listIndex = allLists.findIndex((l) => l.id === list.id);
      if (listIndex !== -1) {
        allLists[listIndex] = { ...list };
      }
      chrome.runtime.sendMessage(
        {
          type: 'mark-shared-info',
          listId: list.id,
          sharedInfo: list.sharedInfo,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error('Failed to persist custom ID:', chrome.runtime.lastError);
          } else if (response?.status !== 'ok') {
            console.error('Failed to persist custom ID:', response?.message);
          }
        }
      );
      message.textContent = '自訂 ID 已更新';
      message.className = 'custom-id-status success';
      renderShareInfo(statusElFor(list.id), list.sharedInfo);
    } catch (error) {
      let errorMessage = error instanceof Error ? error.message : '更新失敗';
      
      // 如果錯誤訊息包含 "validation failed: customId:"，提取後面的部分
      if (errorMessage.includes('validation failed') && errorMessage.includes('customId:')) {
        const customIdIndex = errorMessage.indexOf('customId:');
        if (customIdIndex !== -1) {
          const extracted = errorMessage.substring(customIdIndex + 'customId:'.length).trim();
          if (extracted) {
            errorMessage = extracted;
          }
        }
      }
      
      message.textContent = errorMessage;
      message.className = 'custom-id-status error';
    } finally {
      button.disabled = false;
    }
  });

  controls.appendChild(input);
  controls.appendChild(button);

  wrapper.appendChild(label);
  wrapper.appendChild(controls);
  wrapper.appendChild(message);
  return wrapper;
}

// 顯示自訂 ID 編輯彈窗
function showCustomIdEditor(list) {
  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.custom-id-editor-modal');
  if (existingModal) {
    existingModal.closest('.modal-overlay')?.remove();
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'custom-id-editor-modal note-editor-modal';

  // 標題行（標題和說明文字在同一行）
  const titleRow = document.createElement('div');
  titleRow.className = 'modal-title-row';
  titleRow.style.display = 'flex';
  titleRow.style.justifyContent = 'space-between';
  titleRow.style.alignItems = 'center';
  titleRow.style.marginBottom = '16px';
  
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '編輯自訂 ID';
  title.style.margin = '0';
  titleRow.appendChild(title);

  // 說明文字
  const description = document.createElement('div');
  description.className = 'modal-description';
  description.textContent = `${list.name || '未命名清單'}`;
  description.style.margin = '0';
  description.style.padding = '4px 8px';
  description.style.background = '#eff6ff';
  description.style.borderRadius = '4px';
  description.style.fontSize = '0.9rem';
  description.style.color = '#1e40af';
  titleRow.appendChild(description);
  
  modal.appendChild(titleRow);

  // 輸入框容器
  const inputContainer = document.createElement('div');
  inputContainer.className = 'note-editor-input-container';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'tab-editor-input';
  input.value = list.sharedInfo?.customId || '';
  input.placeholder = '例如：my-list';
  inputContainer.appendChild(input);
  modal.appendChild(inputContainer);

  // 操作按鈕
  const actions = document.createElement('div');
  actions.className = 'modal-actions';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'modal-button modal-button-primary';
  confirmBtn.textContent = '確定';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'modal-button modal-button-cancel';
  cancelBtn.textContent = '取消';

  // 儲存原始值
  const originalCustomId = list.sharedInfo?.customId || '';

  // 關閉彈出視窗的函數
  const closeModal = () => {
    overlay.remove();
    document.removeEventListener('keydown', handleEscKey);
  };

  confirmBtn.addEventListener('click', async () => {
    const value = input.value.trim();
    if (value && !/^[A-Za-z0-9_-]+$/.test(value)) {
      showToast('自訂 ID 僅能包含字母、數字、連字號(-)、底線(_)', 'error');
      return;
    }
    
    confirmBtn.disabled = true;
    try {
      const response = await fetch(`${getShareApiUrl()}/${list.sharedInfo.randomId}/custom-id`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customId: value }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        let errorMessage = result?.error || '更新失敗';
        errorMessage = extractValidationErrorMessage(errorMessage);
        throw new Error(errorMessage);
      }
      list.sharedInfo.customId = value;
      const listIndex = allLists.findIndex((l) => l.id === list.id);
      if (listIndex !== -1) {
        allLists[listIndex] = { ...list };
      }
      chrome.runtime.sendMessage(
        {
          type: 'mark-shared-info',
          listId: list.id,
          sharedInfo: list.sharedInfo,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error('Failed to persist custom ID:', chrome.runtime.lastError);
          } else if (response?.status !== 'ok') {
            console.error('Failed to persist custom ID:', response?.message);
          }
        }
      );
      showToast('自訂 ID 已更新', 'success');
      // 重新渲染分享資訊
      const shareInfoEl = document.querySelector(`.share-info-container`);
      if (shareInfoEl) {
        renderShareInfo(shareInfoEl, list.sharedInfo);
      }
      closeModal();
      // 重新渲染清單以更新顯示
      await fetchAllLists();
    } catch (error) {
      let errorMessage = error instanceof Error ? error.message : '更新失敗';
      errorMessage = extractValidationErrorMessage(errorMessage);
      showToast(errorMessage, 'error');
      confirmBtn.disabled = false;
    }
  });

  cancelBtn.addEventListener('click', () => {
    input.value = originalCustomId;
    closeModal();
  });

  actions.appendChild(confirmBtn);
  actions.appendChild(cancelBtn);
  modal.appendChild(actions);

  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  // ESC 鍵關閉
  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      input.value = originalCustomId;
      closeModal();
    }
  };
  document.addEventListener('keydown', handleEscKey);

  // 點擊遮罩層關閉
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      input.value = originalCustomId;
      closeModal();
    }
  });

  // 自動聚焦到輸入框
  setTimeout(() => {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, 100);
}

function renderGroupsForList(list, isCurrentList = false) {
  const listId = list.id;
  const groupsContainer = document.createElement('div');
  groupsContainer.className = 'groups-container';
  
  // 優先使用最新結構（items）
  if (list.items && Array.isArray(list.items)) {
    // 檢查是否有內容
    const hasContent = list.items.some(item => {
      if (item.type === 'group') {
        return item.tabs && item.tabs.length > 0;
      } else if (item.type === 'ungroup') {
        return item.tabs && item.tabs.length > 0;
      }
      return false;
    });
    
    if (!hasContent) {
      const empty = document.createElement('div');
      empty.className = 'empty-message';
      empty.textContent = '目前沒有分頁。';
      groupsContainer.appendChild(empty);
      return groupsContainer;
    }

    const visualOrder = buildVisualOrder(list);
    
    if (visualOrder.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-message';
      empty.textContent = '目前沒有分頁。';
      groupsContainer.appendChild(empty);
      return groupsContainer;
    }

    // 計算群組索引映射（用於 renderGroup）
    const groupIndexMap = new Map();
    let groupIndex = 0;
    list.items.forEach(item => {
      if (item.type === 'group') {
        groupIndexMap.set(item.id, groupIndex);
        groupIndex++;
      }
    });

    if (isPageView) {
      let currentTabBatch = [];
      let currentTabStartIndex = 0;
      
      visualOrder.forEach((unit, index) => {
        if (unit.type === 'tab') {
          currentTabBatch.push(unit.data);
        } else {
          if (currentTabBatch.length > 0) {
            const tabsContainer = renderUngroupedTabs(
              listId, 
              currentTabBatch, 
              isCurrentList, 
              currentTabStartIndex
            );
            groupsContainer.appendChild(tabsContainer);
            currentTabStartIndex += currentTabBatch.length;
            currentTabBatch = [];
          }
          
          // 使用 groupIndexMap 獲取群組索引
          const groupIdx = groupIndexMap.get(unit.data.id) ?? -1;
          const groupElement = renderGroup(listId, unit.data, groupIdx, isCurrentList);
          groupsContainer.appendChild(groupElement);
        }
      });
      
      if (currentTabBatch.length > 0) {
        const tabsContainer = renderUngroupedTabs(
          listId, 
          currentTabBatch, 
          isCurrentList, 
          currentTabStartIndex, 
          false
        );
        groupsContainer.appendChild(tabsContainer);
      }
    } else {
      let currentTabBatch = [];
      let currentTabStartIndex = 0;
      
      visualOrder.forEach((unit) => {
        if (unit.type === 'tab') {
          currentTabBatch.push(unit.data);
        } else {
          if (currentTabBatch.length > 0) {
            const tabsContainer = renderUngroupedTabs(
              listId, 
              currentTabBatch, 
              isCurrentList, 
              currentTabStartIndex
            );
            groupsContainer.appendChild(tabsContainer);
            currentTabStartIndex += currentTabBatch.length;
            currentTabBatch = [];
          }
          // 使用 groupIndexMap 獲取群組索引
          const groupIdx = groupIndexMap.get(unit.data.id) ?? -1;
          const groupElement = renderGroup(listId, unit.data, groupIdx, isCurrentList);
          groupsContainer.appendChild(groupElement);
        }
      });
      
      if (currentTabBatch.length > 0) {
        const tabsContainer = renderUngroupedTabs(
          listId, 
          currentTabBatch, 
          isCurrentList, 
          currentTabStartIndex
        );
        groupsContainer.appendChild(tabsContainer);
      }
    }

    return groupsContainer;
  }
  
  // 向後兼容：使用舊結構
  if (list.tabs && !list.groups) {
    const ungroupedTabs = list.tabs || [];
    if (ungroupedTabs.length > 0) {
      const tabsContainer = renderUngroupedTabs(listId, ungroupedTabs, isCurrentList);
      groupsContainer.appendChild(tabsContainer);
    } else {
      const empty = document.createElement('div');
      empty.className = 'empty-message';
      empty.textContent = '目前沒有分頁。';
      groupsContainer.appendChild(empty);
    }
    return groupsContainer;
  }

  const groups = list.groups || [];
  const ungroupedTabs = list.ungroupedTabs || [];

  // 在計算視覺順序前，先強制對未分組分頁進行排序 (釘選在前)
  if (list.ungroupedTabs) {
    list.ungroupedTabs.sort((a, b) => {
      // 釘選的排前面
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return 0; // 同狀態保持原順序
    });
  }
  
  const hasGroups = groups.some(g => g.tabs && g.tabs.length > 0);
  if (!hasGroups && ungroupedTabs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-message';
    empty.textContent = '目前沒有分頁。';
    groupsContainer.appendChild(empty);
    return groupsContainer;
  }

  const visualOrder = buildVisualOrder(list);
  
  if (visualOrder.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-message';
    empty.textContent = '目前沒有分頁。';
    groupsContainer.appendChild(empty);
    return groupsContainer;
  }

  if (isPageView) {
    let currentTabBatch = [];
    let currentTabStartIndex = 0;
    
    visualOrder.forEach((unit, index) => {
      if (unit.type === 'tab') {
        currentTabBatch.push(unit.data);
      } else {
        if (currentTabBatch.length > 0) {
          const tabsContainer = renderUngroupedTabs(
            listId, 
            currentTabBatch, 
            isCurrentList, 
            currentTabStartIndex
          );
          groupsContainer.appendChild(tabsContainer);
          currentTabStartIndex += currentTabBatch.length;
          currentTabBatch = [];
        }
        
        const groupIndex = groups.indexOf(unit.data);
        const groupElement = renderGroup(listId, unit.data, groupIndex, isCurrentList);
        groupsContainer.appendChild(groupElement);
      }
    });
    
    if (currentTabBatch.length > 0) {
      const tabsContainer = renderUngroupedTabs(
        listId, 
        currentTabBatch, 
        isCurrentList, 
        currentTabStartIndex, 
        false
      );
      groupsContainer.appendChild(tabsContainer);
    }
  } else {
    let currentTabBatch = [];
    let currentTabStartIndex = 0;
    
    visualOrder.forEach((unit) => {
      if (unit.type === 'tab') {
        currentTabBatch.push(unit.data);
      } else {
        if (currentTabBatch.length > 0) {
          const tabsContainer = renderUngroupedTabs(
            listId, 
            currentTabBatch, 
            isCurrentList, 
            currentTabStartIndex
          );
          groupsContainer.appendChild(tabsContainer);
          currentTabStartIndex += currentTabBatch.length;
          currentTabBatch = [];
        }
        const groupIndex = groups.indexOf(unit.data);
        const groupElement = renderGroup(listId, unit.data, groupIndex, isCurrentList);
        groupsContainer.appendChild(groupElement);
      }
    });
    
    if (currentTabBatch.length > 0) {
      const tabsContainer = renderUngroupedTabs(
        listId, 
        currentTabBatch, 
        isCurrentList, 
        currentTabStartIndex
      );
      groupsContainer.appendChild(tabsContainer);
    }
  }

  return groupsContainer;
}

function renderUngroupedTabs(listId, tabs, isCurrentList, startIndex = 0) {
  const container = document.createElement('ul');
  container.className = 'tabs-container ungrouped-tabs';
  
  tabs.forEach((tab, index) => {
    // 判斷是否為最後一個分頁
    const isLastTab = index === tabs.length - 1;
    const item = renderTabInGroup(listId, null, tab, startIndex + index, isCurrentList, isLastTab, null);
    container.appendChild(item);
  });

  return container;
}

function renderGroup(listId, group, groupIndex, isCurrentList) {
  const groupDiv = document.createElement('div');
  groupDiv.className = 'tab-group';
  groupDiv.dataset.groupId = group.id;
  groupDiv.dataset.dragType = 'group';
  const groupColor = getChromeGroupColor(group.color);
  // 設置邊框顏色（帶透明度）
  groupDiv.style.borderColor = hexToRgba(groupColor, 0.3);
  
  if (isPageView) {
    // 移除 draggable 屬性，改用 pointer events
    // groupDiv.draggable = true;
    
    // 構建 location 對象（群組沒有 location，使用 groupId）
    const location = {
      locationType: 'group',
      groupId: group.id,
      groupIndex: groupIndex
    };
    
    // 綁定 pointerdown 事件（新的拖曳系統）
    groupDiv.addEventListener('pointerdown', (e) => {
      // 只在群組標題區域觸發拖曳，避免與內部元素衝突
      if (e.target.closest('.group-header')) {
        handlePointerDown(e, groupDiv, 'group', location, listId);
      }
    });
    
    // 移除舊的 HTML5 DnD 事件監聽器
    // groupDiv.addEventListener('dragstart', (e) => handleGroupDragStart(e, listId, group.id));
    // groupDiv.addEventListener('dragend', () => clearDragVisuals());
    // groupDiv.addEventListener('dragover', (e) => { ... });
    // groupDiv.addEventListener('dragenter', (e) => { ... });
    // groupDiv.addEventListener('drop', (e) => { ... });
  }

  const groupHeader = document.createElement('div');
  groupHeader.className = 'group-header';
  groupHeader.dataset.dragType = 'group';
  groupHeader.dataset.groupId = group.id;
  // 設置標題區域背景色（與邊框同色，但更淺）
  groupHeader.style.backgroundColor = hexToRgba(groupColor, 0.1);
  
  if (isPageView) {
    // 移除 draggable 屬性，改用 pointer events
    // groupHeader.draggable = true;
    
    // 構建 location 對象（群組沒有 location，使用 groupId）
    const location = {
      locationType: 'group',
      groupId: group.id,
      groupIndex: groupIndex
    };
    
    // 綁定 pointerdown 事件（新的拖曳系統）
    groupHeader.addEventListener('pointerdown', (e) => {
      handlePointerDown(e, groupDiv, 'group', location, listId);
    });
    
    // 移除舊的 HTML5 DnD 事件監聽器
    // groupHeader.addEventListener('dragstart', (e) => handleGroupDragStart(e, listId, group.id));
    // groupHeader.addEventListener('dragend', () => clearDragVisuals());
    // groupHeader.addEventListener('dragover', (e) => { ... });
    // groupHeader.addEventListener('dragenter', (e) => { ... });
    // groupHeader.addEventListener('drop', (e) => { ... });
  }
  
  // 添加收合/展開按鈕
  const toggleButton = document.createElement('button');
  toggleButton.type = 'button';
  toggleButton.className = 'group-collapse-button';
  toggleButton.setAttribute('aria-label', '收合/展開群組');
  const groupKey = `${listId}-${group.id}`;
  // 在 popup 中，所有群組預設收起
  if (!isPageView && !collapsedGroups.has(groupKey)) {
    collapsedGroups.add(groupKey);
  }
  const isCollapsed = collapsedGroups.has(groupKey);
  toggleButton.textContent = isCollapsed ? '▶' : '▼';
  toggleButton.title = isCollapsed ? '展開群組' : '收合群組';
  
  toggleButton.addEventListener('click', (e) => {
    e.stopPropagation();
    const tabsContainer = groupDiv.querySelector('.tabs-container');
    
    if (collapsedGroups.has(groupKey)) {
      collapsedGroups.delete(groupKey);
      toggleButton.textContent = '▼';
      toggleButton.title = '收合群組';
      if (tabsContainer) tabsContainer.style.display = '';
    } else {
      collapsedGroups.add(groupKey);
      toggleButton.textContent = '▶';
      toggleButton.title = '展開群組';
      if (tabsContainer) tabsContainer.style.display = 'none';
    }
  });
  
  groupHeader.appendChild(toggleButton);

  const groupName = document.createElement('h4');
  groupName.className = 'group-name';
  groupName.textContent = group.name;
  if (isPageView) {
    groupName.contentEditable = false;
    groupName.addEventListener('click', (e) => {
      e.stopPropagation(); // 阻止事件冒泡到 groupHeader，避免觸發拖曳
      groupName.contentEditable = true;
      groupName.focus();
      const range = document.createRange();
      range.selectNodeContents(groupName);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    groupName.addEventListener('blur', async (e) => {
      e.stopPropagation(); // 阻止事件冒泡，避免觸發拖曳
      groupName.contentEditable = false;
      const newName = groupName.textContent.trim();
      if (newName && newName !== group.name) {
        try {
          await updateGroupName(listId, group.id, newName);
        } catch (error) {
          console.error('更新群組名稱失敗:', error);
          groupName.textContent = group.name;
        }
      } else {
        groupName.textContent = group.name;
      }
    });
    groupName.addEventListener('keydown', (e) => {
      e.stopPropagation(); // 阻止事件冒泡，避免觸發拖曳
      if (e.key === 'Enter') {
        e.preventDefault();
        groupName.blur();
      } else if (e.key === 'Escape') {
        groupName.textContent = group.name;
        groupName.blur();
      }
    });
  }
  groupHeader.appendChild(groupName);

  if (isPageView) {
    // 添加釘選按鈕（群組和未分組分頁都可以釘選）
    // 顯示在開啟群組按鈕的左側
    const pinButton = document.createElement('button');
    pinButton.type = 'button';
    pinButton.className = 'pin-button';
    pinButton.setAttribute('aria-label', '釘選群組');
    
    // 使用 SVG icon
    const pinIcon = createSVGIcon(group.pinned ? 'public/pin.svg' : 'public/pin_off.svg');
    if (pinIcon) {
      pinButton.appendChild(pinIcon);
    } else {
      pinButton.textContent = '📌'; // 後備方案
    }
    
    // 樣式：如果已釘選，加上 active class
    if (group.pinned) {
      pinButton.classList.add('pin-button--active');
    }
    
    pinButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const newPinnedState = !group.pinned;
        await toggleGroupPin(listId, group.id, newPinnedState);
        // 更新 icon
        pinButton.innerHTML = '';
        const newPinIcon = createSVGIcon(newPinnedState ? 'public/pin.svg' : 'public/pin_off.svg');
        if (newPinIcon) {
          pinButton.appendChild(newPinIcon);
        }
        if (newPinnedState) {
          pinButton.classList.add('pin-button--active');
        } else {
          pinButton.classList.remove('pin-button--active');
        }
        // 更新 group 對象的狀態
        group.pinned = newPinnedState;
      } catch (error) {
        console.error('更新群組釘選狀態失敗:', error);
        showStatus('無法更新群組釘選狀態', 'error');
      }
    });
    groupHeader.appendChild(pinButton);
    
    // 添加開啟群組按鈕
    const list = allLists.find((l) => l.id === listId);
    if (list) {
      const openGroupControl = createOpenGroupControl(list, group);
      groupHeader.appendChild(openGroupControl);
    }

    // 添加顏色選擇下拉選單
    const colorSelect = createGroupColorSelect(listId, group, groupDiv);
    groupHeader.appendChild(colorSelect);
    
    // 添加移動至其他清單按鈕（僅在 page view 顯示）
    if (isPageView) {
      const moveToListButton = document.createElement('button');
      moveToListButton.type = 'button';
      moveToListButton.className = 'move-to-list-button';
      moveToListButton.setAttribute('aria-label', '移動至其他清單');
      moveToListButton.title = '移動至其他清單';
      
      // 使用 SVG icon
      const moveIcon = createSVGIcon('public/move_to_list.svg');
      if (moveIcon) {
        moveToListButton.appendChild(moveIcon);
      } else {
        moveToListButton.textContent = '📋'; // 後備方案
      }
      moveToListButton.addEventListener('click', async (e) => {
        e.stopPropagation();
        showMoveToListModal(listId, {
          type: 'group',
          groupId: group.id,
          group: group
        });
      });
      groupHeader.appendChild(moveToListButton);
    }
    
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'delete-button';
    deleteButton.setAttribute('aria-label', '刪除群組');
    deleteButton.title = '刪除群組';
    
    // 使用 SVG icon
    const deleteIcon = createSVGIcon('public/delete.svg');
    if (deleteIcon) {
      deleteButton.appendChild(deleteIcon);
    } else {
      deleteButton.textContent = '🗑️'; // 後備方案
    }
    deleteButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      
      const groupName = group.name || '未命名群組';
      const isEmpty = !group.tabs || group.tabs.length === 0;
      
      // 如果群組為空，直接刪除，不需要確認
      if (isEmpty) {
        try {
          await deleteGroup(listId, group.id);
        } catch (error) {
          console.error('刪除群組失敗:', error);
          showStatus('無法刪除群組', 'error');
        }
      } else {
        // 如果群組有分頁，顯示確認提示
      showConfirmToast(
        `確定要刪除群組「${groupName}」？\n此操作將移除群組內所有分頁資料。`,
        async () => {
          try {
            await deleteGroup(listId, group.id);
          } catch (error) {
            console.error('刪除群組失敗:', error);
            showStatus('無法刪除群組', 'error');
          }
        }
      );
      }
    });
    groupHeader.appendChild(deleteButton);
  }

  groupDiv.appendChild(groupHeader);

  const tabsContainer = document.createElement('ul');
  tabsContainer.className = 'tabs-container';
  
  // 檢查初始收合狀態
  if (isCollapsed) {
    tabsContainer.style.display = 'none';
  }
  
  const sortedTabs = [...(group.tabs || [])].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return 0;
  });

  sortedTabs.forEach((tab, tabIndex) => {
    // 判斷是否為群組中的最後一個分頁
    const isLastTab = tabIndex === sortedTabs.length - 1;
    const tabElement = renderTabInGroup(listId, group.id, tab, tabIndex, isCurrentList, isLastTab, groupIndex);
    tabsContainer.appendChild(tabElement);
  });

  // 如果群組是空的，添加一個 drop target 區域
  if (sortedTabs.length === 0 && isPageView) {
    const emptyDropTarget = document.createElement('li');
    emptyDropTarget.className = 'empty-group-drop-target';
    emptyDropTarget.dataset.groupId = group.id;
    emptyDropTarget.dataset.dragType = 'group-empty';
    
    // 設置最小高度，使其可見且易於拖曳
    emptyDropTarget.style.cssText = `
      min-height: 30px !important;
      height: 30px !important;
      border: 2px dashed transparent !important;
      border-radius: 4px !important;
      margin: 4px 0 !important;
      padding: 0 !important;
      display: list-item !important;
      box-sizing: border-box !important;
      transition: border-color 0.2s ease !important;
    `;
    
    // 添加提示文字（可選）
    const hintText = document.createElement('div');
    hintText.textContent = '拖曳分頁到此處加入群組';
    hintText.style.cssText = `
      color: #94a3b8 !important;
      font-size: 0.85rem !important;
      text-align: center !important;
      padding: 8px 8px !important;
      pointer-events: none !important;
    `;
    emptyDropTarget.appendChild(hintText);
    
    tabsContainer.appendChild(emptyDropTarget);
  }

  groupDiv.appendChild(tabsContainer);
  return groupDiv;
}

function renderTabInGroup(listId, groupId, tab, tabIndex, isCurrentList, isLastTab = false, groupIndex = null) {
  const item = document.createElement('li');
  item.dataset.dragType = 'tab';
  
  // 如果是最後一個分頁，添加 class 來移除分隔線
  if (isLastTab) {
    item.classList.add('tab-item--last');
  }
  
  if (isPageView) {
    // 移除 draggable 屬性，改用 pointer events
    // item.draggable = true;
    item.dataset.tabUrl = tab.url;
    item.dataset.groupId = groupId || 'ungrouped';
    
    // 構建 location 對象（包含 tabUrl 以便可靠匹配）
    const location = groupId && groupId !== 'ungrouped' && groupId !== null
      ? {
          locationType: 'group',
          groupId: groupId,
          groupIndex: groupIndex,
          tabIndex: tabIndex,
          tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
        }
      : {
          locationType: 'ungrouped',
          groupId: null,
          groupIndex: null,
          tabIndex: tabIndex,
          tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
        };
    
    // 如果是未分組分頁，查找對應的 itemId
    if (location.locationType === 'ungrouped') {
      const list = allLists.find(l => l.id === listId);
      if (list && list.items) {
        const itemResult = list.items.find(item => 
          item.type === 'ungroup' && item.tabs && item.tabs.length > 0 && item.tabs[0].url === tab.url
        );
        if (itemResult) {
          location.itemId = itemResult.id;
        }
      }
    }
    
    // 綁定 pointerdown 事件（新的拖曳系統）
    item.addEventListener('pointerdown', (e) => {
      handlePointerDown(e, item, 'tab', location, listId);
    });
    
    // 移除舊的 HTML5 DnD 事件監聽器
    // item.addEventListener('dragstart', (e) => handleTabDragStart(e, listId, groupId, tab.url, tabIndex, groupIndex));
    // item.addEventListener('dragend', () => clearDragVisuals());
    // item.addEventListener('dragover', (e) => { ... });
    // item.addEventListener('dragenter', (e) => { ... });
    // item.addEventListener('drop', (e) => { ... });
  }

  const titleRow = document.createElement('div');
  titleRow.className = 'tab-title-row';

  // 添加 favicon icon（取代編號）
  if (tab.favIconUrl) {
    const icon = document.createElement('img');
    icon.className = 'tab-favicon';
    icon.src = tab.favIconUrl;
    icon.alt = '';
    icon.onerror = function() {
      // 如果 favicon 載入失敗，隱藏 icon
      this.style.display = 'none';
    };
    titleRow.appendChild(icon);
  } else {
    // 如果沒有 favicon，顯示一個預設的占位符
    const iconPlaceholder = document.createElement('span');
    iconPlaceholder.className = 'tab-favicon tab-favicon--placeholder';
    titleRow.appendChild(iconPlaceholder);
  }

  // 將分頁名稱改成超連結
  const title = document.createElement('a');
  title.className = 'tab-title';
  title.href = tab.url || '#';
  title.target = '_blank';
  title.rel = 'noreferrer';
  title.textContent = tab.title || '未命名分頁';
  titleRow.appendChild(title);

  // spacer：佔滿中間空間，讓按鈕們靠到最右邊
  const spacer = document.createElement('div');
  spacer.className = 'tab-title-spacer';
  titleRow.appendChild(spacer);

  // 只在未分組分頁顯示釘選按鈕（移到複製按鈕左邊）
  if (isPageView && (groupId === null || groupId === 'ungrouped')) {
    const pinButton = document.createElement('button');
    pinButton.type = 'button';
    pinButton.className = 'pin-button';
    pinButton.setAttribute('aria-label', '釘選分頁');
    
    // 使用 SVG icon
    const pinIcon = createSVGIcon(tab.pinned ? 'public/pin.svg' : 'public/pin_off.svg');
    if (pinIcon) {
      pinButton.appendChild(pinIcon);
    } else {
      pinButton.textContent = '📌'; // 後備方案
    }
    
    // 樣式：如果已釘選，加上 active class
    if (tab.pinned) {
      pinButton.classList.add('pin-button--active');
    }
    
    pinButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const newPinnedState = !tab.pinned;
        await togglePinForUngroupedTab(listId, tab.url, newPinnedState);
        // 更新 icon
        pinButton.innerHTML = '';
        const newPinIcon = createSVGIcon(newPinnedState ? 'public/pin.svg' : 'public/pin_off.svg');
        if (newPinIcon) {
          pinButton.appendChild(newPinIcon);
        }
        if (newPinnedState) {
          pinButton.classList.add('pin-button--active');
        } else {
          pinButton.classList.remove('pin-button--active');
        }
        // 更新 tab 對象的狀態
        tab.pinned = newPinnedState;
      } catch (error) {
        console.error('更新釘選狀態失敗:', error);
        showStatus('無法更新釘選狀態', 'error');
      }
    });
    titleRow.appendChild(pinButton);
  }
  
  // 複製按鈕
  const copyButton = document.createElement('button');
  copyButton.className = 'copy-button';
  copyButton.setAttribute('aria-label', '複製網址');
  copyButton.title = '複製網址';
  
  // 使用 SVG icon
  const copyIcon = createSVGIcon('public/copy.svg');
  if (copyIcon) {
    copyButton.appendChild(copyIcon);
  } else {
    copyButton.textContent = '📋'; // 後備方案
  }
  
  copyButton.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (tab.url) {
      try {
        await navigator.clipboard.writeText(tab.url);
        copyButton.title = '已複製！';
        showStatus('已複製分頁網址', 'success');
        setTimeout(() => {
          copyButton.title = '複製網址';
        }, 1500);
      } catch (error) {
        console.error('複製失敗:', error);
        copyButton.title = '複製失敗';
        showStatus('複製失敗', 'error');
        setTimeout(() => {
          copyButton.title = '複製網址';
        }, 1500);
      }
    }
  });
  titleRow.appendChild(copyButton);
  
  // 備註按鈕（僅在 page view 顯示）
  if (isPageView) {
    const noteButton = document.createElement('button');
    noteButton.type = 'button';
    noteButton.className = 'note-button';
    noteButton.setAttribute('aria-label', '備註');
    noteButton.title = '備註';
    
    // 使用 SVG icon
    const noteIcon = createSVGIcon('public/note.svg');
    if (noteIcon) {
      noteButton.appendChild(noteIcon);
    } else {
      noteButton.textContent = '📝'; // 後備方案
    }
    
    // 點擊事件將在 noteRow 創建後更新
    noteButton.addEventListener('click', (e) => {
      e.stopPropagation();
      // 找到對應的 noteText 元素和 title 元素
      const noteRow = item.querySelector('.note-row');
      const noteText = noteRow ? noteRow.querySelector('.tab-note') : null;
      const titleEl = item.querySelector('.tab-title');
      if (noteText) {
        // 構建 location 對象（包含 tabUrl 以便可靠匹配）
        const location = groupId && groupId !== 'ungrouped' && groupId !== null
          ? {
              locationType: 'group',
              groupId: groupId,
              groupIndex: groupIndex, // 從參數獲取
              tabIndex: tabIndex,
              tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
            }
          : {
              locationType: 'ungrouped',
              groupId: null,
              groupIndex: null,
              tabIndex: tabIndex,
              tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
            };
        
        // 如果是未分組分頁，查找對應的 itemId
        if (location.locationType === 'ungrouped') {
          const list = allLists.find(l => l.id === listId);
          if (list && list.items) {
            const itemResult = list.items.find(item => 
              item.type === 'ungroup' && item.tabs && item.tabs.length > 0 && item.tabs[0].url === tab.url
            );
            if (itemResult) {
              location.itemId = itemResult.id;
            }
          }
        }
        
        showNoteEditor(listId, tab, noteText, titleEl, location);
      }
    });
    titleRow.appendChild(noteButton);
  }
  
  // 移動至其他清單按鈕（僅在 page view 顯示）
  if (isPageView) {
    const moveToListButton = document.createElement('button');
    moveToListButton.type = 'button';
    moveToListButton.className = 'move-to-list-button';
    moveToListButton.setAttribute('aria-label', '移動至其他清單');
    moveToListButton.title = '移動至其他清單';
    
    // 使用 SVG icon
    const moveIcon = createSVGIcon('public/move_to_list.svg');
    if (moveIcon) {
      moveToListButton.appendChild(moveIcon);
    } else {
      moveToListButton.textContent = '📋'; // 後備方案
    }
    moveToListButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      
      // 構建 location 對象（包含 tabUrl 和 itemId 以便可靠匹配）
      const location = groupId && groupId !== 'ungrouped' && groupId !== null
        ? {
            locationType: 'group',
            groupId: groupId,
            groupIndex: groupIndex,
            tabIndex: tabIndex,
            tabUrl: tab.url
          }
        : {
            locationType: 'ungrouped',
            groupId: null,
            groupIndex: null,
            tabIndex: tabIndex,
            tabUrl: tab.url,
            itemId: null
          };
      
      // 如果是未分組分頁，查找對應的 itemId
      if (location.locationType === 'ungrouped') {
        const list = allLists.find(l => l.id === listId);
        if (list && list.items) {
          const itemResult = list.items.find(item => 
            item.type === 'ungroup' && item.tabs && item.tabs.length > 0 && item.tabs[0].url === tab.url
          );
          if (itemResult) {
            location.itemId = itemResult.id;
          }
        }
      }
      
      showMoveToListModal(listId, {
        type: 'tab',
        tab: tab,
        groupId: groupId,
        location: location
      });
    });
    titleRow.appendChild(moveToListButton);
  }
  
  // 刪除按鈕
  const deleteButton = document.createElement('button');
  deleteButton.className = 'delete-button';
  deleteButton.setAttribute('aria-label', '刪除分頁');
  deleteButton.title = '刪除分頁';
  
  // 使用 SVG icon
  const deleteIcon = createSVGIcon('public/delete.svg');
  if (deleteIcon) {
    deleteButton.appendChild(deleteIcon);
  } else {
    deleteButton.textContent = '🗑️'; // 後備方案
  }
  
  deleteButton.addEventListener('click', async (e) => {
    e.stopPropagation();
    
    const tabTitle = tab.title || tab.url || '未命名分頁';
    showConfirmToast(
      `確定要刪除分頁「${tabTitle}」？`,
      async () => {
        try {
          // 構建 location 對象（包含 tabUrl 和 itemId 以便可靠匹配）
          const location = groupId && groupId !== 'ungrouped' && groupId !== null
            ? {
                locationType: 'group',
                groupId: groupId,
                groupIndex: groupIndex,
                tabIndex: tabIndex,
                tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
              }
            : {
                locationType: 'ungrouped',
                groupId: null,
                groupIndex: null,
                tabIndex: tabIndex,
                tabUrl: tab.url, // 添加 tabUrl 以便可靠匹配
                itemId: null // 將在下面設置
              };
          
          // 如果是未分組分頁，查找對應的 itemId
          if (location.locationType === 'ungrouped') {
            const list = allLists.find(l => l.id === listId);
            if (list && list.items) {
              const itemResult = list.items.find(item => 
                item.type === 'ungroup' && item.tabs && item.tabs.length > 0 && item.tabs[0].url === tab.url
              );
              if (itemResult) {
                location.itemId = itemResult.id;
              }
            }
          }
          
          const response = await chrome.runtime.sendMessage({ 
            type: 'delete-tab', 
            location: location,
            listId: listId
          });
          if (response?.status === 'ok') {
            await fetchAllLists();
            showStatus('已刪除分頁', 'success');
            
            // 如果刪除後群組會變空，詢問是否刪除群組
            if (response.groupWillBeEmpty && response.groupId) {
              const list = allLists.find(l => l.id === listId);
              if (list) {
                const groupItem = list.items?.find(item => item.type === 'group' && item.id === response.groupId);
                if (groupItem) {
                  const groupName = groupItem.name || '未命名群組';
                  showConfirmToast(
                    `群組「${groupName}」已無分頁，是否要刪除該群組？`,
                    async () => {
                      try {
                        await deleteGroup(listId, response.groupId);
                      } catch (error) {
                        console.error('刪除群組失敗:', error);
                        showStatus('無法刪除群組', 'error');
                      }
                    },
                    null,
                    '刪除群組',
                    '保留群組'
                  );
                }
              }
            }
          } else {
            showStatus('刪除失敗', 'error');
          }
        } catch (error) {
          console.error('刪除失敗:', error);
          showStatus('無法刪除分頁', 'error');
        }
      }
    );
  });
  titleRow.appendChild(deleteButton);
  
  item.appendChild(titleRow);

  // 創建 noteRow（僅在 page view）
  if (isPageView) {
    const noteRow = createNoteRow(listId, tab);
    if (noteRow) {
      item.appendChild(noteRow);
    }
  }
  
  return item;
}

function getChromeGroupColor(color) {
  const colorMap = {
    grey: '#5F6369',
    blue: '#1A74E8',
    red: '#D93025',
    yellow: '#F9AC02',
    green: '#1A8039',
    pink: '#D01884',
    purple: '#A242F5',
    cyan: '#027B84',
    orange: '#FA903E'
  };
  return colorMap[color] || colorMap.grey;
}

// 將十六進制顏色轉換為 rgba 格式
function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getChromeGroupColorNames() {
  return ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
}

function getChromeGroupColorLabel(color) {
  const labelMap = {
    grey: '灰色',
    blue: '藍色',
    red: '紅色',
    yellow: '黃色',
    green: '綠色',
    pink: '粉紅色',
    purple: '紫色',
    cyan: '青色',
    orange: '橙色'
  };
  return labelMap[color] || color;
}

function createGroupColorSelect(listId, group, groupDiv) {
  const container = document.createElement('div');
  container.className = 'group-color-select-container';
  
  const currentColor = group.color || 'grey';
  const colors = getChromeGroupColorNames();
  
  // 創建按鈕（樣式模仿 delete-button）
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'group-color-select-button';
  button.title = '選擇群組顏色';
  
  // 添加 icon
  const colorIcon = createSVGIcon('public/color.svg');
  if (colorIcon) {
    button.appendChild(colorIcon);
  }
  
  // 更新按鈕顯示（目前不需要，因為只顯示 icon）
  const updateButtonDisplay = (color) => {
    // Icon 按鈕不需要更新顯示
  };
  
  updateButtonDisplay(currentColor);
  
  // 創建下拉選單
  const optionsMenu = document.createElement('div');
  optionsMenu.className = 'group-color-select-options';
  
  // 創建選項
  colors.forEach((color) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'group-color-select-option';
    option.dataset.color = color;
    option.dataset.active = color === currentColor ? 'true' : 'false';
    option.title = getChromeGroupColorLabel(color); // 使用 title 顯示顏色名稱（懸停時）
    
    // 選項顏色指示器（圓形）
    const optionIndicator = document.createElement('span');
    optionIndicator.className = 'group-color-select-option-indicator';
    const colorValue = getChromeGroupColor(color);
    optionIndicator.style.backgroundColor = colorValue;
    
    // 如果選中，添加 ring（與顏色同色，內邊有白色邊框）
    if (color === currentColor) {
      const ring = document.createElement('span');
      ring.className = 'group-color-select-ring';
      ring.style.backgroundColor = colorValue; // ring 與內部同色
      ring.appendChild(optionIndicator);
      option.appendChild(ring);
    } else {
      option.appendChild(optionIndicator);
    }
    
    option.addEventListener('click', async (e) => {
      e.stopPropagation();
      const newColor = color;
      try {
        await updateGroupColor(listId, group.id, newColor);
        // 更新群組邊框顏色（帶透明度）
        const newGroupColor = getChromeGroupColor(newColor);
        groupDiv.style.borderColor = hexToRgba(newGroupColor, 0.3);
        // 更新標題區域背景色
        const groupHeader = groupDiv.querySelector('.group-header');
        if (groupHeader) {
          groupHeader.style.backgroundColor = hexToRgba(newGroupColor, 0.1);
        }
        updateButtonDisplay(newColor);
        // 更新選項的 active 狀態和 ring
        colors.forEach((c) => {
          const opt = optionsMenu.querySelector(`[data-color="${c}"]`);
          if (opt) {
            opt.dataset.active = c === newColor ? 'true' : 'false';
            const indicator = opt.querySelector('.group-color-select-option-indicator');
            const existingRing = opt.querySelector('.group-color-select-ring');
            const colorValue = getChromeGroupColor(c);
            
            if (c === newColor && !existingRing && indicator) {
              // 添加 ring
              const ring = document.createElement('span');
              ring.className = 'group-color-select-ring';
              ring.style.backgroundColor = colorValue; // ring 與內部同色
              indicator.parentNode.insertBefore(ring, indicator);
              ring.appendChild(indicator);
            } else if (c === newColor && existingRing) {
              // 更新現有 ring 的顏色
              existingRing.style.backgroundColor = colorValue;
            } else if (c !== newColor && existingRing && indicator) {
              // 移除 ring
              existingRing.parentNode.insertBefore(indicator, existingRing);
              existingRing.remove();
            }
          }
        });
        closeOptions();
      } catch (error) {
        console.error('更新群組顏色失敗:', error);
        showStatus('無法更新群組顏色', 'error');
      }
    });
    
    optionsMenu.appendChild(option);
  });
  
  // 下拉選單控制
  const closeOptions = () => {
    optionsMenu.classList.remove('is-open');
    activeDropdowns.delete(optionsMenu);
    // 重置樣式，以便下次打開時重新計算
    optionsMenu.style.maxHeight = '';
    optionsMenu.style.overflowY = '';
  };
  
  const openOptions = () => {
    closeAllDropdowns();
    // 計算按鈕位置，設置下拉選單位置
    const buttonRect = button.getBoundingClientRect();
    
    // 先顯示下拉選單以計算其高度
    optionsMenu.style.display = 'flex';
    optionsMenu.style.visibility = 'hidden';
    const menuHeight = optionsMenu.offsetHeight;
    optionsMenu.style.display = '';
    optionsMenu.style.visibility = '';
    
    // 計算可用空間
    const spaceBelow = window.innerHeight - buttonRect.bottom - 4; // 4px 間距
    const spaceAbove = buttonRect.top - 4; // 4px 間距
    
    // 決定下拉選單位置：優先顯示在下方，如果空間不足則顯示在上方
    let topPosition;
    if (spaceBelow >= menuHeight) {
      // 下方有足夠空間，顯示在按鈕下方
      topPosition = buttonRect.bottom + 4;
    } else if (spaceAbove >= menuHeight) {
      // 下方空間不足，但上方有足夠空間，顯示在按鈕上方
      topPosition = buttonRect.top - menuHeight - 4;
    } else {
      // 上下空間都不足，選擇空間較大的一側
      if (spaceBelow >= spaceAbove) {
        // 下方空間較大，顯示在下方（可能會被裁剪，但至少可以看到部分選項）
        topPosition = buttonRect.bottom + 4;
        // 限制最大高度，使其不超出視窗
        optionsMenu.style.maxHeight = `${spaceBelow}px`;
        optionsMenu.style.overflowY = 'auto';
      } else {
        // 上方空間較大，顯示在上方
        topPosition = buttonRect.top - menuHeight - 4;
        // 限制最大高度，使其不超出視窗
        optionsMenu.style.maxHeight = `${spaceAbove}px`;
        optionsMenu.style.overflowY = 'auto';
      }
    }
    
    optionsMenu.style.top = `${topPosition}px`;
    optionsMenu.style.right = `${window.innerWidth - buttonRect.right}px`;
    optionsMenu.classList.add('is-open');
    activeDropdowns.add(optionsMenu);
  };
  
  const toggleOptions = () => {
    if (optionsMenu.classList.contains('is-open')) {
      closeOptions();
      return;
    }
    openOptions();
  };
  
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleOptions();
  });
  
  optionsMenu.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  
  container.appendChild(button);
  container.appendChild(optionsMenu);
  return container;
}

function renderTabsForList(list, isCurrentList = false) {
  const tabs = list.tabs || [];
  const listId = list.id;
  const tabsContainer = document.createElement('ul');
  tabsContainer.className = 'tabs-container';
  tabsContainer.dataset.listId = listId; // 標記清單 ID，方便跨清單拖曳
  
  // 移除舊的 HTML5 DnD 事件監聽器
  // TODO: 階段 2 將實作新的碰撞檢測和 drop 邏輯
  // if (isPageView) {
  //   tabsContainer.addEventListener('dragover', handleDragOver);
  //   tabsContainer.addEventListener('dragenter', (event) => { ... });
  //   tabsContainer.addEventListener('dragleave', (event) => { ... });
  //   tabsContainer.addEventListener('drop', async (event) => { ... });
  // }
  
  if (!tabs.length) {
    const empty = document.createElement('li');
    empty.textContent = '目前沒有分頁。';
    tabsContainer.appendChild(empty);
    return tabsContainer;
  }

  tabs.forEach((tab, index) => {
    const item = document.createElement('li');
    if (isPageView) {
      // 移除 draggable 屬性，改用 pointer events
      // item.draggable = true;
      item.dataset.index = index;
      item.dataset.listId = listId; // 標記清單 ID
      
      // 構建 location 對象（舊的扁平結構使用 index）
      const location = {
        locationType: 'ungrouped',
        groupId: null,
        groupIndex: null,
        tabIndex: index
      };
      
      // 綁定 pointerdown 事件（新的拖曳系統）
      item.addEventListener('pointerdown', (e) => {
        handlePointerDown(e, item, 'tab', location, listId);
      });
      
      // 移除舊的 HTML5 DnD 事件監聽器
      // item.addEventListener('dragstart', (event) => handleDragStart(event, listId, index));
      // item.addEventListener('dragend', () => clearDragVisuals());
      // item.addEventListener('dragover', handleDragOver);
      // item.addEventListener('dragenter', handleDragEnter);
      // item.addEventListener('drop', (event) => handleDrop(event, list));
    }
    const titleRow = document.createElement('div');
    titleRow.className = 'tab-title-row';

    // 添加 favicon icon（取代編號）
    if (tab.favIconUrl) {
      const icon = document.createElement('img');
      icon.className = 'tab-favicon';
      icon.src = tab.favIconUrl;
      icon.alt = '';
      icon.onerror = function() {
        // 如果 favicon 載入失敗，隱藏 icon
        this.style.display = 'none';
      };
      titleRow.appendChild(icon);
    } else {
      // 如果沒有 favicon，顯示一個預設的占位符
      const iconPlaceholder = document.createElement('span');
      iconPlaceholder.className = 'tab-favicon tab-favicon--placeholder';
      titleRow.appendChild(iconPlaceholder);
    }

    // 將分頁名稱改成超連結
    const title = document.createElement('a');
    title.className = 'tab-title';
    title.href = tab.url || '#';
    title.target = '_blank';
    title.rel = 'noreferrer';
    title.textContent = tab.title || '未命名分頁';
    titleRow.appendChild(title);

    // 只在未分組分頁顯示釘選按鈕（此函數處理的是舊格式，所有分頁都是未分組的，移到複製按鈕左邊）
    if (isPageView) {
      const pinButton = document.createElement('button');
      pinButton.type = 'button';
      pinButton.className = 'pin-button';
      pinButton.setAttribute('aria-label', '釘選分頁');
      
      // 使用 SVG icon
      const pinIcon = createSVGIcon(tab.pinned ? 'public/pin.svg' : 'public/pin_off.svg');
      if (pinIcon) {
        pinButton.appendChild(pinIcon);
      } else {
        pinButton.textContent = '📌'; // 後備方案
      }
      
      if (tab.pinned) {
        pinButton.classList.add('pin-button--active');
      }
      pinButton.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          const newPinnedState = !tab.pinned;
          await togglePinForTab(listId, index, newPinnedState);
          // 更新 icon
          pinButton.innerHTML = '';
          const newPinIcon = createSVGIcon(newPinnedState ? 'public/pin.svg' : 'public/pin_off.svg');
          if (newPinIcon) {
            pinButton.appendChild(newPinIcon);
          }
          if (newPinnedState) {
            pinButton.classList.add('pin-button--active');
          } else {
            pinButton.classList.remove('pin-button--active');
          }
          // 更新 tab 對象的狀態
          tab.pinned = newPinnedState;
        } catch (error) {
          console.error('更新釘選狀態失敗:', error);
          showStatus('無法更新釘選狀態', 'error');
        }
      });
      titleRow.appendChild(pinButton);
    }
    
    // 複製按鈕
    const copyButton = document.createElement('button');
    copyButton.className = 'copy-button';
    copyButton.setAttribute('aria-label', '複製網址');
    copyButton.title = '複製網址';
    
    // 使用 SVG icon
    const copyIcon = createSVGIcon('public/copy.svg');
    if (copyIcon) {
      copyButton.appendChild(copyIcon);
    } else {
      copyButton.textContent = '📋'; // 後備方案
    }
    
    copyButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (tab.url) {
        try {
          await navigator.clipboard.writeText(tab.url);
          copyButton.title = '已複製！';
          showStatus('已複製分頁網址', 'success');
          setTimeout(() => {
            copyButton.title = '複製網址';
          }, 1500);
        } catch (error) {
          console.error('複製失敗:', error);
          copyButton.title = '複製失敗';
          showStatus('複製失敗', 'error');
          setTimeout(() => {
            copyButton.title = '複製網址';
          }, 1500);
        }
      }
    });
    titleRow.appendChild(copyButton);
    
    // 備註按鈕（僅在 page view 顯示）
    if (isPageView) {
      const noteButton = document.createElement('button');
      noteButton.type = 'button';
      noteButton.className = 'note-button';
      noteButton.setAttribute('aria-label', '備註');
      noteButton.title = '備註';
      
      // 使用 SVG icon
      const noteIcon = createSVGIcon('public/note.svg');
      if (noteIcon) {
        noteButton.appendChild(noteIcon);
      } else {
        noteButton.textContent = '📝'; // 後備方案
      }
      
      noteButton.addEventListener('click', (e) => {
        e.stopPropagation();
        // 找到對應的 noteText 元素和 title 元素
        const noteRow = item.querySelector('.note-row');
        const noteText = noteRow ? noteRow.querySelector('.tab-note') : null;
        const titleEl = item.querySelector('.tab-title');
        if (noteText) {
          // renderTabsForList 處理的是舊格式未分組分頁
          const location = {
            locationType: 'ungrouped',
            groupId: null,
            groupIndex: null,
            tabIndex: index,
            tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
          };
          showNoteEditor(listId, tab, noteText, titleEl, location);
        }
      });
      titleRow.appendChild(noteButton);
    }
    
    // 移動至其他清單按鈕（僅在 page view 顯示）
    if (isPageView) {
      const moveToListButton = document.createElement('button');
      moveToListButton.type = 'button';
      moveToListButton.className = 'move-to-list-button';
      moveToListButton.setAttribute('aria-label', '移動至其他清單');
      moveToListButton.title = '移動至其他清單';
      
      // 使用 SVG icon
      const moveIcon = createSVGIcon('public/move_to_list.svg');
      if (moveIcon) {
        moveToListButton.appendChild(moveIcon);
      } else {
        moveToListButton.textContent = '📋'; // 後備方案
      }
      moveToListButton.addEventListener('click', async (e) => {
        e.stopPropagation();
        
        // renderTabsForList 處理的是舊格式未分組分頁
        const location = {
          locationType: 'ungrouped',
          groupId: null,
          groupIndex: null,
          tabIndex: index,
          tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
        };
        
        showMoveToListModal(listId, {
          type: 'tab',
          tab: tab,
          groupId: null,
          location: location
        });
      });
      titleRow.appendChild(moveToListButton);
    }
    
    // 刪除按鈕
    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-button';
    deleteButton.setAttribute('aria-label', '刪除分頁');
    deleteButton.title = '刪除分頁';
    
    // 使用 SVG icon
    const deleteIcon = createSVGIcon('public/delete.svg');
    if (deleteIcon) {
      deleteButton.appendChild(deleteIcon);
    } else {
      deleteButton.textContent = '🗑️'; // 後備方案
    }
    
    deleteButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      
      const tabTitle = tab.title || tab.url || '未命名分頁';
      showConfirmToast(
        `確定要刪除分頁「${tabTitle}」？`,
        async () => {
          try {
            // renderTabsForList 處理的是舊格式未分組分頁
            const location = {
              locationType: 'ungrouped',
              groupId: null,
              groupIndex: null,
              tabIndex: index,
              tabUrl: tab.url // 添加 tabUrl 以便可靠匹配
            };
            
            const response = await chrome.runtime.sendMessage({ 
              type: 'delete-tab', 
              location: location,
              listId: listId
            });
            if (response?.status === 'ok') {
              await fetchAllLists();
              showStatus('已刪除分頁', 'success');
            } else {
              showStatus('刪除失敗', 'error');
            }
          } catch (error) {
            console.error('刪除失敗:', error);
            showStatus('無法刪除分頁', 'error');
          }
        }
      );
    });
    titleRow.appendChild(deleteButton);
    
    item.appendChild(titleRow);

    if (isPageView) {
      const noteRow = createNoteRow(listId, tab);
      if (noteRow) {
        item.appendChild(noteRow);
      }
    }
    tabsContainer.appendChild(item);
  });
  
  return tabsContainer;
}

function createEditableListName(listId, currentName, isCurrentList) {
  const nameContainer = document.createElement('div');
  nameContainer.className = 'list-name-container';
  
  // 檢查是否為暫存清單
  const list = allLists.find((l) => l.id === listId);
  const isStash = isStashList(list);
  
  const toggleButton = document.createElement('button');
  toggleButton.className = 'collapse-button';
  toggleButton.setAttribute('aria-label', '收合/展開清單');
  const isCollapsed = collapsedLists.has(listId);
  toggleButton.textContent = isCollapsed ? '▶' : '▼';
  toggleButton.title = isCollapsed ? '展開清單' : '收合清單';
  
  toggleButton.addEventListener('click', (e) => {
    e.stopPropagation();
    const listSection = toggleButton.closest('.list-section');
    const groupsContainer = listSection?.querySelector('.groups-container');
    const tabsContainer = listSection?.querySelector('.tabs-container');
    const container = groupsContainer || tabsContainer;
    
    if (collapsedLists.has(listId)) {
      collapsedLists.delete(listId);
      toggleButton.textContent = '▼';
      toggleButton.title = '收合清單';
      if (container) container.style.display = '';
    } else {
      collapsedLists.add(listId);
      toggleButton.textContent = '▶';
      toggleButton.title = '展開清單';
      if (container) container.style.display = 'none';
    }
  });
  
  const nameDisplay = document.createElement('h3');
  nameDisplay.className = 'list-name';
  nameDisplay.textContent = currentName;
  nameDisplay.contentEditable = false;
  
  // 暫存清單名稱不可編輯
  if (!isStash) {
    // Make all list names editable (not just current list)
    nameDisplay.addEventListener('click', () => {
      nameDisplay.contentEditable = true;
      nameDisplay.focus();
      const range = document.createRange();
      range.selectNodeContents(nameDisplay);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    
    nameDisplay.addEventListener('blur', async () => {
      nameDisplay.contentEditable = false;
      const newName = nameDisplay.textContent.trim();
      if (newName && newName !== currentName) {
        try {
          const response = await chrome.runtime.sendMessage({
            type: 'update-list-name',
            listId: listId,
            newName: newName
          });
          if (response?.status === 'ok') {
            await fetchAllLists();
            showStatus('已更新清單名稱', 'success');
          }
        } catch (error) {
          console.error('更新名稱失敗:', error);
          nameDisplay.textContent = currentName; // Revert on error
        }
      } else {
        nameDisplay.textContent = currentName; // Revert if empty
      }
    });
    
    nameDisplay.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        nameDisplay.blur();
      } else if (e.key === 'Escape') {
        nameDisplay.textContent = currentName;
        nameDisplay.blur();
      }
    });
  }
  
  nameContainer.appendChild(toggleButton);
  nameContainer.appendChild(nameDisplay);
  return nameContainer;
}

function createShareControls(list) {
  // 暫存清單不顯示分享控制
  if (isStashList(list)) {
    return document.createElement('div'); // 返回空元素以保持佈局
  }
  
  const wrapper = document.createElement('div');
  wrapper.className = 'share-controls-wrapper';
  
  // 創建按鈕
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'add-entry-button share-list-button';
  const shareIsActive = hasActiveShare(list.sharedInfo);
  
  // 添加 SVG icon
  const shareIcon = createSVGIcon('public/share.svg');
  if (shareIcon) {
    button.appendChild(shareIcon);
  }
  
  // 添加文字
  const buttonText = document.createElement('span');
  buttonText.textContent = shareIsActive ? '顯示分享資訊' : '分享清單';
  button.appendChild(buttonText);
  
  // 創建可展開的面板
  const panel = document.createElement('div');
  panel.className = 'share-controls';
  panel.style.display = 'none'; // 預設隱藏
  
  // 移除 statusEl，改用 toast 顯示所有訊息
  // const statusEl = document.createElement('div');
  // statusEl.className = 'share-status';
  // statusEl.dataset.listId = list.id;

  // 切換展開/收合
  const togglePanel = () => {
    const isVisible = panel.style.display !== 'none';
    panel.style.display = isVisible ? 'none' : 'block';
    // 更新按鈕文字（icon 保持不變）
    const buttonText = button.querySelector('span');
    if (buttonText) {
    if (shareIsActive) {
        buttonText.textContent = '顯示分享資訊';
    } else {
        buttonText.textContent = '分享清單';
      }
    }
    
    // 只有在面板打開時才檢查並顯示過期訊息
    if (!isVisible && !shareIsActive) {
      // 面板剛被打開，檢查是否有過期的分享資訊
      if (list.sharedInfo && list.sharedInfo.expireTime && list.sharedInfo.expireTime <= Date.now()) {
        showToast('上次分享已過期，請重新發布', 'info');
      }
    }
  };

  button.addEventListener('click', () => {
    if (shareIsActive) {
      // 已分享：顯示分享資訊（保持原有展開/收合邏輯）
      togglePanel();
    } else {
      // 未分享：顯示發布彈窗
      showShareModal();
    }
  });
  
  // 顯示發布彈窗
  const showShareModal = () => {
    // 如果已經有彈出視窗，先移除
    const existingModal = document.querySelector('.share-publish-modal');
    if (existingModal) {
      existingModal.closest('.modal-overlay')?.remove();
    }

    // 建立遮罩層
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';

    // 建立彈出視窗
    const modal = document.createElement('div');
    modal.className = 'share-publish-modal add-entry-modal';

    // 標題行（標題和說明文字在同一行）
    const titleRow = document.createElement('div');
    titleRow.className = 'modal-title-row';
    titleRow.style.display = 'flex';
    titleRow.style.justifyContent = 'space-between';
    titleRow.style.alignItems = 'center';
    titleRow.style.marginBottom = '16px';
    
    const title = document.createElement('h3');
    title.className = 'modal-title';
    title.textContent = '發布清單';
    title.style.margin = '0';
    titleRow.appendChild(title);

    // 說明文字
    const description = document.createElement('div');
    description.className = 'modal-description';
    description.textContent = `${list.name || '未命名清單'}`;
    description.style.margin = '0';
    description.style.padding = '4px 8px';
    description.style.background = '#eff6ff';
    description.style.borderRadius = '4px';
    description.style.fontSize = '0.9rem';
    description.style.color = '#1e40af';
    titleRow.appendChild(description);
    
    modal.appendChild(titleRow);

    // 有效期限欄位
    const durationField = document.createElement('div');
    durationField.className = 'share-field duration-group';
    const durationLabel = document.createElement('label');
    durationLabel.textContent = '有效期限：至少輸入一個欄位';
    durationField.appendChild(durationLabel);

    const durationInputsWrap = document.createElement('div');
    durationInputsWrap.className = 'duration-inputs';

    const createNumberInput = (ariaLabel, unitLabel) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'duration-input-wrapper';
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.inputMode = 'numeric';
      input.placeholder = '0';
      input.setAttribute('aria-label', ariaLabel);
      input.className = 'share-controls input';
      const suffix = document.createElement('span');
      suffix.className = 'duration-unit';
      suffix.textContent = unitLabel;
      wrapper.appendChild(input);
      wrapper.appendChild(suffix);
      return { wrapper, input };
    };

    const { wrapper: dayWrapper, input: dayInput } = createNumberInput('天數', '天');
    const { wrapper: hourWrapper, input: hourInput } = createNumberInput('小時數', '小時');
    const { wrapper: minuteWrapper, input: minuteInput } = createNumberInput('分鐘數', '分鐘');

    durationInputsWrap.appendChild(dayWrapper);
    durationInputsWrap.appendChild(hourWrapper);
    durationInputsWrap.appendChild(minuteWrapper);


    durationField.appendChild(durationInputsWrap);
    modal.appendChild(durationField);

    // 自訂 ID 欄位
    const customField = document.createElement('div');
    customField.className = 'share-field custom-id-field';
    const customLabel = document.createElement('label');
    customLabel.textContent = '自訂 ID（可選）：僅可包含字母、數字、連字號(-)、底線(_)';
    const customInput = document.createElement('input');
    customInput.type = 'text';
    customInput.placeholder = '例如：my-list';
    customInput.className = 'share-controls input';

    customField.appendChild(customLabel);
    customField.appendChild(customInput);
    modal.appendChild(customField);

    // 操作按鈕
    const actions = document.createElement('div');
    actions.className = 'modal-actions';

    const publishBtn = document.createElement('button');
    publishBtn.type = 'button';
    publishBtn.className = 'modal-button modal-button-primary';
    publishBtn.textContent = '發布清單';
    
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'modal-button modal-button-cancel';
    cancelBtn.textContent = '取消';

    const closeModal = () => {
      overlay.remove();
      document.removeEventListener('keydown', handleEscKey);
    };

    publishBtn.addEventListener('click', async () => {
      const customDuration = parseDurationInputs(dayInput.value, hourInput.value, minuteInput.value);
      const customId = customInput.value.trim();

      if (!customDuration.valid) {
        showToast('請輸入有效的天/小時/分鐘數，至少一個需要大於 0', 'error');
        return;
      }

      publishBtn.disabled = true;
      
      try {
        await publishListFor(
          list.id,
          {
            expireDuration: customDuration.durationText,
            customId,
          },
          null,
          publishBtn
        );
        closeModal();
        // 重新渲染清單以更新按鈕狀態
        await fetchAllLists();
      } catch (error) {
        publishBtn.disabled = false;
      }
    });

    cancelBtn.addEventListener('click', closeModal);

    actions.appendChild(publishBtn);
    actions.appendChild(cancelBtn);
    modal.appendChild(actions);

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    // ESC 鍵關閉
    const handleEscKey = (e) => {
      if (e.key === 'Escape') {
        closeModal();
      }
    };
    document.addEventListener('keydown', handleEscKey);

    // 點擊遮罩層關閉
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeModal();
      }
    });

    // 自動聚焦第一個輸入框
    dayInput.focus();
  };

  if (shareIsActive) {
    // 已分享：顯示分享資訊
    const shareInfoEl = document.createElement('div');
    shareInfoEl.className = 'share-info-container';
    renderShareInfo(shareInfoEl, list.sharedInfo);

    const actionRow = document.createElement('div');
    actionRow.className = 'share-actions share-actions--info';
    actionRow.style.display = 'flex';
    actionRow.style.gap = '8px';

    const updateBtn = document.createElement('button');
    updateBtn.type = 'button';
    updateBtn.className = 'merge-list-button';
    updateBtn.textContent = '更新內容';
    updateBtn.style.flex = '1';
    updateBtn.addEventListener('click', () => {
      updateSharedList(list.id, null, updateBtn);
    });

    const updateCustomIdBtn = document.createElement('button');
    updateCustomIdBtn.type = 'button';
    updateCustomIdBtn.className = 'merge-list-button';
    updateCustomIdBtn.textContent = '更新自訂ID';
    updateCustomIdBtn.style.flex = '1';
    updateCustomIdBtn.addEventListener('click', () => {
      showCustomIdEditor(list);
    });

    actionRow.appendChild(updateBtn);
    actionRow.appendChild(updateCustomIdBtn);
    
    panel.appendChild(shareInfoEl);
    panel.appendChild(actionRow);
  }
  // 未分享狀態下，發布表單在彈窗中創建，不需要添加到 panel

  wrapper.appendChild(button);
  wrapper.appendChild(panel);
  return wrapper;
}

function createDeleteListButton(list, listSection) {
  // 暫存清單不顯示刪除按鈕
  if (isStashList(list)) {
    return document.createElement('div'); // 返回空元素以保持佈局
  }
  
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'list-action-button list-delete-button';
  button.title = '刪除清單';
  button.setAttribute('aria-label', '刪除清單');
  
  // 使用 SVG icon
  const deleteIcon = createSVGIcon('public/delete.svg');
  if (deleteIcon) {
    button.appendChild(deleteIcon);
  }
  
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    showDeleteConfirmation(listSection, list.id);
  });
  return button;
}

/**
 * 檢查清單是否被分享
 */
function isListShared(listId) {
  const list = allLists.find((l) => l.id === listId);
  return list?.sharedInfo?.randomId ? true : false;
}

async function deleteSharedListFromDatabase(randomId) {
  try {
    const response = await fetch(`${getShareApiUrl()}/${randomId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result?.error || '刪除分享清單失敗');
    }

    return { success: true, deletedCount: result.data?.deletedCount || 0 };
  } catch (error) {
    console.error('刪除分享清單失敗:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '刪除分享清單失敗',
    };
  }
}

function showDeleteSharedConfirmation(listSection, listId, randomId, onConfirm, onCancel) {
  const list = allLists.find((l) => l.id === listId);
  const listName = list?.name || '未命名清單';
  showConfirmToast(
    `清單「${listName}」已被分享，是否要刪除被分享的版本？\n刪除後其他人將無法再存取此分享清單。`,
    async () => {
      await onConfirm(listId, randomId);
    },
    async () => {
      await onCancel(listId);
    },
    '是',
    '否'
  );
}

async function deleteLocalList(listId) {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'delete-list', listId });
    if (response?.status === 'ok') {
      showStatus('已刪除清單', 'success');
      await fetchAllLists();
    } else {
      showStatus(response?.message || '刪除失敗', 'error');
    }
  } catch (error) {
    console.error('刪除清單失敗:', error);
    showStatus('無法刪除清單', 'error');
  }
}

async function executeListDeletion(listId, listSection) {
  if (!isListShared(listId)) {
    await deleteLocalList(listId);
    return;
  }

  const list = allLists.find((l) => l.id === listId);
  const randomId = list?.sharedInfo?.randomId;

  if (!randomId) {
    await deleteLocalList(listId);
    return;
  }

  // 如果分享清單已經過期，直接刪除本地清單，不顯示確認視窗
  if (!hasActiveShare(list?.sharedInfo)) {
    await deleteLocalList(listId);
    return;
  }

  if (!listSection) {
    const listNameEl = Array.from(document.querySelectorAll('.list-name')).find(
      (el) => {
        const section = el.closest('.list-section');
        if (!section) return false;
        const deleteBtn = section.querySelector('.list-delete-button');
        return deleteBtn && section;
      }
    );
    listSection = listNameEl?.closest('.list-section') || null;
  }

  if (!listSection) {
    // 如果找不到 listSection，使用 toast（fallback）
    const listName = list?.name || '未命名清單';
    await new Promise((resolve) => {
      showConfirmToast(
        `清單「${listName}」已被分享，\n是否要刪除被分享的版本？\n刪除後其他人將無法再存取此分享清單。`,
        async () => {
          await handleDeleteWithSharedList(listId, randomId);
          resolve();
        },
        async () => {
          await handleDeleteWithoutSharedList(listId);
          resolve();
        },
        '是',
        '否'
      );
    });
    return;
  }

  showDeleteSharedConfirmation(
    listSection,
    listId,
    randomId,
    handleDeleteWithSharedList,
    handleDeleteWithoutSharedList
  );
}

async function handleDeleteWithSharedList(listId, randomId) {
  // 不顯示 loading toast，等待成功或失敗訊息
  const deleteResult = await deleteSharedListFromDatabase(randomId);

  if (!deleteResult.success) {
    const list = allLists.find((l) => l.id === listId);
    const listName = list?.name || '未命名清單';
    await new Promise((resolve) => {
      showConfirmToast(
        `無法刪除分享清單「${listName}」：${deleteResult.error}\n\n是否仍要刪除本地清單？`,
        async () => {
          await deleteLocalList(listId);
          resolve();
        },
        () => {
          showStatus('已取消刪除', 'info');
          resolve();
        },
        '是',
        '否'
      );
    });
    return;
  } else {
    showStatus(`已刪除分享清單（${deleteResult.deletedCount} 個版本）`, 'success');
  }

  await deleteLocalList(listId);
}

async function handleDeleteWithoutSharedList(listId) {
  await deleteLocalList(listId);
}

/**
 * 顯示通用的確認對話框
 * @param {HTMLElement} container - 要附加對話框的容器元素
 * @param {string} message - 確認訊息
 * @param {Function} onConfirm - 確認時的回調函數
 * @param {Function} onCancel - 取消時的回調函數（可選）
 * @param {string} confirmText - 確認按鈕文字（預設：'確定'）
 * @param {string} cancelText - 取消按鈕文字（預設：'取消'）
 * @returns {HTMLElement} 對話框元素
 */
function showConfirmationDialog(container, message, onConfirm, onCancel = null, confirmText = '確定', cancelText = '取消') {
  // 移除現有的確認對話框
  const existing = container.querySelector('.delete-confirmation');
  if (existing) {
    existing.remove();
  }

  const confirmation = document.createElement('div');
  confirmation.className = 'delete-confirmation';

  const prompt = document.createElement('p');
  prompt.textContent = message;

  const actions = document.createElement('div');
  actions.className = 'delete-confirmation-actions';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'confirm-delete-button';
  confirmBtn.textContent = confirmText;

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'cancel-delete-button';
  cancelBtn.textContent = cancelText;

  confirmBtn.addEventListener('click', async () => {
    confirmation.remove();
    if (onConfirm) {
      await onConfirm();
    }
  });

  cancelBtn.addEventListener('click', () => {
    confirmation.remove();
    if (onCancel) {
      onCancel();
    }
  });

  actions.appendChild(confirmBtn);
  actions.appendChild(cancelBtn);
  confirmation.appendChild(prompt);
  confirmation.appendChild(actions);
  container.appendChild(confirmation);

  return confirmation;
}

function showDeleteConfirmation(listSection, listId) {
  const list = allLists.find((l) => l.id === listId);
  const listName = list?.name || '未命名清單';
  showConfirmToast(
    `確定要刪除清單「${listName}」？\n此操作將移除清單內所有分頁資料。`,
    async () => {
      await executeListDeletion(listId, listSection);
    }
  );
}

function createOpenGroupControl(list, group) {
  const container = document.createElement('div');
  container.className = 'open-group-control';
  let currentMode = 'new';

  // 創建按鈕（樣式模仿 delete-button）
  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'open-group-button';
  openButton.title = '開啟群組';
  
  // 添加 icon
  const openIcon = createSVGIcon('public/open.svg');
  if (openIcon) {
    openButton.appendChild(openIcon);
  }

  const optionsMenu = document.createElement('div');
  optionsMenu.className = 'open-group-options';

  const options = [
    { key: 'new', label: '新視窗' },
    { key: 'current', label: '目前視窗' },
  ];

  const setSelectedOption = (mode) => {
    options.forEach((option) => {
      const optionButton = optionsMenu.querySelector(`.open-group-option[data-mode="${option.key}"]`);
      if (optionButton) {
        optionButton.dataset.active = option.key === mode ? 'true' : 'false';
      }
    });
  };

  const closeOptions = () => {
    optionsMenu.classList.remove('is-open');
    activeDropdowns.delete(optionsMenu);
    // 重置樣式，以便下次打開時重新計算
    optionsMenu.style.maxHeight = '';
    optionsMenu.style.overflowY = '';
  };

  const openOptions = () => {
    closeAllDropdowns();
    // 計算按鈕位置，設置下拉選單位置
    const buttonRect = openButton.getBoundingClientRect();
    
    // 先顯示下拉選單以計算其高度
    optionsMenu.style.display = 'flex';
    optionsMenu.style.visibility = 'hidden';
    const menuHeight = optionsMenu.offsetHeight;
    optionsMenu.style.display = '';
    optionsMenu.style.visibility = '';
    
    // 計算可用空間
    const spaceBelow = window.innerHeight - buttonRect.bottom - 6; // 6px 間距
    const spaceAbove = buttonRect.top - 6; // 6px 間距
    
    let topPosition;
    // 重置樣式
    optionsMenu.style.maxHeight = '';
    optionsMenu.style.overflowY = '';
    
    if (spaceBelow >= menuHeight) {
      // 下方有足夠空間，顯示在按鈕下方
      topPosition = buttonRect.bottom + 6;
    } else if (spaceAbove >= menuHeight) {
      // 下方空間不足，但上方有足夠空間，顯示在按鈕上方
      topPosition = buttonRect.top - menuHeight - 6;
    } else {
      // 上下空間都不足，選擇空間較大的一側
      if (spaceBelow >= spaceAbove) {
        // 下方空間較大，顯示在下方（可能會被裁剪，但至少可以看到部分選項）
        topPosition = buttonRect.bottom + 6;
        // 限制最大高度，使其不超出視窗
        optionsMenu.style.maxHeight = `${spaceBelow}px`;
        optionsMenu.style.overflowY = 'auto';
      } else {
        // 上方空間較大，顯示在上方
        topPosition = buttonRect.top - menuHeight - 6;
        // 限制最大高度，使其不超出視窗
        optionsMenu.style.maxHeight = `${spaceAbove}px`;
        optionsMenu.style.overflowY = 'auto';
      }
    }
    
    optionsMenu.style.top = `${topPosition}px`;
    optionsMenu.style.right = `${window.innerWidth - buttonRect.right}px`;
    optionsMenu.classList.add('is-open');
    activeDropdowns.add(optionsMenu);
  };

  const toggleOptions = () => {
    if (optionsMenu.classList.contains('is-open')) {
      closeOptions();
      return;
    }
    openOptions();
  };

  // 點擊按鈕顯示選單
  openButton.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleOptions();
  });

  optionsMenu.addEventListener('click', (event) => {
    event.stopPropagation();
  });

  options.forEach((option) => {
    const optionButton = document.createElement('button');
    optionButton.type = 'button';
    optionButton.className = 'open-group-option';
    optionButton.textContent = option.label;
    optionButton.dataset.mode = option.key;
    optionButton.addEventListener('click', async (event) => {
      event.stopPropagation();
      currentMode = option.key;
      setSelectedOption(option.key);
      closeOptions();
      // 點擊選項後開啟
      await openGroupByMode(list, group, currentMode);
    });
    optionsMenu.appendChild(optionButton);
  });

  setSelectedOption(currentMode);

  container.appendChild(openButton);
  container.appendChild(optionsMenu);
  return container;
}

function createOpenListControl(list) {
  const container = document.createElement('div');
  container.className = 'open-list-control';
  let currentMode = 'new';

  // 創建按鈕（參考開啟群組按鈕的設計）
  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'list-action-button list-open-button';
  openButton.title = '開啟清單';
  openButton.setAttribute('aria-label', '開啟清單');

  // 使用 SVG icon
  const openIcon = createSVGIcon('public/open.svg');
  if (openIcon) {
    openButton.appendChild(openIcon);
  }

  const optionsMenu = document.createElement('div');
  optionsMenu.className = 'open-list-options';

  const options = [
    { key: 'new', label: '新視窗' },
    { key: 'current', label: '目前視窗' },
  ];

  const setSelectedOption = (mode) => {
    options.forEach((option) => {
      const optionButton = optionsMenu.querySelector(`.open-list-option[data-mode="${option.key}"]`);
      if (optionButton) {
        optionButton.dataset.active = option.key === mode ? 'true' : 'false';
      }
    });
  };

  const closeOptions = () => {
    optionsMenu.classList.remove('is-open');
    activeDropdowns.delete(optionsMenu);
    // 重置樣式，以便下次打開時重新計算
    optionsMenu.style.maxHeight = '';
    optionsMenu.style.overflowY = '';
  };

  const openOptions = () => {
    closeAllDropdowns();
    // 計算按鈕位置，設置下拉選單位置
    const buttonRect = openButton.getBoundingClientRect();
    
    // 先顯示下拉選單以計算其高度
    optionsMenu.style.display = 'flex';
    optionsMenu.style.visibility = 'hidden';
    const menuHeight = optionsMenu.offsetHeight;
    optionsMenu.style.display = '';
    optionsMenu.style.visibility = '';
    
    // 計算可用空間
    const spaceBelow = window.innerHeight - buttonRect.bottom - 6; // 6px 間距
    const spaceAbove = buttonRect.top - 6; // 6px 間距
    
    let topPosition;
    // 重置樣式
    optionsMenu.style.maxHeight = '';
    optionsMenu.style.overflowY = '';
    
    if (spaceBelow >= menuHeight) {
      // 下方有足夠空間，顯示在按鈕下方
      topPosition = buttonRect.bottom + 6;
    } else if (spaceAbove >= menuHeight) {
      // 下方空間不足，但上方有足夠空間，顯示在按鈕上方
      topPosition = buttonRect.top - menuHeight - 6;
    } else {
      // 上下空間都不足，選擇空間較大的一側
      if (spaceBelow >= spaceAbove) {
        // 下方空間較大，顯示在下方（可能會被裁剪，但至少可以看到部分選項）
        topPosition = buttonRect.bottom + 6;
        // 限制最大高度，使其不超出視窗
        optionsMenu.style.maxHeight = `${spaceBelow}px`;
        optionsMenu.style.overflowY = 'auto';
      } else {
        // 上方空間較大，顯示在上方
        topPosition = buttonRect.top - menuHeight - 6;
        // 限制最大高度，使其不超出視窗
        optionsMenu.style.maxHeight = `${spaceAbove}px`;
        optionsMenu.style.overflowY = 'auto';
      }
    }
    
    optionsMenu.style.top = `${topPosition}px`;
    optionsMenu.style.right = `${window.innerWidth - buttonRect.right}px`;
    optionsMenu.classList.add('is-open');
    activeDropdowns.add(optionsMenu);
  };

  const toggleOptions = () => {
    if (optionsMenu.classList.contains('is-open')) {
      closeOptions();
      return;
    }
    openOptions();
  };

  // 點擊按鈕顯示選單（而不是直接開啟）
  openButton.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleOptions();
  });

  optionsMenu.addEventListener('click', (event) => {
    event.stopPropagation();
  });

  options.forEach((option) => {
    const optionButton = document.createElement('button');
    optionButton.type = 'button';
    optionButton.className = 'open-list-option';
    optionButton.textContent = option.label;
    optionButton.dataset.mode = option.key;
    optionButton.addEventListener('click', async (event) => {
      event.stopPropagation();
      currentMode = option.key;
      setSelectedOption(option.key);
      closeOptions();
      // 點擊選項後直接開啟清單
      await openListByMode(list, currentMode);
    });
    optionsMenu.appendChild(optionButton);
  });

  setSelectedOption(currentMode);

  container.appendChild(openButton);
  container.appendChild(optionsMenu);
  return container;
}

async function openGroupByMode(list, group, mode) {
  const allUrls = [];
  
  // 只處理這個群組內的分頁
  if (group.tabs) {
    group.tabs.forEach((tab) => {
      if (tab.url) {
        allUrls.push({ url: tab.url, groupId: group.id, groupName: group.name, groupColor: group.color });
      }
    });
  }
  
  if (!allUrls.length) {
    showStatus('群組內沒有有效的分頁', 'error');
    return;
  }

  try {
    // 不顯示 loading toast，等待成功或失敗訊息
    if (mode === 'current') {
      await appendUrlsToCurrentWindowWithGroups(allUrls);
      showStatus('已將群組加入目前視窗', 'success');
    } else {
      // 參考開啟清單（新視窗）的機制
      const pageUrl = chrome.runtime.getURL(
        `page.html?autoOpenGroup=${encodeURIComponent(group.id)}&listId=${encodeURIComponent(list.id)}`
      );
      await new Promise((resolve, reject) => {
        chrome.windows.create(
          {
            url: pageUrl,
            focused: true,
            type: 'normal',
          },
          (win) => {
            const err = chrome.runtime.lastError;
            if (err || !win) {
              reject(err || new Error('無法建立新視窗'));
              return;
            }
            resolve(win);
          }
        );
      });
      showStatus('已在新視窗開啟群組（稍候將自動載入分頁與群組）', 'success');
    }
  } catch (error) {
    console.error('開啟群組失敗:', error);
    showStatus('無法開啟群組', 'error');
  }
}

// 建立「移除重複項目」按鈕
function createRemoveDuplicatesButton(list, listSection) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'list-action-button list-remove-duplicates-button';
  button.title = '移除重複分頁';
  button.setAttribute('aria-label', '移除重複');

  // 使用 SVG icon
  const deleteDuplicateIcon = createSVGIcon('public/delete_duplicate.svg');
  if (deleteDuplicateIcon) {
    button.appendChild(deleteDuplicateIcon);
  }

  button.addEventListener('click', (event) => {
    event.stopPropagation();

    const result = findDuplicateTabs(list.id);
    if (result.totalCount === 0) {
      showStatus('沒有重複項目', 'info');
      return;
    }

    showDuplicateRemovalModal(result, list.id);
  });

  return button;
}

// 顯示移除重複項目彈出視窗
function showDuplicateRemovalModal(result, targetListId) {
  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.duplicate-removal-modal');
  if (existingModal) {
    existingModal.closest('.modal-overlay')?.remove();
  }

  const { duplicates, totalCount, targetListName } = result;

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'duplicate-removal-modal';

  // 標題行（標題和說明文字在同一行）
  const titleRow = document.createElement('div');
  titleRow.className = 'modal-title-row';
  titleRow.style.display = 'flex';
  titleRow.style.justifyContent = 'space-between';
  titleRow.style.alignItems = 'center';
  titleRow.style.marginBottom = '16px';
  
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = `移除 ${totalCount} 個重複項目`;
  title.style.margin = '0';
  titleRow.appendChild(title);

  // 說明文字（只顯示清單名稱）
  const description = document.createElement('div');
  description.className = 'modal-description';
  description.textContent = targetListName || '未命名清單';
  description.style.margin = '0';
  description.style.padding = '4px 8px';
  description.style.background = '#eff6ff';
  description.style.borderRadius = '4px';
  description.style.fontSize = '0.9rem';
  description.style.color = '#1e40af';
  titleRow.appendChild(description);
  
  modal.appendChild(titleRow);


  // 重複項目列表
  const duplicatesList = document.createElement('div');
  duplicatesList.className = 'duplicates-list';

  duplicates.forEach((dup) => {
    const duplicateItem = document.createElement('div');
    duplicateItem.className = 'duplicate-item';

    // 分頁標題和位置（同一行）
    const titleRow = document.createElement('div');
    titleRow.className = 'duplicate-title-row';
    titleRow.style.display = 'flex';
    titleRow.style.justifyContent = 'space-between';
    titleRow.style.alignItems = 'center';
    titleRow.style.marginBottom = '4px';
    
    const tabTitle = document.createElement('div');
    tabTitle.className = 'duplicate-tab-title';
    tabTitle.textContent = dup.tab.title || '未命名分頁';
    titleRow.appendChild(tabTitle);

    // 在目標清單中的位置（只在分組時顯示）
    if (dup.targetLocation.locationType !== 'ungrouped') {
    const targetLocation = document.createElement('div');
    targetLocation.className = 'duplicate-location';
    targetLocation.style.fontSize = '0.85rem';
    targetLocation.style.color = '#64748b';
    
    let locationText = '位置：';
      if (dup.targetLocation.locationType === 'group' && dup.targetGroupName) {
      locationText += dup.targetGroupName;
    } else {
      locationText += '群組中';
    }
    targetLocation.textContent = locationText;
      titleRow.appendChild(targetLocation);
    }
    
    duplicateItem.appendChild(titleRow);

    // 分頁 URL
    const tabUrl = document.createElement('div');
    tabUrl.className = 'duplicate-tab-url';
    tabUrl.textContent = dup.tab.url || '';
    duplicateItem.appendChild(tabUrl);

    // 在其他清單中的位置
    const otherListsInfo = document.createElement('div');
    otherListsInfo.className = 'duplicate-other-lists';
    otherListsInfo.style.marginTop = '6px';
    
    const otherListsText = dup.otherLists.map((other) => {
      // 如果未分組，只顯示清單名稱
      if (other.location.locationType === 'ungrouped') {
        return `「${other.listName}」`;
      }
      // 如果分組，顯示清單名稱和位置
      let locationText = '';
      if (other.location.locationType === 'group' && other.groupName) {
        locationText = other.groupName;
      } else {
        locationText = '群組中';
      }
      return `「${other.listName}」(${locationText})`;
    }).join('、');
    
    otherListsInfo.textContent = `重複於：${otherListsText}`;
    duplicateItem.appendChild(otherListsInfo);

    duplicatesList.appendChild(duplicateItem);
  });

  modal.appendChild(duplicatesList);

  // 操作按鈕容器
  const actions = document.createElement('div');
  actions.className = 'modal-actions';

  // 從此清單移除按鈕
  const removeFromTargetButton = document.createElement('button');
  removeFromTargetButton.type = 'button';
  removeFromTargetButton.className = 'modal-button modal-button-primary';
  removeFromTargetButton.textContent = '從此清單移除';
  removeFromTargetButton.title = `從「${targetListName}」中移除 ${totalCount} 個重複項目`;
  removeFromTargetButton.addEventListener('click', async () => {
    closeModal();
    await handleRemoveDuplicates(targetListId, 'remove-from-target', duplicates);
  });

  // 從其他清單移除按鈕
  const removeFromOthersButton = document.createElement('button');
  removeFromOthersButton.type = 'button';
  removeFromOthersButton.className = 'modal-button modal-button-secondary';
  removeFromOthersButton.textContent = '從其他清單移除';
  removeFromOthersButton.title = '從其他清單中移除重複項目';
  removeFromOthersButton.addEventListener('click', async () => {
    closeModal();
    await handleRemoveDuplicates(targetListId, 'remove-from-others', duplicates);
  });

  // 取消按鈕
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'modal-button modal-button-cancel';
  cancelButton.textContent = '取消';

  actions.appendChild(removeFromTargetButton);
  actions.appendChild(removeFromOthersButton);
  actions.appendChild(cancelButton);
  modal.appendChild(actions);

  // 關閉彈出視窗的函數
  const closeModal = () => {
    overlay.remove();
    document.removeEventListener('keydown', handleEscKey);
  };

  cancelButton.addEventListener('click', closeModal);

  // 點擊遮罩層關閉
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeModal();
    }
  });

  // ESC 鍵關閉
  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  };
  document.addEventListener('keydown', handleEscKey);

  // 添加到頁面
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

// 處理移除重複項目
async function handleRemoveDuplicates(targetListId, action, duplicates) {
  try {
    // 不顯示 loading toast，等待成功或失敗訊息

    const response = await chrome.runtime.sendMessage({
      type: 'remove-duplicate-tabs',
      targetListId,
      action,
      duplicates
    });

    if (response && response.status === 'ok') {
      const removedCount = response.removedCount || 0;
      
      if (action === 'remove-from-target') {
        showStatus(`已從此清單移除 ${removedCount} 個項目`, 'success');
      } else if (action === 'remove-from-others') {
        showStatus(`已從其他清單移除 ${removedCount} 個項目`, 'success');
      } else {
        showStatus(`已移除 ${removedCount} 個項目`, 'success');
      }

      // 重新載入所有清單以更新 UI
      await fetchAllLists(false); // 不清除狀態訊息
    } else {
      const errorMsg = response?.message || '未知錯誤';
      showStatus(`移除失敗：${errorMsg}`, 'error');
    }
  } catch (error) {
    console.error('移除重複項目失敗:', error);
    showStatus('移除重複項目時發生錯誤', 'error');
  }
}

// 建立「合併清單」按鈕
function createMergeListButton(list, listSection) {
  // 暫存清單不顯示合併按鈕
  if (isStashList(list)) {
    return document.createElement('div');
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'list-action-button list-merge-button';
  button.title = '合併清單';
  button.setAttribute('aria-label', '合併清單');

  // 使用 SVG icon
  const mergeIcon = createSVGIcon('public/merge.svg');
  if (mergeIcon) {
    button.appendChild(mergeIcon);
  }

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    showMergeListModal(list.id);
  });

  return button;
}

// 顯示合併清單彈出視窗
function showMergeListModal(sourceListId) {
  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.merge-list-modal');
  if (existingModal) {
    existingModal.closest('.modal-overlay')?.remove();
  }

  // 取得來源清單
  const sourceList = allLists.find((l) => l.id === sourceListId);
  if (!sourceList) {
    showStatus('找不到來源清單', 'error');
    return;
  }

  // 檢查來源清單是否有分頁（優先使用新結構 items）
  let hasTabs = false;
  
  // 優先檢查新的 items 結構
  if (sourceList.items && Array.isArray(sourceList.items)) {
    for (const item of sourceList.items) {
      if (item.tabs && Array.isArray(item.tabs) && item.tabs.length > 0) {
        hasTabs = true;
        break;
      }
    }
  }
  
  // 向後兼容：檢查舊結構
  if (!hasTabs) {
  // 檢查 ungroupedTabs
  if (sourceList.ungroupedTabs && Array.isArray(sourceList.ungroupedTabs) && sourceList.ungroupedTabs.length > 0) {
    hasTabs = true;
  }
  
  // 檢查所有群組中的分頁
  if (!hasTabs && sourceList.groups && Array.isArray(sourceList.groups)) {
    for (const group of sourceList.groups) {
      if (group.tabs && Array.isArray(group.tabs) && group.tabs.length > 0) {
        hasTabs = true;
        break;
      }
    }
  }
  
    // 向後相容：檢查更舊結構 list.tabs
  if (!hasTabs && sourceList.tabs && Array.isArray(sourceList.tabs) && sourceList.tabs.length > 0) {
    hasTabs = true;
    }
  }
  
  if (!hasTabs) {
    showStatus('來源清單為空，無法合併', 'error');
    return;
  }

  // 過濾出可合併的清單（排除暫存清單和來源清單本身）
  const availableLists = allLists.filter((list) => {
    return !isStashList(list) && list.id !== sourceListId;
  });

  if (availableLists.length === 0) {
    showStatus('沒有可合併的清單', 'info');
    return;
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'merge-list-modal';

  // 標題行（標題和說明文字在同一行）
  const titleRow = document.createElement('div');
  titleRow.className = 'modal-title-row';
  titleRow.style.display = 'flex';
  titleRow.style.justifyContent = 'space-between';
  titleRow.style.alignItems = 'center';
  titleRow.style.marginBottom = '16px';
  
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '合併清單';
  title.style.margin = '0';
  titleRow.appendChild(title);

  // 說明文字（只顯示清單名稱）
  const description = document.createElement('div');
  description.className = 'modal-description';
  description.textContent = sourceList.name || '未命名清單';
  description.style.margin = '0';
  description.style.padding = '4px 8px';
  description.style.background = '#eff6ff';
  description.style.borderRadius = '4px';
  description.style.fontSize = '0.9rem';
  description.style.color = '#1e40af';
  titleRow.appendChild(description);
  
  modal.appendChild(titleRow);

  // 清單選項容器
  const listsContainer = document.createElement('div');
  listsContainer.className = 'merge-list-options';

  let selectedTargetId = null;

  // 操作按鈕容器（先建立按鈕，以便在事件處理器中引用）
  const actions = document.createElement('div');
  actions.className = 'modal-actions';

  const mergeToTargetButton = document.createElement('button');
  mergeToTargetButton.type = 'button';
  mergeToTargetButton.className = 'modal-button modal-button-primary';
  mergeToTargetButton.textContent = '合併過去';
  mergeToTargetButton.title = '將此清單的分頁合併到選中的清單';
  mergeToTargetButton.disabled = true;
  mergeToTargetButton.addEventListener('click', async () => {
    if (!selectedTargetId) {
      showStatus('請先選擇要合併的清單', 'info');
      return;
    }
    closeModal();
    await handleMergeLists(sourceListId, selectedTargetId, 'merge-to-target');
  });

  const mergeToSourceButton = document.createElement('button');
  mergeToSourceButton.type = 'button';
  mergeToSourceButton.className = 'modal-button modal-button-secondary';
  mergeToSourceButton.textContent = '合併回來';
  mergeToSourceButton.title = '將選中清單的分頁合併到此清單';
  mergeToSourceButton.disabled = true;
  mergeToSourceButton.addEventListener('click', async () => {
    if (!selectedTargetId) {
      showStatus('請先選擇要合併的清單', 'info');
      return;
    }
    closeModal();
    await handleMergeLists(sourceListId, selectedTargetId, 'merge-to-source');
  });

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'modal-button modal-button-cancel';
  cancelButton.textContent = '取消';

  // 顯示每個可合併的清單
  availableLists.forEach((list) => {
    const listItem = document.createElement('div');
    listItem.className = 'merge-list-item';
    listItem.dataset.listId = list.id;

    const listName = document.createElement('div');
    listName.className = 'merge-list-item-name';
    listName.textContent = list.name || '未命名清單';
    listItem.appendChild(listName);

    const listInfo = document.createElement('div');
    listInfo.className = 'merge-list-item-info';
    
    // 計算群組數量和總分頁數量（優先使用新的 items 結構）
    let groupCount = 0;
    let totalTabCount = 0;
    
    // 優先使用新的 items 結構
    if (list.items && Array.isArray(list.items)) {
      list.items.forEach((item) => {
        if (item.type === 'group') {
          // 群組
          groupCount++;
          if (item.tabs && Array.isArray(item.tabs)) {
            totalTabCount += item.tabs.length;
          }
        } else if (item.type === 'ungroup') {
          // 未分組分頁（每個 ungroup item 只有一個 tab）
          if (item.tabs && Array.isArray(item.tabs) && item.tabs.length > 0) {
            totalTabCount += 1;
          }
        }
      });
    } else {
      // 向後兼容：使用舊結構
      // 計算群組數量
      groupCount = (list.groups && Array.isArray(list.groups)) ? list.groups.length : 0;
    
    // 計算未分組分頁數量
    if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs)) {
      totalTabCount += list.ungroupedTabs.length;
    }
    
    // 計算所有群組中的分頁數量
    if (list.groups && Array.isArray(list.groups)) {
      list.groups.forEach((group) => {
        if (group.tabs && Array.isArray(group.tabs)) {
          totalTabCount += group.tabs.length;
        }
      });
    }
    
      // 向後相容：檢查更舊結構 list.tabs
    if (totalTabCount === 0 && list.tabs && Array.isArray(list.tabs)) {
      totalTabCount = list.tabs.length;
      }
    }
    
    // 顯示格式：X個群組、X個分頁
    const infoParts = [];
    if (groupCount > 0) {
      infoParts.push(`${groupCount} 個群組`);
    }
    infoParts.push(`${totalTabCount} 個分頁`);
    listInfo.textContent = infoParts.join('、');
    
    listItem.appendChild(listInfo);

    // 點擊選擇清單
    listItem.addEventListener('click', () => {
      // 移除其他項目的選中狀態
      listsContainer.querySelectorAll('.merge-list-item').forEach((item) => {
        item.classList.remove('selected');
      });
      // 標記當前選中
      listItem.classList.add('selected');
      selectedTargetId = list.id;

      // 啟用合併按鈕
      mergeToTargetButton.disabled = false;
      mergeToSourceButton.disabled = false;
    });

    listsContainer.appendChild(listItem);
  });

  modal.appendChild(listsContainer);

  // 設定取消按鈕的事件處理器
  cancelButton.addEventListener('click', () => {
    closeModal();
  });

  actions.appendChild(mergeToTargetButton);
  actions.appendChild(mergeToSourceButton);
  actions.appendChild(cancelButton);
  modal.appendChild(actions);

  // 關閉彈出視窗的函數
  const closeModal = () => {
    overlay.remove();
    modal.remove();
    document.removeEventListener('keydown', handleEscKey);
  };

  // 點擊遮罩層關閉
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeModal();
    }
  });

  // ESC 鍵關閉
  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  };
  document.addEventListener('keydown', handleEscKey);

  // 添加到頁面
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

// 顯示移動至其他清單彈出視窗
function showMoveToListModal(sourceListId, itemInfo) {
  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.merge-list-modal');
  if (existingModal) {
    existingModal.closest('.modal-overlay')?.remove();
  }

  // 取得來源清單
  const sourceList = allLists.find((l) => l.id === sourceListId);
  if (!sourceList) {
    showStatus('找不到來源清單', 'error');
    return;
  }

  // 取得要移動的項目名稱
  let itemName = '';
  if (itemInfo.type === 'group') {
    itemName = itemInfo.group?.name || '未命名群組';
  } else if (itemInfo.type === 'tab') {
    itemName = itemInfo.tab?.title || itemInfo.tab?.url || '未命名分頁';
  }

  // 過濾出可移動到的清單（排除暫存清單和來源清單本身）
  const availableLists = allLists.filter((list) => {
    return !isStashList(list) && list.id !== sourceListId;
  });

  if (availableLists.length === 0) {
    showStatus('沒有可移動到的清單', 'info');
    return;
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'merge-list-modal';

  // 標題行（標題和說明文字在同一行）
  const titleRow = document.createElement('div');
  titleRow.className = 'modal-title-row';
  titleRow.style.display = 'flex';
  titleRow.style.justifyContent = 'space-between';
  titleRow.style.alignItems = 'center';
  titleRow.style.marginBottom = '16px';
  
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '移動至其他清單';
  title.style.margin = '0';
  titleRow.appendChild(title);

  // 說明文字（顯示要移動的項目名稱）
  const description = document.createElement('div');
  description.className = 'modal-description';
  description.textContent = itemName;
  description.style.margin = '0';
  description.style.padding = '4px 8px';
  description.style.background = '#eff6ff';
  description.style.borderRadius = '4px';
  description.style.fontSize = '0.9rem';
  description.style.color = '#1e40af';
  titleRow.appendChild(description);
  
  modal.appendChild(titleRow);

  // 清單選項容器
  const listsContainer = document.createElement('div');
  listsContainer.className = 'merge-list-options';

  let selectedTargetId = null;

  // 操作按鈕容器（先建立按鈕，以便在事件處理器中引用）
  const actions = document.createElement('div');
  actions.className = 'modal-actions';

  const moveButton = document.createElement('button');
  moveButton.type = 'button';
  moveButton.className = 'modal-button modal-button-primary';
  moveButton.textContent = '移動';
  moveButton.title = '將項目移動到選中的清單';
  moveButton.disabled = true;
  moveButton.addEventListener('click', async () => {
    if (selectedTargetId) {
      await handleMoveToOtherList(sourceListId, selectedTargetId, itemInfo);
      closeModal();
    }
  });

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'modal-button modal-button-cancel';
  cancelButton.textContent = '取消';
  cancelButton.title = '取消移動';

  // 顯示每個可移動到的清單
  availableLists.forEach((list) => {
    const listItem = document.createElement('div');
    listItem.className = 'merge-list-item';

    const listName = document.createElement('div');
    listName.className = 'merge-list-item-name';
    listName.textContent = list.name || '未命名清單';
    listItem.appendChild(listName);

    const listInfo = document.createElement('div');
    listInfo.className = 'merge-list-item-info';
    
    // 計算群組數量和分頁數量
    let groupCount = 0;
    let totalTabCount = 0;
    
    // 優先使用新結構 items
    if (list.items && Array.isArray(list.items)) {
      list.items.forEach((item) => {
        if (item.type === 'group') {
          groupCount++;
          if (item.tabs && Array.isArray(item.tabs)) {
            totalTabCount += item.tabs.length;
          }
        } else if (item.type === 'ungroup') {
          if (item.tabs && Array.isArray(item.tabs) && item.tabs.length > 0) {
            totalTabCount += item.tabs.length;
          }
        }
      });
    }
    
    // 向後兼容：檢查舊結構
    if (groupCount === 0 && totalTabCount === 0) {
      // 檢查 ungroupedTabs
      if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs)) {
        totalTabCount += list.ungroupedTabs.length;
      }
      
      // 計算所有群組中的分頁數量
      if (list.groups && Array.isArray(list.groups)) {
        list.groups.forEach((group) => {
          groupCount++;
          if (group.tabs && Array.isArray(group.tabs)) {
            totalTabCount += group.tabs.length;
          }
        });
      }
      
      // 向後相容：檢查更舊結構 list.tabs
      if (totalTabCount === 0 && list.tabs && Array.isArray(list.tabs)) {
        totalTabCount = list.tabs.length;
      }
    }
    
    // 顯示格式：X個群組、X個分頁
    const infoParts = [];
    if (groupCount > 0) {
      infoParts.push(`${groupCount} 個群組`);
    }
    infoParts.push(`${totalTabCount} 個分頁`);
    listInfo.textContent = infoParts.join('、');
    
    listItem.appendChild(listInfo);

    // 點擊選擇清單
    listItem.addEventListener('click', () => {
      // 移除其他項目的選中狀態
      listsContainer.querySelectorAll('.merge-list-item').forEach((item) => {
        item.classList.remove('selected');
      });
      // 標記當前選中
      listItem.classList.add('selected');
      selectedTargetId = list.id;

      // 啟用移動按鈕
      moveButton.disabled = false;
    });

    listsContainer.appendChild(listItem);
  });

  modal.appendChild(listsContainer);

  // 設定取消按鈕的事件處理器
  cancelButton.addEventListener('click', () => {
    closeModal();
  });

  actions.appendChild(moveButton);
  actions.appendChild(cancelButton);
  modal.appendChild(actions);

  // 關閉彈出視窗的函數
  const closeModal = () => {
    overlay.remove();
    modal.remove();
    document.removeEventListener('keydown', handleEscKey);
  };

  // 點擊遮罩層關閉
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeModal();
    }
  });

  // ESC 鍵關閉
  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  };
  document.addEventListener('keydown', handleEscKey);

  // 添加到頁面
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

// 處理移動至其他清單的邏輯
async function handleMoveToOtherList(sourceListId, targetListId, itemInfo) {
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'move-item-to-list',
      sourceListId: sourceListId,
      targetListId: targetListId,
      itemType: itemInfo.type,
      location: itemInfo.location, // 用於分頁
      groupId: itemInfo.groupId, // 用於群組
      group: itemInfo.group // 用於群組
    });
    
    if (response?.status === 'ok') {
      // 更新清單資料
      if (response.lists) {
        allLists = response.lists;
        if (response.currentListId !== undefined) {
          currentListId = response.currentListId;
        }
      }
      
      // 顯示成功訊息
      const itemName = itemInfo.type === 'group' 
        ? (itemInfo.group?.name || '未命名群組')
        : (itemInfo.tab?.title || itemInfo.tab?.url || '未命名分頁');
      const targetList = allLists.find(l => l.id === targetListId);
      const targetName = targetList?.name || '未命名清單';
      
      showStatus(`已將「${itemName}」移動至「${targetName}」`, 'success');
      
      // 重新渲染所有清單
      await fetchAllLists(false);
    } else {
      throw new Error(response?.message || '移動失敗');
    }
  } catch (error) {
    console.error('移動項目失敗:', error);
    showStatus(error instanceof Error ? error.message : '無法移動項目', 'error');
  }
}

// 處理合併清單的邏輯
async function handleMergeLists(sourceListId, targetListId, mergeDirection) {
  // 取得來源和目標清單資訊（用於顯示訊息）
  const sourceList = allLists.find((l) => l.id === sourceListId);
  const targetList = allLists.find((l) => l.id === targetListId);
  
  if (!sourceList || !targetList) {
    showStatus('找不到清單', 'error');
    return;
  }
  
  // 不顯示 loading toast，等待成功或失敗訊息
  
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'merge-lists',
      sourceListId,
      targetListId,
      mergeDirection
    });
    
    if (response?.status === 'ok') {
      // 更新清單資料
      if (response.lists) {
        allLists = response.lists;
        if (response.currentListId !== undefined) {
          currentListId = response.currentListId;
        }
      }
      
      // 顯示成功訊息
      const sourceName = sourceList.name || '未命名清單';
      const targetName = targetList.name || '未命名清單';
      const mergedCount = response.mergedCount || 0;
      
      let successMessage = '';
      if (mergeDirection === 'merge-to-target') {
        successMessage = `已將「${sourceName}」合併到「${targetName}」（共 ${mergedCount} 個分頁）`;
      } else {
        successMessage = `已將「${targetName}」合併到「${sourceName}」（共 ${mergedCount} 個分頁）`;
      }
      
      showStatus(successMessage, 'success');
      
      // 重新渲染所有清單
      await fetchAllLists(false);
    } else {
      throw new Error(response?.message || '合併失敗');
    }
  } catch (error) {
    console.error('合併清單失敗:', error);
    showStatus(error instanceof Error ? error.message : '無法合併清單', 'error');
  }
}

async function openListByMode(list, mode) {
  // 使用 buildVisualOrder 來取得正確的視覺順序
  const visualOrder = buildVisualOrder(list);
  const allUrls = [];
  
  // 按照視覺順序建立 URL 列表
  visualOrder.forEach((unit) => {
    if (unit.type === 'tab') {
      // 未分組的分頁
      if (unit.data.url) {
        allUrls.push({ url: unit.data.url, groupId: null, groupName: null, groupColor: null });
      }
    } else if (unit.type === 'group') {
      // 群組中的分頁
      const group = unit.data;
      if (group.tabs) {
        group.tabs.forEach((tab) => {
          if (tab.url) {
            allUrls.push({ url: tab.url, groupId: group.id, groupName: group.name, groupColor: group.color });
          }
        });
      }
    }
  });

  if (!allUrls.length) {
    showStatus('清單內沒有有效的分頁', 'error');
    return;
  }

  try {
    // 不顯示 loading toast，等待成功或失敗訊息
    if (mode === 'current') {
      // 取得當前視窗 ID
      const currentWindow = await new Promise((resolve, reject) => {
        chrome.windows.getCurrent({ populate: false }, (win) => {
          const err = chrome.runtime.lastError;
          if (err || !win) {
            reject(err || new Error('無法取得當前視窗'));
            return;
          }
          resolve(win);
        });
      });

      await appendUrlsToCurrentWindowWithGroups(allUrls);
      
      // 註冊父清單
      try {
        await chrome.runtime.sendMessage({
          type: 'register-parent-list',
          windowId: currentWindow.id,
          listId: list.id
        });
      } catch (error) {
        console.error('註冊父清單失敗:', error);
        // 不影響主要功能，只記錄錯誤
      }
      
      showStatus('已將清單加入目前視窗', 'success');
    } else {
      const pageUrl = chrome.runtime.getURL(
        `page.html?autoOpenList=${encodeURIComponent(list.id)}`
      );

      const win = await new Promise((resolve, reject) => {
        chrome.windows.create(
          {
            url: pageUrl,
            focused: true,
            type: 'normal',
          },
          (createdWin) => {
            const err = chrome.runtime.lastError;
            if (err || !createdWin) {
              reject(err || new Error('無法建立新視窗'));
              return;
            }
            resolve(createdWin);
          }
        );
      });
     
      // 註冊父清單
      try {
        await chrome.runtime.sendMessage({
          type: 'register-parent-list',
          windowId: win.id,
          listId: list.id
        });
      } catch (error) {
        console.error('註冊父清單失敗:', error);
      }
     
      showStatus('已在新視窗開啟清單（稍候將自動載入分頁與群組）', 'success');
    }
  } catch (error) {
    console.error('開啟清單失敗:', error);
    showStatus('無法開啟清單', 'error');
  }
}

function openUrlsInNewWindow(urls) {
  return new Promise((resolve, reject) => {
    chrome.windows.create({ url: urls }, (win) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(err);
        return;
      }
      resolve(win);
    });
  });
}

async function openUrlsInNewWindowWithGroups(urlsWithGroups) {
  const currentWindow = await new Promise((resolve) => {
    chrome.windows.getCurrent({ populate: false }, resolve);
  });
  const currentWindowId = currentWindow?.id;
  
  const urlList = urlsWithGroups.map((item) => item.url);
  const firstUrl = urlList[0];
  const restUrls = urlList.slice(1);
  
  const win = await new Promise((resolve, reject) => {
    chrome.windows.create({ 
      url: firstUrl,
      focused: true,
      type: 'normal'
    }, (w) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(err);
        return;
      }
      resolve(w);
    });
  });

  const createdTabsWithInfo = [];
  
  const firstTab = await new Promise((resolve) => {
    chrome.tabs.query({ windowId: win.id, active: true }, (tabs) => {
      resolve(tabs[0]);
    });
  });
  if (firstTab) {
    createdTabsWithInfo.push({
      tab: firstTab,
      originalUrl: firstUrl,
      groupId: urlsWithGroups[0]?.groupId || null,
      groupName: urlsWithGroups[0]?.groupName || null,
      groupColor: urlsWithGroups[0]?.groupColor || null
    });
  }
  
  for (let i = 0; i < restUrls.length; i++) {
    const url = restUrls[i];
    const urlInfo = urlsWithGroups[i + 1]; 
    
    const tab = await new Promise((resolve, reject) => {
      chrome.tabs.create({ 
        windowId: win.id, 
        url: url, 
        active: false 
      }, (t) => {
        const err = chrome.runtime.lastError;
        if (err) {
          reject(err);
          return;
        }
        resolve(t);
      });
    });
    
    if (tab.windowId !== win.id) {
      await new Promise((resolve) => {
        chrome.tabs.move(tab.id, { windowId: win.id, index: -1 }, resolve);
      });
      const updatedTab = await new Promise((resolve) => {
        chrome.tabs.get(tab.id, resolve);
      });
      createdTabsWithInfo.push({
        tab: updatedTab || tab,
        originalUrl: url,
        groupId: urlInfo?.groupId || null,
        groupName: urlInfo?.groupName || null,
        groupColor: urlInfo?.groupColor || null
      });
    } else {
      createdTabsWithInfo.push({
        tab: tab,
        originalUrl: url,
        groupId: urlInfo?.groupId || null,
        groupName: urlInfo?.groupName || null,
        groupColor: urlInfo?.groupColor || null
      });
    }
    
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  await new Promise((resolve) => setTimeout(resolve, 1000));
  
  const allTabs = await new Promise((resolve) => {
    chrome.tabs.query({}, resolve);
  });
  
  const createdTabIds = new Set(createdTabsWithInfo.map(item => item.tab.id));
  const tabsInCurrentWindow = allTabs.filter(t => 
    t.windowId === currentWindowId && 
    createdTabIds.has(t.id)
  );
  
  for (const tab of tabsInCurrentWindow) {
    await new Promise((resolve) => {
      chrome.tabs.move(tab.id, { windowId: win.id, index: -1 }, resolve);
    });
  }
  
  await new Promise((resolve) => setTimeout(resolve, 500));
  
  const groupMap = new Map();
  
  for (const item of createdTabsWithInfo) {
    const currentTab = await new Promise((resolve) => {
      chrome.tabs.get(item.tab.id, resolve);
    });
    
    if (!currentTab || currentTab.windowId !== win.id) {
      continue;
    }
    
    if (item.groupId) {
      if (!groupMap.has(item.groupId)) {
        groupMap.set(item.groupId, {
          name: item.groupName,
          color: item.groupColor,
          tabIds: []
        });
      }
      groupMap.get(item.groupId).tabIds.push(currentTab.id);
    }
  }
  
  const allTabsInNewWindow = await new Promise((resolve) => {
    chrome.tabs.query({ windowId: win.id }, resolve);
  });
  
  if (allTabsInNewWindow.length === 0) return;
  
  await new Promise((resolve) => {
    chrome.tabs.update(allTabsInNewWindow[0].id, { active: true }, resolve);
  });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  
  await new Promise((resolve) => {
    chrome.windows.update(win.id, { focused: true }, resolve);
  });
  await new Promise((resolve) => setTimeout(resolve, 800));
  
  const groupIdToChromeGroupId = new Map();
  
  // 按順序創建群組，每個群組之間添加延遲以避免競態條件（特別是當有多個相同名稱/顏色的群組時）
  const groupEntries = Array.from(groupMap.entries());
  for (let i = 0; i < groupEntries.length; i++) {
    const [groupId, groupInfo] = groupEntries[i];
    if (groupInfo.tabIds.length === 0) continue;
    
    try {
      const tabDetails = await Promise.all(
        groupInfo.tabIds.map(id => 
          new Promise((resolve) => chrome.tabs.get(id, resolve))
        )
      );
      
      const allInNewWindow = tabDetails.every(t => t && t.windowId === win.id);
      if (!allInNewWindow) {
        for (const tab of tabDetails) {
          if (tab.windowId !== win.id) {
            await new Promise((resolve) => {
              chrome.tabs.move(tab.id, { windowId: win.id, index: -1 }, resolve);
            });
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      
      const tabIdsToGroup = tabDetails.map(t => t.id);
      
      const chromeGroupId = await new Promise((resolve, reject) => {
        chrome.tabs.group({ tabIds: tabIdsToGroup }, (id) => {
          const err = chrome.runtime.lastError;
          if (err) {
            reject(err);
            return;
          }
          resolve(id);
        });
      });
      
      // 等待群組創建完成後再更新（避免競態條件，特別是當有多個相同名稱/顏色的群組時）
      await new Promise((resolve) => setTimeout(resolve, 300));
      
      groupIdToChromeGroupId.set(groupId, {
        chromeGroupId,
        tabIds: tabIdsToGroup,
        name: groupInfo.name,
        color: groupInfo.color
      });
      
      await new Promise((resolve) => {
        chrome.tabGroups.update(chromeGroupId, {
          title: groupInfo.name,
          color: groupInfo.color
        }, resolve);
      });

      // 如果不是最後一個群組，添加額外延遲以確保 Chrome API 完全處理完成
      if (i < groupEntries.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      
    } catch (error) {
      console.error(`Failed to create group ${groupId}:`, error);
    }
  }
  
  for (const [groupId, groupInfo] of groupIdToChromeGroupId) {
    try {
      const currentTabs = await Promise.all(
        groupInfo.tabIds.map(id => 
          new Promise((resolve) => chrome.tabs.get(id, resolve))
        )
      );
      
      const allInNewWindow = currentTabs.every(t => t && t.windowId === win.id);
      if (allInNewWindow) continue;
      
      const movePromises = currentTabs.map(tab => 
        new Promise((resolve) => {
          chrome.tabs.move(tab.id, { windowId: win.id, index: -1 }, resolve);
        })
      );
      
      await Promise.all(movePromises);
      await new Promise((resolve) => setTimeout(resolve, 500));
      
    } catch (error) {
      console.error(`Failed to move group ${groupId}:`, error);
    }
  }
}

function appendUrlsToCurrentWindow(urls) {
  return new Promise((resolve, reject) => {
    chrome.windows.getCurrent({ populate: false }, (win) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(err);
        return;
      }
      (async () => {
        try {
          for (const url of urls) {
            await new Promise((tabResolve, tabReject) => {
              chrome.tabs.create({ windowId: win.id, url, active: false }, (tab) => {
                const tabErr = chrome.runtime.lastError;
                if (tabErr) {
                  tabReject(tabErr);
                  return;
                }
                tabResolve(tab);
              });
            });
          }
          resolve();
        } catch (tabError) {
          reject(tabError);
        }
      })();
    });
  });
}

async function appendUrlsToCurrentWindowWithGroups(urlsWithGroups) {
  return new Promise((resolve, reject) => {
    chrome.windows.getCurrent({ populate: false }, async (win) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(err);
    return;
  }
      try {
        const createdTabs = [];
        for (const item of urlsWithGroups) {
          const tab = await new Promise((tabResolve, tabReject) => {
            chrome.tabs.create({ windowId: win.id, url: item.url, active: false }, (t) => {
              const tabErr = chrome.runtime.lastError;
              if (tabErr) {
                tabReject(tabErr);
    return;
  }
              tabResolve(t);
            });
          });
          createdTabs.push({
            tab,
            groupId: item.groupId,
            groupName: item.groupName,
            groupColor: item.groupColor,
          });
        }

        await new Promise((r) => setTimeout(r, 500));

        const groupMap = new Map();
        createdTabs.forEach((item) => {
          if (item.groupId) {
            if (!groupMap.has(item.groupId)) {
              groupMap.set(item.groupId, {
                name: item.groupName,
                color: item.groupColor,
                tabIds: []
              });
    }
            groupMap.get(item.groupId).tabIds.push(item.tab.id);
          }
        });

        // 按順序創建群組，每個群組之間添加延遲以避免競態條件（特別是當有多個相同名稱/顏色的群組時）
        const groupEntries = Array.from(groupMap.entries());
        for (let i = 0; i < groupEntries.length; i++) {
          const [groupId, groupInfo] = groupEntries[i];
          if (groupInfo.tabIds.length > 0) {
            try {
              const chromeGroupId = await new Promise((groupResolve, groupReject) => {
                chrome.tabs.group({ tabIds: groupInfo.tabIds }, (id) => {
                  const err = chrome.runtime.lastError;
                  if (err) {
                    groupReject(err);
                    return;
                  }
                  groupResolve(id);
                });
              });

              // 等待群組創建完成後再更新（避免競態條件，特別是當有多個相同名稱/顏色的群組時）
              await new Promise((resolve) => setTimeout(resolve, 300));

              await new Promise((updateResolve) => {
                chrome.tabGroups.update(chromeGroupId, {
                  title: groupInfo.name,
                  color: groupInfo.color
                }, updateResolve);
              });

              // 如果不是最後一個群組，添加額外延遲以確保 Chrome API 完全處理完成
              if (i < groupEntries.length - 1) {
                await new Promise((resolve) => setTimeout(resolve, 200));
              }
            } catch (error) {
              console.error(`建立群組失敗 (groupId: ${groupId}):`, error);
            }
          }
        }

        resolve();
      } catch (tabError) {
        reject(tabError);
      }
    });
  });
}

// ========== 左側欄清單目錄功能 ==========

/**
 * 滾動到指定的清單位置
 */
function scrollToListItem(listId) {
  if (!isPageView) return;
  
  // 檢查是否為暫存清單
  const list = allLists.find((l) => l.id === listId);
  if (isStashList(list)) {
    // 暫存清單：滾動到頁面頂端
    const mainContent = document.getElementById('main-content');
    if (mainContent) {
      mainContent.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }
  
  const listSection = document.querySelector(`.list-section[data-list-id="${listId}"]`);
  if (!listSection) {
    return;
  }
  
  // 滾動到清單位置，留出一些頂部空間
  listSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * 滾動到指定的群組位置
 */
function scrollToGroupItem(listId, groupId) {
  if (!isPageView) return;
  
  const groupHeader = document.querySelector(`.group-header[data-group-id="${groupId}"]`);
  if (groupHeader) {
    // 獲取 header 的高度（考慮 sticky header）
    const mainContent = document.getElementById('main-content');
    const header = mainContent?.querySelector('header');
    let headerHeight = 0;
    if (header) {
      const headerRect = header.getBoundingClientRect();
      headerHeight = headerRect.height;
    }
    
    // 計算目標位置：群組標題的位置減去 header 高度，再加上一些額外的間距
    const groupRect = groupHeader.getBoundingClientRect();
    const mainContentRect = mainContent?.getBoundingClientRect() || { top: 0 };
    const currentScrollTop = mainContent?.scrollTop || 0;
    
    // 計算目標滾動位置：群組相對於 main-content 的位置，減去 header 高度和額外間距
    const targetScrollTop = currentScrollTop + groupRect.top - mainContentRect.top - headerHeight - 8;
    
    // 平滑滾動到目標位置
    if (mainContent) {
      mainContent.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'smooth' });
    }
    return;
  }
  
  // 如果找不到群組標題，滾動到清單位置
  scrollToListItem(listId);
}

/**
 * 渲染左側欄清單目錄
 */
function renderSidebar() {
  if (!isPageView || !listNavigationEl) return;
  
  listNavigationEl.innerHTML = '';
  
  // 過濾和排序清單（與 renderAllLists 邏輯一致）
  const visibleLists = allLists.filter((list) => {
    if (isStashList(list)) {
      // 優先使用最新結構（items）
      if (list.items && Array.isArray(list.items)) {
        return list.items.some(item => {
          if (item.type === 'ungroup') {
            return item.tabs && item.tabs.length > 0;
          }
          return false;
        });
      }
      // 向後兼容：使用舊結構
      return list.ungroupedTabs && list.ungroupedTabs.length > 0;
    }
    return true;
  });
  
  const sortedLists = visibleLists.sort((a, b) => {
    const aIsStash = isStashList(a);
    const bIsStash = isStashList(b);
    
    if (aIsStash && !bIsStash) return -1;
    if (!aIsStash && bIsStash) return 1;
    return 0;
  });
  
  if (sortedLists.length === 0) {
    return; // 空狀態由 CSS 處理
  }
  
  sortedLists.forEach((list) => {
    const listItem = document.createElement('div');
    listItem.className = 'sidebar-list-item';
    if (isStashList(list)) {
      listItem.classList.add('stash-list');
    }
    listItem.dataset.listId = list.id;
    
    // 清單項目標題
    const header = document.createElement('button');
    header.className = 'list-item-header';
    
    // 當前清單預設展開，其他清單預設折疊
    const isCurrentList = list.id === currentListId;
    const isCollapsed = sidebarCollapsedLists.has(list.id);
    
    // 如果清單不在 collapsed 集合中，且不是當前清單，則預設折疊
    if (!isCollapsed && !isCurrentList) {
      sidebarCollapsedLists.add(list.id);
      header.classList.add('collapsed');
    } else if (isCollapsed) {
      header.classList.add('collapsed');
    }
    
    // 設置 active 狀態
    if (focusedListId === list.id && !focusedGroupId) {
      header.classList.add('active');
    } else if (isCurrentList && !focusedListId) {
      // 如果沒有明確的焦點，當前清單應該高亮
      header.classList.add('active');
    } else if (!focusedListId && !currentListId && isStashList(list)) {
      // 如果沒有明確的焦點且沒有當前清單，暫存清單應該高亮
      header.classList.add('active');
    }
    
    const collapseIcon = document.createElement('span');
    collapseIcon.className = 'collapse-icon';
    collapseIcon.textContent = '▼';
    
    // 點擊折疊圖示：只切換折疊狀態，不滾動
    collapseIcon.addEventListener('click', (e) => {
      e.stopPropagation(); // 阻止事件冒泡到 header
      
      // 切換折疊狀態
      if (sidebarCollapsedLists.has(list.id)) {
        sidebarCollapsedLists.delete(list.id);
        header.classList.remove('collapsed');
      } else {
        sidebarCollapsedLists.add(list.id);
        header.classList.add('collapsed');
      }
    });
    
    const nameSpan = document.createElement('span');
    nameSpan.className = 'list-item-name';
    nameSpan.textContent = list.name || '未命名清單';
    
    header.appendChild(collapseIcon);
    header.appendChild(nameSpan);
    
    // 點擊清單標題（不包括折疊圖示）：如果已收合則展開，如果已展開則只滾動
    header.addEventListener('click', (e) => {
      // 如果點擊的是折疊圖示，不處理（由折疊圖示自己的事件處理）
      if (e.target === collapseIcon || collapseIcon.contains(e.target)) {
        return;
      }
      
      e.stopPropagation();
      
      // 如果現在是收合狀態，則展開；如果已經展開，則只滾動不切換狀態
      if (sidebarCollapsedLists.has(list.id)) {
        sidebarCollapsedLists.delete(list.id);
        header.classList.remove('collapsed');
      }
      // 如果已經展開，不做任何操作，只滾動
      
      // 滾動到清單位置
      scrollToListItem(list.id);
      
      // 更新焦點狀態
      focusedListId = list.id;
      focusedGroupId = null;
      updateSidebarActiveStates();
    });
    
    listItem.appendChild(header);
    
    // 群組列表（暫存清單不顯示群組）
    if (!isStashList(list)) {
      // 優先使用最新結構（items）
      let groups = [];
      if (list.items && Array.isArray(list.items)) {
        groups = list.items.filter(item => item.type === 'group' && item.tabs && item.tabs.length > 0);
      } else {
        // 向後兼容：使用舊結構
        groups = list.groups || [];
      }
      
      const hasGroups = groups.some(g => g.tabs && g.tabs.length > 0);
      
      if (hasGroups) {
        const groupList = document.createElement('ul');
        groupList.className = 'group-list';
        
        groups.forEach((group) => {
          if (!group.tabs || group.tabs.length === 0) return;
          
          const groupItem = document.createElement('li');
          groupItem.className = 'group-item';
          groupItem.dataset.groupId = group.id;
          groupItem.dataset.listId = list.id;
          
          if (focusedListId === list.id && focusedGroupId === group.id) {
            groupItem.classList.add('active');
          }
          
          groupItem.textContent = group.name || '未命名群組';
          
          // 點擊群組項目：滾動到群組位置
          groupItem.addEventListener('click', (e) => {
            e.stopPropagation();
            
            scrollToGroupItem(list.id, group.id);
            
            // 更新焦點狀態
            focusedListId = list.id;
            focusedGroupId = group.id;
            updateSidebarActiveStates();
          });
          
          groupList.appendChild(groupItem);
        });
        
        listItem.appendChild(groupList);
      }
    }
    
    listNavigationEl.appendChild(listItem);
  });
}

/**
 * 更新左側欄的 active 狀態
 */
function updateSidebarActiveStates() {
  if (!isPageView || !listNavigationEl) return;
  
  // 清除所有 active 狀態
  const allHeaders = listNavigationEl.querySelectorAll('.list-item-header');
  const allGroupItems = listNavigationEl.querySelectorAll('.group-item');
  
  allHeaders.forEach(header => header.classList.remove('active'));
  allGroupItems.forEach(item => item.classList.remove('active'));
  
  // 設置當前焦點的 active 狀態
  if (focusedListId) {
    const listItem = listNavigationEl.querySelector(`[data-list-id="${focusedListId}"]`);
    if (listItem) {
      const header = listItem.querySelector('.list-item-header');
      if (header) {
        header.classList.add('active');
      }
      
      if (focusedGroupId) {
        const groupItem = listItem.querySelector(`[data-group-id="${focusedGroupId}"]`);
        if (groupItem) {
          groupItem.classList.add('active');
          // 如果點擊的是群組，也高亮清單標題
        }
      }
    }
  }
}

function renderAllLists() {
  listEl.innerHTML = '';
  
  // 過濾掉空的暫存清單
  const visibleLists = allLists.filter((list) => {
    if (isStashList(list)) {
      // 暫存清單只有在有分頁時才顯示（優先使用新結構 items）
      if (list.items && Array.isArray(list.items)) {
        return list.items.some(item => {
          if (item.type === 'ungroup') {
            return item.tabs && item.tabs.length > 0;
          }
          return false;
        });
      }
      // 向後兼容：使用舊結構
      return list.ungroupedTabs && list.ungroupedTabs.length > 0;
    }
    return true;
  });
  
  // 排序：暫存清單始終在最上面，其他清單保持原有順序
  const sortedLists = visibleLists.sort((a, b) => {
    const aIsStash = isStashList(a);
    const bIsStash = isStashList(b);
    
    if (aIsStash && !bIsStash) return -1; // 暫存清單在前
    if (!aIsStash && bIsStash) return 1;  // 暫存清單在前
    return 0; // 其他清單保持原有順序
  });
  
  if (sortedLists.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-list-message';
    empty.textContent = '目前沒有已整理的分頁。點擊「建立新清單」開始。';
    listEl.appendChild(empty);
    return;
  }
  
  sortedLists.forEach((list, index) => {
    const isCurrentList = list.id === currentListId;
    const listSection = document.createElement('li');
    listSection.className = 'list-section';
    listSection.dataset.listId = list.id; // 添加 data-list-id 以便滾動定位
    if (isStashList(list)) {
      listSection.classList.add('stash-list'); // 添加特殊 class 以便樣式區分
    }
    
    // 在 popup 中，所有清單預設收起
    if (!isPageView && !collapsedLists.has(list.id)) {
      collapsedLists.add(list.id);
    }
    
    const nameContainer = createEditableListName(list.id, list.name, isCurrentList);
    
    const actionsContainer = document.createElement('div');
    actionsContainer.className = 'list-actions';
    
    // 按鈕順序：開啟清單、移除重複、合併清單、刪除清單
    // 「開啟清單」按鈕在 popup 和 HTML 頁面中都顯示
    actionsContainer.appendChild(createOpenListControl(list));
    
    // 在 popup 中隱藏「移除重複項目」和「合併清單」按鈕，在 HTML 頁面中顯示
    if (isPageView) {
      actionsContainer.appendChild(createRemoveDuplicatesButton(list, listSection));
      // 暫存清單不顯示合併按鈕
      if (!isStashList(list)) {
      actionsContainer.appendChild(createMergeListButton(list, listSection));
      }
    }
    
    // 暫存清單不顯示刪除按鈕
    if (!isStashList(list)) {
      actionsContainer.appendChild(createDeleteListButton(list, listSection));
    }
    
    // 將按鈕容器添加到名稱容器中
    nameContainer.appendChild(actionsContainer);
    listSection.appendChild(nameContainer);

    const addEntryWrapper = createAddEntryButton(listSection, list);
    listSection.appendChild(addEntryWrapper);

    const groupsContainer = renderGroupsForList(list, isCurrentList);
    const isCollapsed = collapsedLists.has(list.id);
    if (isCollapsed) {
      groupsContainer.style.display = 'none';
    }
    listSection.appendChild(groupsContainer);
    
    listSection.appendChild(createShareControls(list));
    
    listEl.appendChild(listSection);
  });
  
  // 渲染左側欄清單目錄
  renderSidebar();
}

function createAddEntryButton(listSection, list) {
  const wrapper = document.createElement('div');
  wrapper.className = 'add-entry-wrapper';

  // 暫存清單不顯示新增按鈕
  if (isStashList(list)) {
    wrapper.style.display = 'none';
    return wrapper;
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'add-entry-button';
  
  // 添加 SVG icon
  const addIcon = createSVGIcon('public/add.svg');
  if (addIcon) {
    button.appendChild(addIcon);
  }
  
  // 添加文字
  const buttonText = document.createElement('span');
  buttonText.textContent = '新增分頁';
  button.appendChild(buttonText);
  
  button.addEventListener('click', () => {
    if (activeAddFormSection === listSection) {
      removeActiveAddForm();
      return;
    }
    showAddEntryForm(listSection, list);
  });

  wrapper.appendChild(button);

  // 添加「新增群組」按鈕
  if (isPageView) {
    const addGroupButton = document.createElement('button');
    addGroupButton.type = 'button';
    addGroupButton.className = 'add-entry-button';
    
    // 添加 SVG icon
    const addGroupIcon = createSVGIcon('public/add.svg');
    if (addGroupIcon) {
      addGroupButton.appendChild(addGroupIcon);
    }
    
    // 添加文字
    const addGroupText = document.createElement('span');
    addGroupText.textContent = '新增群組';
    addGroupButton.appendChild(addGroupText);
    addGroupButton.addEventListener('click', async () => {
      try {
        await createNewGroup(list.id);
      } catch (error) {
        console.error('新增群組失敗:', error);
        showStatus('無法新增群組', 'error');
      }
    });
    wrapper.appendChild(addGroupButton);
  }

  return wrapper;
}

function removeActiveAddForm() {
  if (activeAddForm) {
    // 如果是彈出視窗，移除整個 overlay
    const overlay = activeAddForm.closest('.modal-overlay');
    if (overlay) {
      overlay.remove();
      if (activeAddForm.handleEscKey) {
        document.removeEventListener('keydown', activeAddForm.handleEscKey);
      }
    } else {
    activeAddForm.remove();
  }
  }

  activeAddForm = null;
  activeAddFormSection = null;
}

function showAddEntryForm(listSection, list) {
  removeActiveAddForm();

  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.add-entry-modal');
  if (existingModal) {
    existingModal.closest('.modal-overlay')?.remove();
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'add-entry-modal';

  // 標題行（標題和說明文字在同一行）
  const titleRow = document.createElement('div');
  titleRow.className = 'modal-title-row';
  titleRow.style.display = 'flex';
  titleRow.style.justifyContent = 'space-between';
  titleRow.style.alignItems = 'center';
  titleRow.style.marginBottom = '16px';
  
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '新增分頁';
  title.style.margin = '0';
  titleRow.appendChild(title);

  // 說明文字
  const description = document.createElement('div');
  description.className = 'modal-description';
  description.textContent = `${list.name || '未命名清單'}`;
  description.style.margin = '0';
  description.style.padding = '4px 8px';
  description.style.background = '#eff6ff';
  description.style.borderRadius = '4px';
  description.style.fontSize = '0.9rem';
  description.style.color = '#1e40af';
  titleRow.appendChild(description);
  
  modal.appendChild(titleRow);

  const form = document.createElement('form');
  form.className = 'add-entry-form';

  // 模式切換按鈕
  const modeToggle = document.createElement('div');
  modeToggle.className = 'add-entry-mode-toggle';
  
  const urlModeButton = document.createElement('button');
  urlModeButton.type = 'button';
  urlModeButton.className = 'mode-toggle-button active';
  urlModeButton.textContent = '輸入網址';
  urlModeButton.dataset.mode = 'url';
  
  const bookmarkModeButton = document.createElement('button');
  bookmarkModeButton.type = 'button';
  bookmarkModeButton.className = 'mode-toggle-button';
  bookmarkModeButton.textContent = '從書籤選擇';
  bookmarkModeButton.dataset.mode = 'bookmark';

  modeToggle.appendChild(urlModeButton);
  modeToggle.appendChild(bookmarkModeButton);

  // URL 輸入模式容器
  const urlInputContainer = document.createElement('div');
  urlInputContainer.className = 'url-input-container';

  const urlInput = document.createElement('input');
  urlInput.type = 'url';
  urlInput.placeholder = '分頁網址';
  urlInput.className = 'inline-add-input';
  // 不在 HTML 層級設置 required，而是在提交時手動驗證

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.placeholder = '分頁名稱（選填）';
  titleInput.className = 'inline-add-input';

  urlInputContainer.appendChild(urlInput);
  urlInputContainer.appendChild(titleInput);

  // 書籤選擇器容器
  const bookmarkSelectorContainer = document.createElement('div');
  bookmarkSelectorContainer.className = 'bookmark-selector-container';
  bookmarkSelectorContainer.style.display = 'none';

  const actions = document.createElement('div');
  actions.className = 'modal-actions';

  const confirmButton = document.createElement('button');
  confirmButton.type = 'submit';
  confirmButton.className = 'modal-button modal-button-primary';
  confirmButton.textContent = '確定';
  confirmButton.disabled = true;

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'modal-button modal-button-cancel';
  cancelButton.textContent = '取消';
  
  // 關閉彈出視窗的函數
  const closeModal = () => {
    removeActiveAddForm();
  };
  
  cancelButton.addEventListener('click', closeModal);

  // 當前模式
  let currentMode = 'url';
  let selectedBookmarks = [];

  // 切換模式
  const switchMode = (mode) => {
    currentMode = mode;
    urlModeButton.classList.toggle('active', mode === 'url');
    bookmarkModeButton.classList.toggle('active', mode === 'bookmark');
    urlInputContainer.style.display = mode === 'url' ? 'flex' : 'none';
    bookmarkSelectorContainer.style.display = mode === 'bookmark' ? 'block' : 'none';
    
    // 根據模式設置/移除 required 屬性，避免表單驗證問題
    if (mode === 'url') {
      urlInput.required = true;
    } else {
      urlInput.required = false;
    }
    
    if (mode === 'bookmark' && !bookmarkSelectorContainer.hasChildNodes()) {
      // 首次切換到書籤模式時載入書籤
      loadBookmarkSelector(bookmarkSelectorContainer);
    }
    
    updateConfirmButtonState();
  };

  urlModeButton.addEventListener('click', () => switchMode('url'));
  bookmarkModeButton.addEventListener('click', () => switchMode('bookmark'));

  const toggleConfirmState = () => {
    updateConfirmButtonState();
  };

  const updateConfirmButtonState = () => {
    if (currentMode === 'url') {
      confirmButton.disabled = urlInput.value.trim().length === 0;
    } else {
      // 從 form 取得最新的 selectedBookmarks
      const currentSelected = form.selectedBookmarks || selectedBookmarks || [];
      confirmButton.disabled = currentSelected.length === 0;
    }
  };

  urlInput.addEventListener('input', toggleConfirmState);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    
    // 手動驗證，避免瀏覽器驗證隱藏的 required 欄位
    if (currentMode === 'url') {
      const urlValue = urlInput.value.trim();
      if (!urlValue) {
        urlInput.focus();
        showStatus('請輸入網址', 'info');
        return;
      }
    } else {
      const bookmarksToAdd = form.selectedBookmarks || [];
      if (bookmarksToAdd.length === 0) {
        showStatus('請至少選擇一個書籤', 'info');
        return;
      }
    }
    
    confirmButton.disabled = true;
    
    try {
      if (currentMode === 'url') {
        const urlValue = urlInput.value.trim();
        const titleValue = titleInput.value.trim() || '未命名分頁';
        await addListEntry(list.id, { url: urlValue, title: titleValue });
      } else {
        // 書籤模式：批次加入選中的書籤
        // 從 form 取得最新的 selectedBookmarks，因為閉包變數可能不同步
        const bookmarksToAdd = form.selectedBookmarks || [];
        
        console.log('提交書籤:', { 
          bookmarksToAdd, 
          count: bookmarksToAdd.length,
          formSelectedBookmarks: form.selectedBookmarks,
          closureSelectedBookmarks: selectedBookmarks
        });
        
        if (bookmarksToAdd.length === 0) {
          showStatus('請至少選擇一個書籤', 'info');
          confirmButton.disabled = false;
          return;
        }
        
        let successCount = 0;
        for (const bookmark of bookmarksToAdd) {
          if (bookmark.url) {
            try {
              await addListEntry(list.id, { 
                url: bookmark.url, 
                title: bookmark.title || '未命名分頁' 
              }, null, bookmark.id, false); // 傳遞書籤 ID，不顯示 toast
              successCount++;
            } catch (err) {
              console.error('加入書籤失敗:', bookmark, err);
            }
          }
        }
        
        if (successCount > 0) {
          showStatus(`已加入 ${successCount} 個書籤`, 'success');
        }
      }
      closeModal();
    } catch (error) {
      console.error('新增分頁失敗:', error);
      showStatus('無法新增分頁', 'error');
      confirmButton.disabled = false;
    }
  });

  actions.appendChild(confirmButton);
  actions.appendChild(cancelButton);
  
  form.appendChild(modeToggle);
  form.appendChild(urlInputContainer);
  form.appendChild(bookmarkSelectorContainer);
  form.appendChild(actions);

  modal.appendChild(form);

  // 點擊遮罩層關閉
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeModal();
    }
  });

  // ESC 鍵關閉
  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  };
  document.addEventListener('keydown', handleEscKey);
  form.handleEscKey = handleEscKey;

  // 添加到頁面
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  activeAddForm = form;
  activeAddFormSection = listSection;
  
  // 自動聚焦到輸入框
  setTimeout(() => {
  urlInput.focus();
  }, 100);

  // 將 selectedBookmarks 和 updateConfirmButtonState 綁定到 form，方便書籤選擇器存取
  form.selectedBookmarks = selectedBookmarks;
  form.updateConfirmButtonState = updateConfirmButtonState;
  form.setSelectedBookmarks = (bookmarks) => {
    selectedBookmarks = bookmarks;
    form.selectedBookmarks = bookmarks;
    updateConfirmButtonState();
  };
}

async function addListEntry(listId, tab, groupId = null, bookmarkId = null, showToast = true) {
  const response = await chrome.runtime.sendMessage({
    type: 'add-tab-entry',
    listId,
    tab,
    groupId,
    bookmarkId,
  });
  if (response?.status === 'ok') {
    if (showToast) {
      showStatus('已新增分頁', 'success');
    }
    await fetchAllLists();
  } else {
    throw new Error(response?.message || '新增分頁失敗');
  }
}

// 載入書籤選擇器
async function loadBookmarkSelector(container) {
  container.innerHTML = '';
  
  // 查找表單，確保在載入書籤前表單已經初始化
  const form = container.closest('.add-entry-form') || container.closest('.inline-add-form');
  if (!form || !form.setSelectedBookmarks) {
    console.error('載入書籤選擇器時無法找到表單或 setSelectedBookmarks 函數', {
      form: !!form,
      formClassName: form?.className,
      hasSetSelectedBookmarks: !!form?.setSelectedBookmarks
    });
  }
  
  const loading = document.createElement('div');
  loading.className = 'bookmark-selector-loading';
  loading.textContent = '載入書籤中...';
  container.appendChild(loading);

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'get-bookmarks-tree'
    });

    if (response?.status === 'ok' && response.bookmarksTree) {
      container.innerHTML = '';
      // 傳遞 form 給 createBookmarkTree，確保能找到表單
      const bookmarkTree = createBookmarkTree(response.bookmarksTree, container, form);
      container.appendChild(bookmarkTree);
    } else {
      throw new Error(response?.message || '無法載入書籤');
    }
  } catch (error) {
    console.error('載入書籤失敗:', error);
    container.innerHTML = '';
    const errorMsg = document.createElement('div');
    errorMsg.className = 'bookmark-selector-error';
    errorMsg.textContent = '無法載入書籤，請檢查權限設定';
    container.appendChild(errorMsg);
  }
}

// 建立書籤樹 UI
function createBookmarkTree(bookmarksTree, container, form = null) {
  const tree = document.createElement('div');
  tree.className = 'bookmark-tree';

  // 如果沒有傳入 form，嘗試從 container 查找
  if (!form) {
    form = container.closest('.add-entry-form') || container.closest('.inline-add-form');
  }

  // 過濾掉根節點，只顯示實際的書籤資料夾
  const rootNodes = Array.isArray(bookmarksTree) ? bookmarksTree : [bookmarksTree];
  
  rootNodes.forEach((rootNode) => {
    if (rootNode.children && rootNode.children.length > 0) {
      rootNode.children.forEach((node) => {
        // 傳遞 form 給 createBookmarkNode，確保能找到表單
        const nodeElement = createBookmarkNode(node, form || container);
        if (nodeElement) {
          tree.appendChild(nodeElement);
        }
      });
    }
  });

  return tree;
}

// 建立書籤節點 UI
function createBookmarkNode(node, formOrContainer) {
  if (!node || !node.id) {
    return null;
  }

  const nodeElement = document.createElement('div');
  nodeElement.className = 'bookmark-node';
  nodeElement.dataset.nodeId = node.id;

  // 如果是書籤（有 URL）
  if (node.url) {
    nodeElement.classList.add('bookmark-item');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'bookmark-checkbox';
    checkbox.dataset.bookmarkId = node.id;
    checkbox.dataset.bookmarkUrl = node.url;
    checkbox.dataset.bookmarkTitle = node.title || '未命名書籤';

    checkbox.addEventListener('change', (e) => {
      // 如果 formOrContainer 是表單，直接使用；否則使用 container 查找表單
      const form = formOrContainer?.tagName === 'FORM' ? formOrContainer : formOrContainer?.closest('.add-entry-form') || formOrContainer?.closest('.inline-add-form');
      updateSelectedBookmarks(formOrContainer, checkbox, e.target.checked, form);
    });

    const label = document.createElement('label');
    label.className = 'bookmark-label';
    label.appendChild(checkbox);
    
    const title = document.createElement('span');
    title.className = 'bookmark-title';
    title.textContent = node.title || '未命名書籤';
    label.appendChild(title);

    const url = document.createElement('span');
    url.className = 'bookmark-url';
    url.textContent = node.url;
    label.appendChild(url);

    nodeElement.appendChild(label);
  } 
  // 如果是資料夾（有 children）
  else if (node.children && node.children.length > 0) {
    nodeElement.classList.add('bookmark-folder');
    
    const folderHeader = document.createElement('div');
    folderHeader.className = 'bookmark-folder-header';
    
    const toggleButton = document.createElement('button');
    toggleButton.type = 'button';
    toggleButton.className = 'bookmark-folder-toggle';
    toggleButton.textContent = '▶';
    toggleButton.setAttribute('aria-label', '展開/收合資料夾');

    const folderName = document.createElement('span');
    folderName.className = 'bookmark-folder-name';
    folderName.textContent = node.title || '未命名資料夾';

    folderHeader.appendChild(toggleButton);
    folderHeader.appendChild(folderName);

    const folderContent = document.createElement('div');
    folderContent.className = 'bookmark-folder-content';
    folderContent.style.display = 'none';

    // 遞迴建立子節點（傳遞相同的 formOrContainer）
    node.children.forEach((child) => {
      const childElement = createBookmarkNode(child, formOrContainer);
      if (childElement) {
        folderContent.appendChild(childElement);
      }
    });

    // 如果資料夾建立後沒有子項目，不顯示
    if (folderContent.children.length === 0) {
      return null;
    }

    let isExpanded = false;
    // 將點擊事件綁定到整個 folderHeader，讓點擊按鈕任何地方都能觸發
    folderHeader.addEventListener('click', () => {
      isExpanded = !isExpanded;
      toggleButton.textContent = isExpanded ? '▼' : '▶';
      folderContent.style.display = isExpanded ? 'block' : 'none';
    });

    nodeElement.appendChild(folderHeader);
    nodeElement.appendChild(folderContent);
  } else {
    // 空資料夾，不顯示
    return null;
  }

  return nodeElement;
}

// 更新選中的書籤列表
function updateSelectedBookmarks(container, checkbox, isChecked, form = null) {
  // 如果沒有傳入 form，嘗試從 container 查找
  if (!form) {
    // 如果 container 本身就是表單，直接使用
    if (container?.tagName === 'FORM') {
      form = container;
    } else {
      // 否則查找表單：先嘗試 add-entry-form，再嘗試 inline-add-form（向後兼容）
      form = container?.closest?.('.add-entry-form') || container?.closest?.('.inline-add-form');
    }
  }
  
  if (!form || !form.setSelectedBookmarks) {
    console.error('無法找到表單或 setSelectedBookmarks 函數', { 
      form: !!form, 
      formClassName: form?.className,
      formTagName: form?.tagName,
      hasSetSelectedBookmarks: !!form?.setSelectedBookmarks,
      container: container,
      containerTagName: container?.tagName,
      containerClassName: container?.className,
      containerParent: container?.parentElement?.className
    });
    return;
  }

  const bookmarkId = checkbox.dataset.bookmarkId;
  const bookmarkUrl = checkbox.dataset.bookmarkUrl;
  const bookmarkTitle = checkbox.dataset.bookmarkTitle;

  if (!bookmarkId || !bookmarkUrl) {
    console.error('書籤資料不完整', { bookmarkId, bookmarkUrl, bookmarkTitle });
    return;
  }

  // 取得當前的選中書籤列表（創建新陣列以避免引用問題）
  let selectedBookmarks = [...(form.selectedBookmarks || [])];
  
  if (isChecked) {
    // 檢查是否已存在，避免重複
    if (!selectedBookmarks.find(b => b.id === bookmarkId)) {
      selectedBookmarks.push({ id: bookmarkId, url: bookmarkUrl, title: bookmarkTitle });
    }
  } else {
    selectedBookmarks = selectedBookmarks.filter(b => b.id !== bookmarkId);
  }

  // 更新表單的選中書籤列表
  if (form.setSelectedBookmarks) {
    form.setSelectedBookmarks(selectedBookmarks);
    console.log('已更新選中書籤:', { 
      isChecked, 
      bookmarkId, 
      bookmarkTitle, 
      selectedCount: selectedBookmarks.length 
    });
  } else {
    console.error('setSelectedBookmarks 函數不存在');
  }
}

async function createNewGroup(listId) {
  // Chrome 群組顏色列表
  const colors = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
  // 隨機選擇一個顏色
  const randomColor = colors[Math.floor(Math.random() * colors.length)];

  const response = await chrome.runtime.sendMessage({
    type: 'create-group',
    listId,
    name: '未命名',
    color: randomColor,
  });

  if (response?.status === 'ok') {
    showStatus('已新增群組', 'success');
    await fetchAllLists();
  } else {
    throw new Error(response?.message || '新增群組失敗');
  }
}

// ============================================================================
// 父清單追蹤機制 - 前端函式
// ============================================================================

/**
 * 檢查當前視窗是否有父清單，如果有則顯示確認對話框
 * @returns {Promise<{ shouldOverwrite: boolean, parentListId: string | null, parentListName: string | null }>}
 */
async function checkAndHandleParentList() {
  try {
    console.log('[UI] 開始檢查父清單...');
    
    // [修正] 在 Popup 中，windows.getCurrent 可能會怪怪的
    // 改用查詢 active tab 的 windowId，這通常是最準確的「使用者當前看到的視窗」
    let windowId = null;
    try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs && tabs.length > 0) {
            windowId = tabs[0].windowId;
        } else {
            // Fallback
            const win = await chrome.windows.getCurrent({ populate: false });
            windowId = win?.id;
        }
    } catch (e) {
        console.error('[UI] 取得 Window ID 失敗:', e);
    }

    console.log(`[UI] 當前 Window ID: ${windowId}`);

    if (!windowId) {
      return { shouldOverwrite: false, parentListId: null, parentListName: null };
    }

    // 發送訊息查詢父清單
    const response = await chrome.runtime.sendMessage({
      type: 'get-parent-list',
      windowId: windowId
    });
    
    console.log('[UI] 查詢結果:', response);

    if (response?.status === 'ok' && response.listId && response.listName) {
      // 如果父清單是暫存清單，不顯示詢問視窗，直接返回不覆蓋
      if (response.listId === STASH_LIST_ID) {
        console.log('[UI] 父清單是暫存清單，不覆蓋，直接建立新清單');
        return { shouldOverwrite: false, parentListId: null, parentListName: null };
      }
      
      // 有父清單，顯示確認對話框
      const shouldOverwrite = await showOverwriteParentListDialog(response.listName, response.listId);
      console.log(`[UI] 使用者選擇覆蓋: ${shouldOverwrite}`);
      return {
        shouldOverwrite,
        parentListId: response.listId,
        parentListName: response.listName
      };
    }

    // 沒有父清單
    return { shouldOverwrite: false, parentListId: null, parentListName: null };
  } catch (error) {
    console.error('檢查父清單失敗:', error);
    // 發生錯誤時，當作沒有父清單，繼續建立新清單
    return { shouldOverwrite: false, parentListId: null, parentListName: null };
  }
}

/**
 * 顯示覆蓋父清單的確認對話框（使用 toast 樣式）
 * @param {string} parentListName - 父清單名稱
 * @param {string} parentListId - 父清單 ID
 * @returns {Promise<boolean>} - true = 覆蓋, false = 不覆蓋
 */
function showOverwriteParentListDialog(parentListName, parentListId) {
  return new Promise((resolve) => {
    if (!toastContainer) {
      resolve(false);
      return;
    }

    // 創建 toast 元素
    const toast = document.createElement('div');
    toast.className = 'toast toast--info';
    
    // 創建內容容器
    const contentWrapper = document.createElement('div');
    contentWrapper.style.display = 'flex';
    contentWrapper.style.flexDirection = 'column';
    contentWrapper.style.gap = '12px';
    contentWrapper.style.width = '100%';
    
    // 創建訊息內容（支持 HTML）
    const content = document.createElement('div');
    content.className = 'toast-content';
    content.style.display = 'flex';
    content.style.alignItems = 'center';
    content.style.gap = '4px';
    content.style.flexWrap = 'wrap';
    
    const textNode1 = document.createTextNode('是否要覆蓋父清單：');
    content.appendChild(textNode1);
    
    // 創建超連結樣式的父清單名稱
    const parentListLink = document.createElement('a');
    parentListLink.href = '#';
    parentListLink.className = 'parent-list-link';
    parentListLink.textContent = parentListName;
    parentListLink.style.color = '#fff';
    parentListLink.style.textDecoration = 'underline';
    parentListLink.style.cursor = 'pointer';
    parentListLink.style.fontWeight = '600';
    parentListLink.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showParentListViewModal(parentListId);
    });
    
    content.appendChild(parentListLink);
    content.appendChild(document.createTextNode('？'));
    contentWrapper.appendChild(content);
    
    // 創建按鈕容器
    const buttonContainer = document.createElement('div');
    buttonContainer.style.display = 'flex';
    buttonContainer.style.gap = '8px';
    buttonContainer.style.justifyContent = 'flex-end';
    
    // 創建取消按鈕
    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = '否';
    cancelBtn.style.padding = '6px 12px';
    cancelBtn.style.border = 'none';
    cancelBtn.style.borderRadius = '4px';
    cancelBtn.style.background = 'rgba(255, 255, 255, 0.2)';
    cancelBtn.style.color = '#fff';
    cancelBtn.style.cursor = 'pointer';
    cancelBtn.style.fontSize = '0.9rem';
    cancelBtn.style.fontWeight = '600';
    cancelBtn.addEventListener('click', () => {
      removeToast(toast);
      resolve(false);
    });
    cancelBtn.addEventListener('mouseenter', () => {
      cancelBtn.style.background = 'rgba(255, 255, 255, 0.3)';
    });
    cancelBtn.addEventListener('mouseleave', () => {
      cancelBtn.style.background = 'rgba(255, 255, 255, 0.2)';
    });
    
    // 創建確認按鈕
    const confirmBtn = document.createElement('button');
    confirmBtn.textContent = '是';
    confirmBtn.style.padding = '6px 12px';
    confirmBtn.style.border = 'none';
    confirmBtn.style.borderRadius = '4px';
    confirmBtn.style.background = '#fff';
    confirmBtn.style.color = '#ef4444';
    confirmBtn.style.cursor = 'pointer';
    confirmBtn.style.fontSize = '0.9rem';
    confirmBtn.style.fontWeight = '600';
    confirmBtn.addEventListener('click', async () => {
      removeToast(toast);
      resolve(true);
    });
    confirmBtn.addEventListener('mouseenter', () => {
      confirmBtn.style.background = '#fee2e2';
    });
    confirmBtn.addEventListener('mouseleave', () => {
      confirmBtn.style.background = '#fff';
    });
    
    buttonContainer.appendChild(cancelBtn);
    buttonContainer.appendChild(confirmBtn);
    contentWrapper.appendChild(buttonContainer);
    
    toast.appendChild(contentWrapper);
    
    // 添加到容器最前面
    if (toastContainer.firstChild) {
      toastContainer.insertBefore(toast, toastContainer.firstChild);
    } else {
      toastContainer.appendChild(toast);
    }
    
    // 觸發進入動畫
    requestAnimationFrame(() => {
      toast.style.opacity = '1';
    });
  });
}

/**
 * 顯示父清單的唯讀視圖
 * @param {string} parentListId - 父清單 ID
 */
async function showParentListViewModal(parentListId) {
  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.parent-list-view-modal');
  if (existingModal) {
    existingModal.closest('.modal-overlay')?.remove();
  }

  // 找到父清單
  const parentList = allLists.find((l) => l.id === parentListId);
  if (!parentList) {
    showStatus('找不到父清單', 'error');
    return;
  }

  // 獲取當前視窗的分頁 URL 集合（用於 highlight）
  let currentWindowUrls = new Set();
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    currentWindowUrls = new Set(tabs.map(tab => normalizeUrl(tab.url || '')));
  } catch (error) {
    console.error('獲取當前視窗分頁失敗:', error);
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'parent-list-view-modal';

  // 標題行（合併父清單和清單名稱）
  const titleRow = document.createElement('div');
  titleRow.className = 'modal-title-row';
  titleRow.style.display = 'flex';
  titleRow.style.justifyContent = 'space-between';
  titleRow.style.alignItems = 'center';
  titleRow.style.marginBottom = '16px';
  
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = `父清單-${parentList.name || '未命名清單'}`;
  title.style.margin = '0';
  titleRow.appendChild(title);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close-button';
  closeBtn.textContent = '×';
  closeBtn.style.background = 'transparent';
  closeBtn.style.border = 'none';
  closeBtn.style.fontSize = '1.5rem';
  closeBtn.style.cursor = 'pointer';
  closeBtn.style.color = '#64748b';
  closeBtn.style.padding = '0';
  closeBtn.style.width = '32px';
  closeBtn.style.height = '32px';
  closeBtn.style.display = 'flex';
  closeBtn.style.alignItems = 'center';
  closeBtn.style.justifyContent = 'center';
  closeBtn.addEventListener('click', () => {
    overlay.remove();
    document.removeEventListener('keydown', handleEscKey);
  });
  titleRow.appendChild(closeBtn);
  
  modal.appendChild(titleRow);

  // 說明區域：顯示highlight的意義
  const legendDiv = document.createElement('div');
  legendDiv.style.marginBottom = '16px';
  legendDiv.style.padding = '8px 12px';
  legendDiv.style.background = '#f8fafc';
  legendDiv.style.borderRadius = '6px';
  legendDiv.style.display = 'flex';
  legendDiv.style.alignItems = 'center';
  legendDiv.style.gap = '8px';
  legendDiv.style.fontSize = '0.875rem';
  legendDiv.style.color = '#475569';
  
  // 螢光色色塊
  const colorBlock = document.createElement('div');
  colorBlock.style.width = '20px';
  colorBlock.style.height = '20px';
  colorBlock.style.background = '#fef3c7';
  colorBlock.style.borderLeft = '3px solid #f59e0b';
  colorBlock.style.borderRadius = '2px';
  colorBlock.style.flexShrink = '0';
  
  // 說明文字
  const legendText = document.createElement('span');
  legendText.textContent = '螢光色標記表示此分頁在父清單和當前視窗中都有出現';
  
  legendDiv.appendChild(colorBlock);
  legendDiv.appendChild(legendText);
  modal.appendChild(legendDiv);

  // 內容容器（只有這個容器可以滾動）
  const contentContainer = document.createElement('div');
  contentContainer.className = 'parent-list-content';
  contentContainer.style.flex = '1';
  contentContainer.style.minHeight = '0';
  contentContainer.style.overflowY = 'auto';

  // 渲染群組和未分組分頁（唯讀模式，按照視覺順序）
  const groupsContainer = renderGroupsForListReadOnly(parentList, currentWindowUrls);
  contentContainer.appendChild(groupsContainer);

  modal.appendChild(contentContainer);

  // 關閉彈出視窗的函數
  const closeModal = () => {
    overlay.remove();
    document.removeEventListener('keydown', handleEscKey);
  };

  // 點擊遮罩層關閉
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeModal();
    }
  });

  // ESC 鍵關閉
  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  };
  document.addEventListener('keydown', handleEscKey);

  // 添加到頁面
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

/**
 * 唯讀模式：渲染群組和未分組分頁（按照視覺順序）
 */
function renderGroupsForListReadOnly(list, currentWindowUrls) {
  const groupsContainer = document.createElement('div');
  groupsContainer.className = 'groups-container';

  // 優先使用最新結構（items）
  if (list.items && Array.isArray(list.items)) {
    // 檢查是否有內容
    const hasContent = list.items.some(item => {
      if (item.type === 'group') {
        return item.tabs && item.tabs.length > 0;
      } else if (item.type === 'ungroup') {
        return item.tabs && item.tabs.length > 0;
      }
      return false;
    });
    
    if (!hasContent) {
      const empty = document.createElement('div');
      empty.className = 'empty-message';
      empty.textContent = '目前沒有分頁。';
      groupsContainer.appendChild(empty);
      return groupsContainer;
    }

    // 使用 buildVisualOrder 來取得正確的視覺順序
    const visualOrder = buildVisualOrder(list);
    
    if (visualOrder.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-message';
      empty.textContent = '目前沒有分頁。';
      groupsContainer.appendChild(empty);
      return groupsContainer;
    }

    // 計算群組索引映射（用於 renderGroupReadOnly）
    const groupIndexMap = new Map();
    let groupIndex = 0;
    list.items.forEach(item => {
      if (item.type === 'group') {
        groupIndexMap.set(item.id, groupIndex);
        groupIndex++;
      }
    });

    // 按照視覺順序渲染，累積連續的未分組分頁成批次
    let currentTabBatch = [];
    let currentTabStartIndex = 0;

    visualOrder.forEach((unit) => {
      if (unit.type === 'tab') {
        // 累積未分組分頁
        currentTabBatch.push(unit.data);
      } else if (unit.type === 'group') {
        // 如果之前有累積的未分組分頁，先渲染它們
        if (currentTabBatch.length > 0) {
          const tabsContainer = renderUngroupedTabsReadOnly(list.id, currentTabBatch, currentWindowUrls, currentTabStartIndex);
          groupsContainer.appendChild(tabsContainer);
          currentTabStartIndex += currentTabBatch.length;
          currentTabBatch = [];
        }
        
        // 渲染群組（使用 groupIndexMap 獲取索引）
        const groupIdx = groupIndexMap.get(unit.data.id) ?? -1;
        const groupDiv = renderGroupReadOnly(list.id, unit.data, groupIdx, currentWindowUrls);
        groupsContainer.appendChild(groupDiv);
      }
    });

    // 處理最後剩餘的未分組分頁批次
    if (currentTabBatch.length > 0) {
      const tabsContainer = renderUngroupedTabsReadOnly(list.id, currentTabBatch, currentWindowUrls, currentTabStartIndex);
      groupsContainer.appendChild(tabsContainer);
    }

    return groupsContainer;
  }

  // 向後兼容：使用舊結構
  const groups = list.groups || [];
  const ungroupedTabs = list.ungroupedTabs || [];

  // 檢查是否有內容
  const hasGroups = groups.some(g => g.tabs && g.tabs.length > 0);
  if (!hasGroups && ungroupedTabs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-message';
    empty.textContent = '目前沒有分頁。';
    groupsContainer.appendChild(empty);
    return groupsContainer;
  }

  // 使用 buildVisualOrder 來取得正確的視覺順序
  const visualOrder = buildVisualOrder(list);
  
  if (visualOrder.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-message';
    empty.textContent = '目前沒有分頁。';
    groupsContainer.appendChild(empty);
    return groupsContainer;
  }

  // 按照視覺順序渲染，累積連續的未分組分頁成批次
  let currentTabBatch = [];
  let currentTabStartIndex = 0;

  visualOrder.forEach((unit) => {
    if (unit.type === 'tab') {
      // 累積未分組分頁
      currentTabBatch.push(unit.data);
    } else if (unit.type === 'group') {
      // 如果之前有累積的未分組分頁，先渲染它們
      if (currentTabBatch.length > 0) {
        const tabsContainer = renderUngroupedTabsReadOnly(list.id, currentTabBatch, currentWindowUrls, currentTabStartIndex);
        groupsContainer.appendChild(tabsContainer);
        currentTabStartIndex += currentTabBatch.length;
        currentTabBatch = [];
      }
      
      // 渲染群組
      const groupIndex = groups.findIndex(g => g.id === unit.data.id);
      const groupDiv = renderGroupReadOnly(list.id, unit.data, groupIndex, currentWindowUrls);
      groupsContainer.appendChild(groupDiv);
    }
  });

  // 處理最後剩餘的未分組分頁批次
  if (currentTabBatch.length > 0) {
    const tabsContainer = renderUngroupedTabsReadOnly(list.id, currentTabBatch, currentWindowUrls, currentTabStartIndex);
    groupsContainer.appendChild(tabsContainer);
  }

  return groupsContainer;
}

/**
 * 唯讀模式：渲染單個群組
 */
function renderGroupReadOnly(listId, group, groupIndex, currentWindowUrls) {
  const groupDiv = document.createElement('div');
  groupDiv.className = 'tab-group';
  groupDiv.dataset.groupId = group.id;
  const groupColor = getChromeGroupColor(group.color);
  // 設置邊框顏色（帶透明度）
  groupDiv.style.borderColor = hexToRgba(groupColor, 0.3);
  
  const groupHeader = document.createElement('div');
  groupHeader.className = 'group-header';
  // 設置標題區域背景色（與邊框同色，但更淺）
  groupHeader.style.backgroundColor = hexToRgba(groupColor, 0.1);
  
  const groupName = document.createElement('h4');
  groupName.className = 'group-name';
  groupName.textContent = group.name;
  groupName.style.cursor = 'default';
  groupHeader.appendChild(groupName);
  
  groupDiv.appendChild(groupHeader);

  const tabsContainer = document.createElement('ul');
  tabsContainer.className = 'tabs-container';
  
  const sortedTabs = [...(group.tabs || [])].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return 0;
  });

  sortedTabs.forEach((tab, tabIndex) => {
    const isLastTab = tabIndex === sortedTabs.length - 1;
    const tabElement = renderTabReadOnly(listId, group.id, tab, tabIndex, isLastTab, groupIndex, currentWindowUrls);
    tabsContainer.appendChild(tabElement);
  });

  groupDiv.appendChild(tabsContainer);
  return groupDiv;
}

/**
 * 唯讀模式：渲染未分組分頁
 */
function renderUngroupedTabsReadOnly(listId, tabs, currentWindowUrls, startIndex = 0) {
  const container = document.createElement('ul');
  container.className = 'tabs-container ungrouped-tabs';
  
  tabs.forEach((tab, index) => {
    const actualIndex = startIndex + index;
    const isLastTab = index === tabs.length - 1;
    const item = renderTabReadOnly(listId, null, tab, actualIndex, isLastTab, null, currentWindowUrls);
    container.appendChild(item);
  });

  return container;
}

/**
 * 唯讀模式：渲染單個分頁（不包含編輯按鈕）
 */
function renderTabReadOnly(listId, groupId, tab, tabIndex, isLastTab, groupIndex, currentWindowUrls) {
  const item = document.createElement('li');
  
  if (isLastTab) {
    item.classList.add('tab-item--last');
  }

  const titleRow = document.createElement('div');
  titleRow.className = 'tab-title-row';

  // 添加 favicon icon（取代編號）
  if (tab.favIconUrl) {
    const icon = document.createElement('img');
    icon.className = 'tab-favicon';
    icon.src = tab.favIconUrl;
    icon.alt = '';
    icon.onerror = function() {
      // 如果 favicon 載入失敗，隱藏 icon
      this.style.display = 'none';
    };
    titleRow.appendChild(icon);
  } else {
    // 如果沒有 favicon，顯示一個預設的占位符
    const iconPlaceholder = document.createElement('span');
    iconPlaceholder.className = 'tab-favicon tab-favicon--placeholder';
    titleRow.appendChild(iconPlaceholder);
  }

  // 分頁名稱（超連結）
  const title = document.createElement('a');
  title.className = 'tab-title';
  title.href = tab.url || '#';
  title.target = '_blank';
  title.rel = 'noreferrer';
  title.textContent = tab.title || '未命名分頁';
  
  // 如果當前視窗也有這個分頁，highlight
  if (tab.url && currentWindowUrls.has(normalizeUrl(tab.url))) {
    item.style.background = '#fef3c7';
    item.style.borderLeft = '3px solid #f59e0b';
    item.style.paddingLeft = 'calc(4px + 3px)';
  }
  
  titleRow.appendChild(title);

  // 釘選圖示（唯讀顯示）
  if (groupId === null || groupId === 'ungrouped') {
    const pinIndicator = document.createElement('span');
    pinIndicator.style.marginLeft = '8px';
    pinIndicator.style.color = tab.pinned ? '#0ea5e9' : '#94a3b8';
    pinIndicator.textContent = tab.pinned ? '📌' : '';
    if (tab.pinned) {
      titleRow.appendChild(pinIndicator);
    }
  }

  // 添加 flex spacer 將複製按鈕推到最右側
  const spacer = document.createElement('div');
  spacer.style.flex = '1';
  spacer.style.minWidth = '0';
  titleRow.appendChild(spacer);

  // 複製按鈕（保留，因為這是查看功能）
  const copyButton = document.createElement('button');
  copyButton.className = 'copy-button';
  copyButton.setAttribute('aria-label', '複製網址');
  copyButton.title = '複製網址';
  
  const copyIcon = createSVGIcon('public/copy.svg');
  if (copyIcon) {
    copyButton.appendChild(copyIcon);
  } else {
    copyButton.textContent = '📋';
  }
  
  copyButton.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (tab.url) {
      try {
        await navigator.clipboard.writeText(tab.url);
        copyButton.title = '已複製！';
        showStatus('已複製分頁網址', 'success');
        setTimeout(() => {
          copyButton.title = '複製網址';
        }, 1500);
      } catch (error) {
        console.error('複製失敗:', error);
        copyButton.title = '複製失敗';
        showStatus('複製失敗', 'error');
        setTimeout(() => {
          copyButton.title = '複製網址';
        }, 1500);
      }
    }
  });
  titleRow.appendChild(copyButton);

  item.appendChild(titleRow);

  // 備註顯示（如果有）
  if (tab.note) {
    const noteRow = document.createElement('div');
    noteRow.className = 'note-row';
    const noteText = document.createElement('div');
    noteText.className = 'tab-note';
    noteText.textContent = tab.note;
    noteRow.appendChild(noteText);
    item.appendChild(noteRow);
  }

  return item;
}

/**
 * 執行覆蓋父清單的操作
 * @param {string} listId - 要覆蓋的清單 ID
 * @returns {Promise<void>}
 */
async function overwriteParentList(listId) {
  try {
    // 不顯示 loading toast，等待成功或失敗訊息
    
    // [修正] 在 Popup 中，windows.getCurrent 可能會怪怪的
    // 改用查詢 active tab 的 windowId，這通常是最準確的「使用者當前看到的視窗」
    let windowId = null;
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs && tabs.length > 0) {
        windowId = tabs[0].windowId;
      } else {
        const win = await chrome.windows.getCurrent({ populate: false });
        windowId = win?.id;
      }
    } catch (e) {
      throw new Error('無法取得當前視窗');
    }

    if (!windowId) {
      throw new Error('無法取得當前視窗 ID');
    }

    // 發送訊息覆蓋父清單
    const response = await chrome.runtime.sendMessage({
      type: 'update-parent-list',
      windowId: windowId,
      listId
    });

    if (response?.status === 'ok') {
      // 更新成功，重新載入清單
      await fetchAllLists();
      showStatus('已覆蓋父清單', 'success');
    } else {
      throw new Error(response?.message || '覆蓋失敗');
    }
  } catch (error) {
    console.error('覆蓋父清單失敗:', error);
    showStatus('覆蓋父清單失敗', 'error');
    throw error;
  }
}

async function createNewList() {
  captureButton.disabled = true;
  // 不顯示 loading toast，等待成功或失敗訊息
  
  try {
    // 先檢查是否有父清單
    const { shouldOverwrite, parentListId, parentListName } = await checkAndHandleParentList();
    
    if (shouldOverwrite && parentListId) {
      // 使用者選擇覆蓋父清單
      try {
        await overwriteParentList(parentListId);
      } catch (error) {
        // 覆蓋失敗時，仍然顯示錯誤訊息，但不阻止後續的視窗操作
        console.error('覆蓋父清單失敗:', error);
      }
      
      // 無論覆蓋是否成功，都應該根據 captureMode 執行視窗操作
      if (captureMode === 'close') {
        // 覆蓋父清單並關閉視窗時，清除父清單映射
        try {
          // 取得當前視窗 ID
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          let windowId = null;
          if (tabs && tabs.length > 0) {
            windowId = tabs[0].windowId;
          } else {
            const win = await chrome.windows.getCurrent({ populate: false });
            windowId = win?.id;
          }
          
          if (windowId) {
            await chrome.runtime.sendMessage({
              type: 'clear-parent-list',
              windowId: windowId
            });
          }
        } catch (error) {
          console.error('清除父清單映射失敗:', error);
          // 不影響主要功能，只記錄錯誤
        }
        
        await focusPageAndCloseOtherTabs();
      }
      
      captureButton.disabled = false;
      return;
    }
    
    // 沒有父清單或使用者選擇不覆蓋，建立新清單
    const response = await chrome.runtime.sendMessage({ type: 'create-new-list' });
    if (response?.status === 'ok') {
      allLists = response.allLists;
      currentListId = response.list.id;
      renderAllLists();
      showStatus(`已建立新清單：${response.list.name}`, 'success');
      if (captureMode === 'close') {
        // 建立新清單並關閉視窗時，清除父清單映射
        try {
          // 取得當前視窗 ID
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          let windowId = null;
          if (tabs && tabs.length > 0) {
            windowId = tabs[0].windowId;
          } else {
            const win = await chrome.windows.getCurrent({ populate: false });
            windowId = win?.id;
          }
          
          if (windowId) {
            await chrome.runtime.sendMessage({
              type: 'clear-parent-list',
              windowId: windowId
            });
          }
        } catch (error) {
          console.error('清除父清單映射失敗:', error);
          // 不影響主要功能，只記錄錯誤
        }
        
        await focusPageAndCloseOtherTabs();
      }
    } else {
      showStatus('建立失敗', 'error');
    }
  } catch (error) {
    console.error(error);
    showStatus('無法與背景服務連線', 'error');
  } finally {
    captureButton.disabled = false;
  }
}

async function fetchAllLists(clearStatus = false) {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-all-lists' });
    if (response?.status === 'ok') {
      allLists = response.lists;
      currentListId = response.currentListId;
      
      // 如果是頁面視圖且為首次載入，則設置 focusedListId 為暫存清單
      if (isPageView && isInitialLoad) {
        const stashList = allLists.find(list => isStashList(list));
        if (stashList) {
          focusedListId = stashList.id;
        }
        isInitialLoad = false; // 標記已初始化
      }
      
      renderAllLists(); // renderAllLists() 內部會調用 renderSidebar()
      // 只有在明確要求清除狀態時才清除，避免覆蓋重要的操作結果訊息
      if (clearStatus && allLists.length > 0) {
        // Toast 會自動消失，不需要手動清除
      }

      if (isPageView && autoOpenListId && !autoOpenHandled) {
        const targetList = allLists.find((l) => l.id === autoOpenListId);
        if (targetList) {
          autoOpenHandled = true;
          setTimeout(async () => {
            try {
              await openListByMode(targetList, 'current');
              chrome.tabs.getCurrent((tab) => {
                const err = chrome.runtime.lastError;
                if (err || !tab || typeof tab.id !== 'number') {
                  if (err) {
                    console.warn('取得目前分頁失敗，無法自動關閉 page.html:', err);
                  }
                  return;
                }
                chrome.tabs.remove(tab.id);
              });
            } catch (e) {
              console.error('自動在新視窗開啟清單失敗:', e);
            }
          }, 100);
        }
      }

      if (isPageView && autoOpenGroupId && autoOpenGroupListId && !autoOpenGroupHandled) {
        const targetList = allLists.find((l) => l.id === autoOpenGroupListId);
        if (targetList) {
          // 優先使用新結構（items）查找群組
          let targetGroup = null;
          if (targetList.items && Array.isArray(targetList.items)) {
            const groupItem = targetList.items.find(item => item.type === 'group' && item.id === autoOpenGroupId);
            if (groupItem) {
              targetGroup = groupItem;
            }
          }
          // 向後兼容：使用舊結構
          if (!targetGroup && targetList.groups) {
            targetGroup = targetList.groups.find((g) => g.id === autoOpenGroupId);
          }
          
          if (targetGroup) {
            autoOpenGroupHandled = true;
            setTimeout(async () => {
              try {
                await openGroupByMode(targetList, targetGroup, 'current');
                chrome.tabs.getCurrent((tab) => {
                  const err = chrome.runtime.lastError;
                  if (err || !tab || typeof tab.id !== 'number') {
                    if (err) {
                      console.warn('取得目前分頁失敗，無法自動關閉 page.html:', err);
                    }
                    return;
                  }
                  chrome.tabs.remove(tab.id);
                });
              } catch (e) {
                console.error('自動在新視窗開啟群組失敗:', e);
              }
            }, 100);
          }
        }
      }
    }
  } catch (error) {
    console.error(error);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (isPageView) {
    // 初始化 sidebar logo
    const sidebarLogo = document.getElementById('sidebar-logo');
    if (sidebarLogo) {
      const logoIcon = createSVGIcon('public/manager.svg', '#ffffff');
      if (logoIcon) {
        sidebarLogo.appendChild(logoIcon);
      }
    }
    
    try {
      const params = new URLSearchParams(window.location.search);
      const listId = params.get('autoOpenList');
      if (listId) {
        autoOpenListId = listId;
        autoOpenHandled = false;
      }
      
      const groupId = params.get('autoOpenGroup');
      const listIdForGroup = params.get('listId');
      if (groupId && listIdForGroup) {
        autoOpenGroupId = groupId;
        autoOpenGroupListId = listIdForGroup;
        autoOpenGroupHandled = false;
      }
    } catch (e) {
      console.warn('解析 URL 參數失敗:', e);
    }
  }

  setupCaptureModeControls();
  fetchAllLists(true); // 初始化時清除狀態訊息
});
