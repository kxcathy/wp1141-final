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
let dragState = null;
let dragSourceElement = null;
let currentDropTarget = null;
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
          if (otherLocation.locationType === 'group' && otherList.groups) {
            const group = otherList.groups[otherLocation.groupIndex];
            if (group) {
              groupName = group.name || '未命名群組';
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
      if (targetLocation.locationType === 'group' && targetList.groups) {
        const group = targetList.groups[targetLocation.groupIndex];
        if (group) {
          targetGroupName = group.name || '未命名群組';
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

function clearDragVisuals() {
  if (dragSourceElement) {
    dragSourceElement.classList.remove('dragging');
    dragSourceElement = null;
  }
  document.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
  dragState = null;
  if (currentDropTarget) {
    currentDropTarget.classList.remove('drag-over');
    currentDropTarget = null;
  }
}

// ============================================================================
// Phase 3: 新的拖曳系統（DOM Manipulation + AutoAnimate）
// ============================================================================

/**
 * 從 DOM 反序列化回 items 陣列（Phase 3）
 * @param {string} listId - 清單 ID
 * @returns {Array} - items 陣列
 */
function serializeFromDOM(listId) {
  const listSection = document.querySelector(`.list-section[data-list-id="${listId}"]`);
  if (!listSection) {
    console.error('[Serialize] List section not found:', listId);
    return null;
  }
  
  const groupsContainer = listSection.querySelector('.groups-container');
  if (!groupsContainer) {
    console.error('[Serialize] Groups container not found for list:', listId);
    return null;
  }
  
  const items = [];
  
  // 遍歷 groups-container 的直接子元素
  Array.from(groupsContainer.children).forEach((child) => {
    // 跳過不應該序列化的元素
    if (child.classList.contains('empty-message')) {
      return; // 跳過空訊息
    }
    
    const dataType = child.dataset.type;
    const dataId = child.dataset.id;
    
    if (dataType === 'tab') {
      // 未分組分頁（單個）
      // 注意：這種情況應該很少見，因為未分組分頁通常會放在 .tabs-container 中
      const tabData = extractTabDataFromElement(child);
      if (tabData) {
        items.push({
          type: 'tab',
          id: dataId || tabData.url,
          ...tabData
        });
      }
    } else if (dataType === 'group' || child.classList.contains('tab-group')) {
      // 群組
      const groupId = dataId || child.dataset.groupId;
      if (!groupId) {
        console.warn('[Serialize] Group without ID found, skipping');
        return;
      }
      
      const groupData = extractGroupDataFromElement(child, groupId);
      if (groupData) {
        items.push({
          type: 'group',
          id: groupId,
          ...groupData
        });
      }
    } else if (child.classList.contains('tabs-container')) {
      // 未分組分頁容器（批次）
      const tabsContainer = child;
      Array.from(tabsContainer.children).forEach((tabElement) => {
        // 跳過非 tab 元素（如 empty-group-drop-target）
        if (!tabElement.dataset.dragType || tabElement.dataset.dragType !== 'tab') {
          return;
        }
        
        const tabData = extractTabDataFromElement(tabElement);
        if (tabData) {
          items.push({
            type: 'tab',
            id: tabElement.dataset.id || tabData.url,
            ...tabData
          });
        }
      });
    } else {
      // 未知的元素類型，記錄警告但不中斷
      console.warn('[Serialize] Unknown element type in groups-container:', child, {
        tagName: child.tagName,
        className: child.className,
        dataType: dataType,
        dataId: dataId
      });
    }
  });
  
  return items;
}

/**
 * 從分頁元素提取資料
 */
function extractTabDataFromElement(element) {
  // 確保元素是有效的 tab 元素
  if (!element || typeof element.tagName === 'undefined') {
    console.warn('[Serialize] Invalid element:', element);
    return null;
  }
  
  // 檢查是否為 tab 元素（應該是 <li> 標籤，且有 data-drag-type="tab"）
  if (element.tagName !== 'LI' || element.dataset.dragType !== 'tab') {
    console.warn('[Serialize] Element is not a tab element:', element.tagName, element.className, element);
    return null;
  }
  
  const url = element.dataset.tabUrl || element.dataset.url;
  if (!url) {
    console.warn('[Serialize] Tab element without URL:', element.tagName, element.className, element);
    return null;
  }
  
  // 嘗試從 favicon img 元素獲取 URL
  let favIconUrl = element.dataset.favIconUrl || null;
  if (!favIconUrl) {
    const faviconImg = element.querySelector('.tab-favicon');
    if (faviconImg && faviconImg.tagName === 'IMG' && faviconImg.src) {
      // 過濾掉無效的 URL（chrome-extension://invalid/）
      if (!faviconImg.src.includes('chrome-extension://invalid/') && 
          !faviconImg.src.includes('chrome://invalid/')) {
        favIconUrl = faviconImg.src;
      }
    }
  }
  
  return {
    url: url,
    title: element.dataset.tabTitle || element.querySelector('.tab-title')?.textContent || '',
    pinned: element.dataset.pinned === 'true' || element.classList.contains('pinned'),
    note: element.dataset.note || '',
    favIconUrl: favIconUrl
  };
}

/**
 * 從群組元素提取資料
 */
function extractGroupDataFromElement(element, groupId) {
  const name = element.dataset.groupName || 
               element.querySelector('.group-header .group-name')?.textContent || 
               '未命名群組';
  const color = element.dataset.groupColor || 
                element.style.borderColor || 
                'grey';
  
  // 提取群組內的分頁
  const tabs = [];
  const tabsContainer = element.querySelector('.tabs-container');
  if (tabsContainer) {
    Array.from(tabsContainer.children).forEach((tabElement) => {
      const tabData = extractTabDataFromElement(tabElement);
      if (tabData) {
        tabs.push({
          type: 'tab',
          id: tabElement.dataset.id || tabData.url,
          ...tabData
        });
      }
    });
  }
  
  return {
    name: name,
    color: color,
    pinned: element.dataset.pinned === 'true' || element.classList.contains('pinned'),
    chromeGroupId: element.dataset.chromeGroupId || null,
    tabs: tabs
  };
}

/**
 * 持久化 DOM 狀態到後端（Phase 3）
 * @param {string} listId - 清單 ID
 */
async function persistDOMState(listId) {
  const items = serializeFromDOM(listId);
  if (!items) {
    console.error('[Persist] Failed to serialize DOM for list:', listId);
    return;
  }
  
  // 發送更新訊息給 background.js
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({
      type: 'update-list-items',
      listId: listId,
      items: items
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('[Persist] Failed to send message:', chrome.runtime.lastError);
        reject(chrome.runtime.lastError);
        return;
      }
      
      if (response?.status === 'ok') {
        resolve(response);
      } else {
        console.error('[Persist] Update failed:', response?.message);
        reject(new Error(response?.message || 'Update failed'));
      }
    });
  });
}

// ============================================================================
// 舊的拖曳排序系統（使用 Pointer Events，取代 HTML5 Drag & Drop）
// 註：Phase 3 將逐步簡化此系統，改用 DOM manipulation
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
  lastPlaceholderUpdateY: null, // 上次更新 placeholder 時的 Y 座標（用於穩定性判斷）
  clickedLink: null, // 記錄點擊的 link（用於判斷是否應該允許點擊）
  originalNextSibling: null, // 記錄源元素的原始下一個兄弟元素（用於 No-Op 時恢復位置）
  originalParent: null // 記錄源元素的原始父元素（用於 No-Op 時恢復位置）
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
const PLACEHOLDER_STABILITY_THRESHOLD = 7; // 需要移動 15px 才會切換位置
const PLACEHOLDER_HYSTERESIS = 8; // 滯後值：在邊界附近需要移動更遠才會切換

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
      event.target.closest('.group-collapse-button') ||
      event.target.closest('.delete-button') ||
      event.target.closest('.group-color-select-container')) {
    return;
  }
  
  // 如果點擊的是 link，記錄下來，但允許拖動
  // 只有在拖動距離很小時才允許點擊 link
  // 注意：現在 .tab-title 不再使用 flex: 1，所以 link 只佔據文本的實際寬度
  // 因此滑鼠在 link 左右兩側時不會觸發 hover，可以直接拖動
  const clickedLink = event.target.closest('a.tab-title');
  if (clickedLink) {
    // 記錄點擊的 link，但繼續處理拖動
    pointerDragState.clickedLink = clickedLink;
  } else {
    pointerDragState.clickedLink = null;
  }

  // 記錄起始位置
  const startX = event.clientX;
  const startY = event.clientY;
  
  // 計算滑鼠相對於元素的偏移
  const rect = element.getBoundingClientRect();
  const offsetX = startX - rect.left;
  const offsetY = startY - rect.top;

  // 記錄源元素的原始位置（用於 No-Op 時恢復）
  const originalNextSibling = element.nextSibling;
  const originalParent = element.parentNode;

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
    lastPlaceholderUpdateY: null,
    originalNextSibling: originalNextSibling,
    originalParent: originalParent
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

  // 執行碰撞檢測和 placeholder 更新（使用節流優化效能）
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
 * 支援同清單和跨清單拖曳
 * @returns {Array<{element: HTMLElement, type: string, location: Object, listId: string}>}
 */
function getAllDraggableTargets() {
  const targets = [];
  
  // 獲取源元素所在的清單容器
  const sourceContainer = getSourceListContainer();
  if (!sourceContainer) {
    // 如果找不到容器，返回空陣列
    return targets;
  }
  
  // 獲取所有清單容器（支援跨清單拖曳）
  const allListContainers = document.querySelectorAll('.list-section');
  
  allListContainers.forEach((listContainer) => {
    const listId = listContainer.dataset.listId;
    if (!listId) return;
    
    // 獲取容器內的分頁元素
    const tabElements = listContainer.querySelectorAll('li[data-drag-type="tab"]');
  tabElements.forEach((element) => {
    // 跳過被拖曳的原始元素
    if (element === pointerDragState.sourceElement) return;
    
    const groupId = element.dataset.groupId;
    const tabUrl = element.dataset.tabUrl;
    
    // 構建 location 對象
    const location = groupId && groupId !== 'ungrouped' && groupId !== null
      ? {
          locationType: 'group',
          groupId: groupId,
          tabIndex: null, // 需要從視覺順序中獲取
          groupIndex: null
        }
      : {
          locationType: 'ungrouped',
          groupId: null,
          tabIndex: null, // 需要從視覺順序中獲取
          groupIndex: null
        };
    
    targets.push({
      element: element,
      type: 'tab',
      location: location,
        tabUrl: tabUrl,
        listId: listId
    });
  });
  
    // 獲取容器內的群組元素
    const groupElements = listContainer.querySelectorAll('.tab-group[data-drag-type="group"]');
  groupElements.forEach((element) => {
    // 跳過被拖曳的原始元素
    if (element === pointerDragState.sourceElement) return;
    
    const groupId = element.dataset.groupId;
    
    targets.push({
      element: element,
      type: 'group',
      location: {
        locationType: 'group',
        groupId: groupId
      },
        groupId: groupId,
        listId: listId
    });
  });
  
  // 獲取空群組的 drop target 區域
    const emptyGroupDropTargets = listContainer.querySelectorAll('.empty-group-drop-target[data-drag-type="group-empty"]');
  emptyGroupDropTargets.forEach((element) => {
    // 跳過被拖曳的原始元素
    if (element === pointerDragState.sourceElement) return;
    
    const groupId = element.dataset.groupId;
    
    targets.push({
      element: element,
      type: 'group-empty',
      location: {
        locationType: 'group',
        groupId: groupId
      },
        groupId: groupId,
        listId: listId
      });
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
 * 管理「視覺上為空」的分頁容器可見性
 *
 * 當某個 `ul.ungrouped-tabs` 或 `.tabs-container` 裡的子元素都被拖走時，
 * 容器本身仍然保留 margin/padding，會留下多餘的垂直空白。
 *
 * 規則：
 * - 若容器內沒有任何「可見且非 placeholder」的子元素，且也沒有 placeholder，則暫時隱藏
 * - 只要之後有子元素或 placeholder，便恢復顯示
 */
function manageEmptyContainers() {
  const containers = document.querySelectorAll('.ungrouped-tabs, .tabs-container');

  containers.forEach((container) => {
    // 是否有可見子元素（排除 placeholder）
    const hasVisibleChildren = Array.from(container.children).some((child) => {
      if (child.classList.contains('drag-placeholder')) return false;
      const style = window.getComputedStyle(child);
      return style.display !== 'none';
    });

    // 如果還有 placeholder，容器必須顯示，否則 placeholder 會看不見
    const hasPlaceholder = !!container.querySelector('.drag-placeholder');

    if (!hasVisibleChildren && !hasPlaceholder) {
      container.style.display = 'none';
    } else {
      container.style.display = '';
    }
  });
}

/**
 * 檢查是否應該更新 placeholder 位置（穩定性判斷）
 * @param {HTMLElement} newTarget - 新的目標元素
 * @param {string} newPosition - 新的插入位置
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
 */
function performCollisionDetection() {
  if (!pointerDragState.isActive || !pointerDragState.sourceElement) return;

  const { currentPosition, type: draggedType } = pointerDragState;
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
    const rect = target.element.getBoundingClientRect();
    if (isElementInViewport(rect)) {
      visibleTargets.push({ ...target, rect });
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
            // 滑鼠在兩個元素之間，使用中點判斷以實現連續的視覺體驗
            // - 如果滑鼠在中點上方，保持在當前元素位置（after）
            // - 如果滑鼠在中點下方，切換到下一個元素位置（before）
            const midpoint = (currentRect.bottom + nextTarget.rect.top) / 2;
            
            if (mouseY < midpoint) {
              // 更接近當前元素，保持在當前元素位置
              closestTarget = currentTarget;
              insertPosition = 'after';
            } else {
              // 更接近下一個元素，切換到下一個元素位置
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
  
  // Phase 3: 如果清單使用 items 結構，直接操作 DOM，但也更新 placeholder 以提供視覺反饋
  const sourceList = allLists.find(l => l.id === pointerDragState.sourceListId);
  if (sourceList && sourceList.items && Array.isArray(sourceList.items)) {
    if (closestTarget) {
      let targetElement = closestTarget.element;
      const sourceElement = pointerDragState.sourceElement;
      
      // 確定目標容器和源容器
      // 對於分頁：容器是 .tabs-container（可能是未分組的或群組內的）
      // 對於群組：容器是 .groups-container
      let targetContainer = null;
      let sourceContainer = null;
      
      // 檢查源元素類型
      const isSourceGroup = sourceElement.classList.contains('tab-group');
      const isSourceTab = sourceElement.tagName === 'LI' && sourceElement.dataset.dragType === 'tab';
      
      // 檢查目標元素類型
      const isTargetGroup = targetElement.classList.contains('tab-group');
      const isTargetTab = targetElement.tagName === 'LI' && targetElement.dataset.dragType === 'tab';
      const isTargetEmptyGroup = targetElement.classList.contains('empty-group-drop-target');
      
      // 獲取目標元素所在的 .groups-container（所有元素都在這個容器中）
      if (!targetElement) {
        return;
      }
      
      const groupsContainer = targetElement.closest('.groups-container');
      if (!groupsContainer) {
        return;
      }
      
      sourceContainer = sourceElement.parentNode;
      
      // 確定目標容器和插入位置
      if (isSourceTab && isTargetGroup) {
        // 情況 1：分頁拖到群組位置
        // 需要將分頁插入到未分組的 .tabs-container 中，位置對應群組的位置
        targetContainer = groupsContainer;
        
        // 找到或創建未分組容器
        let ungroupedContainer = null;
        if (insertPosition === 'before') {
          // 插入到群組之前：找到群組前面的未分組容器，或創建一個
          if (targetElement && targetElement.previousSibling) {
            let prevSibling = targetElement.previousSibling;
            while (prevSibling) {
              if (prevSibling.classList && prevSibling.classList.contains('ungrouped-tabs')) {
                ungroupedContainer = prevSibling;
                break;
              }
              prevSibling = prevSibling.previousSibling;
            }
          }
          
          if (!ungroupedContainer) {
            // 創建新的未分組容器並插入到群組之前
            ungroupedContainer = document.createElement('ul');
            ungroupedContainer.className = 'tabs-container ungrouped-tabs';
            // 確保 targetElement 是 groupsContainer 的直接子節點
            if (targetElement && groupsContainer.contains(targetElement) && targetElement.parentNode === groupsContainer) {
              groupsContainer.insertBefore(ungroupedContainer, targetElement);
            } else {
              groupsContainer.insertBefore(ungroupedContainer, groupsContainer.firstChild);
            }
          }
          
          // 插入到未分組容器的末尾
          targetContainer = ungroupedContainer;
          targetElement = ungroupedContainer.lastElementChild; // 如果為 null，會插入到容器開頭
          insertPosition = targetElement ? 'after' : 'before';
          
        } else {
          // insertPosition === 'after'，插入到群組之後
          // 找到群組後面的未分組容器，或創建一個
          let nextSibling = targetElement.nextSibling;
          while (nextSibling) {
            if (nextSibling.classList && nextSibling.classList.contains('ungrouped-tabs')) {
              ungroupedContainer = nextSibling;
              break;
            }
            if (nextSibling.classList && nextSibling.classList.contains('tab-group')) {
              // 遇到下一個群組，需要創建新的未分組容器
              break;
            }
            nextSibling = nextSibling.nextSibling;
          }
          
          if (!ungroupedContainer) {
            // 創建新的未分組容器並插入到群組之後
            ungroupedContainer = document.createElement('ul');
            ungroupedContainer.className = 'tabs-container ungrouped-tabs';
            // 確保 targetElement 是 groupsContainer 的直接子節點
            if (targetElement && groupsContainer.contains(targetElement) && targetElement.parentNode === groupsContainer) {
              const nextSibling = targetElement.nextSibling;
              if (nextSibling) {
                groupsContainer.insertBefore(ungroupedContainer, nextSibling);
              } else {
                groupsContainer.appendChild(ungroupedContainer);
              }
            } else {
              groupsContainer.appendChild(ungroupedContainer);
            }
          }
          
          // 插入到未分組容器的開頭
          targetContainer = ungroupedContainer;
          targetElement = ungroupedContainer.firstElementChild; // 如果為 null，會插入到容器開頭
          insertPosition = 'before';
        }
        
        // 更新 data-groupId（清除，因為是未分組）
        if (sourceElement.dataset.groupId !== undefined) {
          delete sourceElement.dataset.groupId;
        }
        sourceElement.removeAttribute('data-group-id');
        
      } else if (isSourceGroup && isTargetTab) {
        // 情況 2：群組拖到分頁位置
        // 簡化邏輯：直接將群組插入到該分頁的位置，就像分頁拖動一樣
        targetContainer = groupsContainer;
        
        // 找到分頁所在的 .tabs-container（無論是在群組內還是在未分組區域）
        if (!targetElement) {
          return;
        }
        const tabsContainer = targetElement.closest('.tabs-container');
        if (tabsContainer) {
          // 檢查 .tabs-container 是否在群組內
          const parentGroup = tabsContainer.closest('.tab-group');
          if (parentGroup) {
            // 分頁在群組內：找到該群組在 .groups-container 中的位置
            // 將群組插入到該群組之前或之後
            if (insertPosition === 'before') {
              targetElement = parentGroup;
              insertPosition = 'before';
            } else {
              targetElement = parentGroup.nextSibling;
              insertPosition = 'before';
            }
          } else {
            // 分頁在未分組區域：.tabs-container 是 .groups-container 的直接子元素
            // 直接將群組插入到 .tabs-container 之前或之後
            if (insertPosition === 'before') {
              targetElement = tabsContainer;
              insertPosition = 'before';
            } else {
              targetElement = tabsContainer.nextSibling;
              insertPosition = 'before';
            }
          }
        } else {
          // 如果找不到 tabsContainer，使用原始 targetElement 的父容器
          const parentTabsContainer = targetElement.parentNode;
          if (parentTabsContainer && parentTabsContainer.classList.contains('tabs-container')) {
            const parentGroup = parentTabsContainer.closest('.tab-group');
            if (parentGroup) {
              // 在群組內
              if (insertPosition === 'before') {
                targetElement = parentGroup;
                insertPosition = 'before';
              } else {
                targetElement = parentGroup.nextSibling;
                insertPosition = 'before';
              }
            } else {
              // 在未分組區域
              if (insertPosition === 'before') {
                targetElement = parentTabsContainer;
                insertPosition = 'before';
              } else {
                targetElement = parentTabsContainer.nextSibling;
                insertPosition = 'before';
              }
            }
          }
        }
        
      } else if (isTargetGroup) {
        // 情況 3：目標是群組（同類型拖動）
        targetContainer = groupsContainer;
        
      } else if (isTargetTab) {
        // 情況 4：目標是分頁（同類型拖動）
        targetContainer = targetElement.parentNode; // .tabs-container
        
      } else if (isTargetEmptyGroup) {
        // 情況 5：目標是空群組的 drop target
        targetContainer = targetElement.parentNode; // .tabs-container
      }
      
      // 如果找不到目標容器，不執行移動
      if (!targetContainer) {
        return;
      }
      
      // 確保源容器和目標容器類型匹配
      // 對於分頁，目標容器應該是 .tabs-container
      // 對於群組，目標容器應該是 .groups-container
      if (isSourceTab && !targetContainer.classList.contains('tabs-container')) {
        console.warn('[Drag] Source is tab but target container is not tabs-container');
        return;
      }
      if (isSourceGroup && !targetContainer.classList.contains('groups-container')) {
        console.warn('[Drag] Source is group but target container is not groups-container');
        return;
      }
      
      // 使用穩定性判斷，避免頻繁移動
      const lastTarget = pointerDragState.lastPlaceholderTarget;
      const lastPosition = pointerDragState.lastPlaceholderPosition;
      
      // 如果目標和位置相同，不移動（避免來回切換）
      // 但要注意：lastTarget 可能是 placeholder 的目標，而不是實際 DOM 元素的目標
      // 所以我們需要比較實際的 DOM 元素位置
      const isSamePosition = lastTarget === targetElement && lastPosition === insertPosition;
      
      // 如果目標與上一次相同，直接返回（避免來回跳動）
      if (isSamePosition) {
        return;
      }
      
      // 執行 DOM 移動
      if (sourceContainer !== targetContainer) {
        // 跨容器移動：先從源容器移除，再插入到目標容器
        sourceElement.remove();
        
        // 如果是分頁跨容器移動，需要更新 data-groupId
        if (isSourceTab) {
          // 檢查目標容器是否為未分組的 .tabs-container
          if (targetContainer.classList.contains('ungrouped-tabs')) {
            // 移動到未分組區域，清除 groupId
            sourceElement.removeAttribute('data-group-id');
            // 確保 dataset.groupId 為 undefined
            if (sourceElement.dataset.groupId !== undefined) {
              delete sourceElement.dataset.groupId;
            }
          } else {
            // 移動到群組內，設置 groupId
            const targetGroup = targetContainer.closest('.tab-group');
            if (targetGroup && targetGroup.dataset.groupId) {
              sourceElement.dataset.groupId = targetGroup.dataset.groupId;
            }
          }
        }
        
        // 插入到目標容器
        if (targetElement && targetContainer.contains(targetElement)) {
          // 確保 targetElement 是 targetContainer 的子節點
          if (insertPosition === 'before') {
            targetContainer.insertBefore(sourceElement, targetElement);
          } else {
            // insertPosition === 'after'
            const nextSibling = targetElement.nextSibling;
            if (nextSibling) {
              targetContainer.insertBefore(sourceElement, nextSibling);
            } else {
              targetContainer.appendChild(sourceElement);
            }
          }
        } else {
          // targetElement 為 null 或不是 targetContainer 的子節點，插入到容器開頭或末尾
          if (insertPosition === 'before') {
            if (targetContainer.firstChild) {
              targetContainer.insertBefore(sourceElement, targetContainer.firstChild);
            } else {
              targetContainer.appendChild(sourceElement);
            }
          } else {
            targetContainer.appendChild(sourceElement);
          }
        }
      } else {
        // 同容器內移動
        if (targetElement && targetContainer.contains(targetElement)) {
          // 確保 targetElement 是 targetContainer 的子節點
          if (insertPosition === 'before') {
            if (sourceElement !== targetElement) {
              targetContainer.insertBefore(sourceElement, targetElement);
            }
          } else {
            // insertPosition === 'after'
            if (sourceElement !== targetElement) {
              const nextSibling = targetElement.nextSibling;
              if (nextSibling && nextSibling !== sourceElement) {
                targetContainer.insertBefore(sourceElement, nextSibling);
              } else if (!nextSibling) {
                targetContainer.appendChild(sourceElement);
              }
            }
          }
        } else {
          // targetElement 為 null 或不是 targetContainer 的子節點（容器為空），插入到容器開頭或末尾
          if (insertPosition === 'before') {
            if (targetContainer.firstChild) {
              targetContainer.insertBefore(sourceElement, targetContainer.firstChild);
            } else {
              targetContainer.appendChild(sourceElement);
            }
          } else {
            targetContainer.appendChild(sourceElement);
          }
        }
      }
      
      // 更新狀態（在執行 DOM 移動之前更新，以便 placeholder 能正確顯示）
      pointerDragState.currentTarget = targetElement;
      pointerDragState.currentInsertType = insertPosition;
      pointerDragState.lastPlaceholderTarget = targetElement;
      pointerDragState.lastPlaceholderPosition = insertPosition;
      
      // 更新 placeholder 位置以提供視覺反饋（在執行 DOM 移動之後更新，確保 placeholder 顯示在正確位置）
      if (pointerDragState.placeholderElement) {
        updatePlaceholderForItemsStructure(
          targetElement,
          insertPosition,
          isSourceTab,
          isSourceGroup,
          isTargetTab,
          isTargetGroup,
          groupsContainer,
          targetContainer
        );
      }

      // DOM 結構變動後，檢查是否有容器成為「視覺上的空容器」
      manageEmptyContainers();
      
      // 記錄目標清單 ID（用於跨清單拖曳）
      if (closestTarget && closestTarget.listId) {
        pointerDragState.currentTargetListId = closestTarget.listId;
      } else {
        // 如果沒有明確的 listId，從目標元素所在的清單容器獲取
        const targetListContainer = targetElement ? targetElement.closest('.list-section') : null;
        if (targetListContainer) {
          pointerDragState.currentTargetListId = targetListContainer.dataset.listId;
        }
      }
    } else {
      // 沒有找到目標（例如滑鼠在所有元素上方或下方），但可能仍需要更新 placeholder
      // 檢查是否應該顯示在最前面或最後面
      const sourceContainer = getSourceListContainer();
      if (sourceContainer && pointerDragState.placeholderElement) {
        const sourceElement = pointerDragState.sourceElement;
        const isSourceGroup = sourceElement.classList.contains('tab-group');
        const isSourceTab = sourceElement.tagName === 'LI' && sourceElement.dataset.dragType === 'tab';
        const groupsContainer = sourceContainer.querySelector('.groups-container');
        
        if (groupsContainer) {
          const firstChild = groupsContainer.firstElementChild;
          
          // 檢查滑鼠是否在所有元素上方（應該插入到最前面）
          if (visibleTargets.length > 0) {
            const firstTarget = visibleTargets[0];
            const containerRect = sourceContainer.getBoundingClientRect();
            const isInHorizontalRange = mouseX >= containerRect.left && mouseX <= containerRect.right;
            
            if (isInHorizontalRange && mouseY < firstTarget.rect.top) {
              // 滑鼠在所有元素上方，應該插入到最前面
              if (isSourceTab && firstChild && firstChild.classList.contains('tab-group')) {
                // 第一個元素是群組，分頁應該插入到未分組容器中
                let ungroupedContainer = null;
                let prevSibling = firstChild.previousSibling;
                while (prevSibling) {
                  if (prevSibling.classList && prevSibling.classList.contains('ungrouped-tabs')) {
                    ungroupedContainer = prevSibling;
                    break;
                  }
                  prevSibling = prevSibling.previousSibling;
                }
                
                if (!ungroupedContainer) {
                  ungroupedContainer = document.createElement('ul');
                  ungroupedContainer.className = 'tabs-container ungrouped-tabs';
                  groupsContainer.insertBefore(ungroupedContainer, firstChild);
                }
                
                updatePlaceholderForItemsStructure(
                  ungroupedContainer.firstElementChild,
                  'before',
                  isSourceTab,
                  isSourceGroup,
                  false,
                  false,
                  groupsContainer,
                  ungroupedContainer
                );
              } else if (firstChild) {
                // 第一個元素是分頁或群組，直接插入到它之前
                updatePlaceholderForItemsStructure(
                  firstChild,
                  'before',
                  isSourceTab,
                  isSourceGroup,
                  firstChild.tagName === 'LI',
                  firstChild.classList.contains('tab-group'),
                  groupsContainer,
                  firstChild.parentNode
                );
              }
            }
          }
        }
      }
    }
    return;
  }
  
  /**
   * 為 items 結構更新 placeholder 位置（提供視覺反饋）
   */
  function updatePlaceholderForItemsStructure(targetElement, insertPosition, isSourceTab, isSourceGroup, isTargetTab, isTargetGroup, groupsContainer, targetContainer) {
    if (!pointerDragState.placeholderElement || !groupsContainer) return;
    
    const placeholder = pointerDragState.placeholderElement;
    let placeholderTargetElement = targetElement;
    let placeholderInsertPosition = insertPosition;
    let placeholderTargetContainer = targetContainer || groupsContainer;
    
    if (isSourceTab && isTargetGroup) {
      // 分頁拖到群組位置：placeholder 應該顯示在未分組容器中
      let ungroupedContainer = null;
      if (insertPosition === 'before') {
        let prevSibling = targetElement.previousSibling;
        while (prevSibling) {
          if (prevSibling.classList && prevSibling.classList.contains('ungrouped-tabs')) {
            ungroupedContainer = prevSibling;
            break;
          }
          prevSibling = prevSibling.previousSibling;
        }
        if (!ungroupedContainer) {
          ungroupedContainer = document.createElement('ul');
          ungroupedContainer.className = 'tabs-container ungrouped-tabs';
          // 確保 targetElement 是 groupsContainer 的直接子節點
          if (targetElement && groupsContainer.contains(targetElement) && targetElement.parentNode === groupsContainer) {
            groupsContainer.insertBefore(ungroupedContainer, targetElement);
          } else {
            groupsContainer.insertBefore(ungroupedContainer, groupsContainer.firstChild);
          }
        }
        if (ungroupedContainer) {
          placeholderTargetContainer = ungroupedContainer;
          placeholderTargetElement = ungroupedContainer.lastElementChild;
          placeholderInsertPosition = placeholderTargetElement ? 'after' : 'before';
        }
      } else {
        if (targetElement && targetElement.nextSibling) {
          let nextSibling = targetElement.nextSibling;
          while (nextSibling) {
            if (nextSibling.classList && nextSibling.classList.contains('ungrouped-tabs')) {
              ungroupedContainer = nextSibling;
              break;
            }
            if (nextSibling.classList && nextSibling.classList.contains('tab-group')) {
              break;
            }
            nextSibling = nextSibling.nextSibling;
          }
        }
        if (!ungroupedContainer) {
          ungroupedContainer = document.createElement('ul');
          ungroupedContainer.className = 'tabs-container ungrouped-tabs';
          // 確保 targetElement 是 groupsContainer 的直接子節點
          if (targetElement && groupsContainer.contains(targetElement) && targetElement.parentNode === groupsContainer) {
            const nextSibling = targetElement.nextSibling;
            if (nextSibling) {
              groupsContainer.insertBefore(ungroupedContainer, nextSibling);
            } else {
              groupsContainer.appendChild(ungroupedContainer);
            }
          } else {
            groupsContainer.appendChild(ungroupedContainer);
          }
        }
        if (ungroupedContainer) {
          placeholderTargetContainer = ungroupedContainer;
          placeholderTargetElement = ungroupedContainer.firstElementChild;
          placeholderInsertPosition = 'before';
        }
      }
    } else if (isSourceGroup && isTargetTab) {
      // 群組拖到分頁位置：placeholder 應該顯示在 .groups-container 中
      // 簡化邏輯：顯示在分頁所在的位置（如果分頁在群組內，顯示在該群組之前或之後）
      const tabsContainer = targetElement.closest('.tabs-container');
      if (tabsContainer) {
        const parentGroup = tabsContainer.closest('.tab-group');
        placeholderTargetContainer = groupsContainer;
        if (parentGroup) {
          // 分頁在群組內：顯示在該群組之前或之後
          if (insertPosition === 'before') {
            placeholderTargetElement = parentGroup;
            placeholderInsertPosition = 'before';
          } else {
            placeholderTargetElement = parentGroup.nextSibling;
            placeholderInsertPosition = 'before';
          }
        } else {
          // 分頁在未分組區域：顯示在 .tabs-container 之前或之後
          if (insertPosition === 'before') {
            placeholderTargetElement = tabsContainer;
            placeholderInsertPosition = 'before';
          } else {
            placeholderTargetElement = tabsContainer.nextSibling;
            placeholderInsertPosition = 'before';
          }
        }
      }
    } else {
      // 同類型拖動：使用原始目標和位置
      placeholderTargetContainer = targetContainer || (targetElement ? targetElement.parentNode : groupsContainer);
      placeholderTargetElement = targetElement;
      placeholderInsertPosition = insertPosition;
    }
    
    // 如果沒有確定目標容器，使用 groups-container
    if (!placeholderTargetContainer) {
      placeholderTargetContainer = groupsContainer;
    }
    
    // 更新 placeholder 位置
    const currentParent = placeholder.parentNode;
    
    if (placeholderTargetContainer !== currentParent) {
      placeholder.remove();
    }
    
    // 調整 placeholder 樣式
    if (placeholderTargetContainer.classList && placeholderTargetContainer.classList.contains('tabs-container')) {
      placeholder.style.display = 'list-item';
    } else if (placeholderTargetContainer.classList && placeholderTargetContainer.classList.contains('groups-container')) {
      placeholder.style.display = 'block';
    }
    
    // 插入 placeholder
    if (placeholderTargetElement && placeholderTargetElement.parentNode === placeholderTargetContainer) {
      if (placeholderInsertPosition === 'before') {
        placeholderTargetContainer.insertBefore(placeholder, placeholderTargetElement);
      } else {
        const nextSibling = placeholderTargetElement.nextSibling;
        if (nextSibling) {
          placeholderTargetContainer.insertBefore(placeholder, nextSibling);
        } else {
          placeholderTargetContainer.appendChild(placeholder);
        }
      }
    } else {
      // placeholderTargetElement 為 null 或不在容器中，插入到容器開頭或末尾
      if (placeholderInsertPosition === 'before') {
        placeholderTargetContainer.insertBefore(placeholder, placeholderTargetContainer.firstChild);
      } else {
        placeholderTargetContainer.appendChild(placeholder);
      }
    }
  }
  
  // 舊的邏輯：使用 placeholder（適用於 groups + ungroupedTabs 結構）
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
 * @param {HTMLElement|null} targetElement - 目標元素，null 表示插入到最後
 * @param {string} insertPosition - 'before' | 'after'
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
  if (insertBeforeElement && targetParent.contains(insertBeforeElement)) {
    // 確保 insertBeforeElement 在目標父容器中
    targetParent.insertBefore(placeholder, insertBeforeElement);
  } else {
    // 插入到最後
    targetParent.appendChild(placeholder);
  }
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
    // 如果點擊的是 link，允許點擊（不阻止預設行為）
    if (pointerDragState.clickedLink && !pointerDragState.hasMoved) {
      // 允許 link 的預設行為（打開連結）
      // 不阻止事件，讓瀏覽器正常處理點擊
      pointerDragState.clickedLink = null;
    }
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

  const { type: draggedType, sourceListId, sourceLocation, currentTarget, currentInsertType, currentTargetListId } = pointerDragState;
  
  // 獲取目標清單（支援跨清單拖曳）
  const targetListId = currentTargetListId || sourceListId;
  const isCrossList = targetListId !== sourceListId;
  
  const list = allLists.find(l => l.id === targetListId);
  
  if (!list) {
    console.error('[Drag] Target list not found:', targetListId);
    cleanupPointerDrag();
    return;
  }

  // 構建視覺順序
  const visualOrder = buildVisualOrder(list);
  
  // 計算目標 visualIndex
  let targetVisualIndex = -1;
  
  if (currentTarget && currentInsertType) {
    // 有明確的目標元素和插入位置
    const targetElement = currentTarget;
    const targetType = targetElement.dataset.dragType; // 'tab' 或 'group'
    
    if (targetType === 'tab') {
      // 目標是分頁
      const tabUrl = targetElement.dataset.tabUrl;
      const groupId = targetElement.dataset.groupId;
      
      // 在視覺順序中找到對應的分頁
      // 使用對象引用匹配（最精確）
      for (let i = 0; i < visualOrder.length; i++) {
        const u = visualOrder[i];
        if (u.type !== 'tab') continue;
        
        // 先嘗試 URL 匹配
        if (u.data.url === tabUrl) {
          // 如果是群組內的分頁，需要檢查 groupId
          if (groupId && groupId !== 'ungrouped' && groupId !== null) {
            // 檢查這個分頁是否在指定的群組中
            const group = list.groups?.find(g => g.id === groupId);
            if (group && group.tabs?.includes(u.data)) {
              targetVisualIndex = i;
              break;
            }
          } else {
            // 未分組分頁，檢查是否在 ungroupedTabs 中
            if (list.ungroupedTabs?.includes(u.data)) {
              targetVisualIndex = i;
              break;
            }
          }
        }
      }
    } else if (targetType === 'group') {
      // 目標是群組
      const groupId = targetElement.dataset.groupId;
      
      // 在視覺順序中找到對應的群組
      for (let i = 0; i < visualOrder.length; i++) {
        const u = visualOrder[i];
        if (u.type === 'group' && u.data.id === groupId) {
          targetVisualIndex = i;
          break;
        }
      }
    } else if (targetType === 'group-empty') {
      // 目標是空群組的 drop target
      const groupId = targetElement.dataset.groupId;
      
      // 在視覺順序中找到對應的群組
      for (let i = 0; i < visualOrder.length; i++) {
        const u = visualOrder[i];
        if (u.type === 'group' && u.data.id === groupId) {
          targetVisualIndex = i;
          break;
        }
      }
    }
    
    // 根據插入位置調整 visualIndex
    if (targetVisualIndex >= 0) {
      if (currentInsertType === 'after') {
        targetVisualIndex += 1;
      }
      // 'before' 時不需要調整，直接使用 targetVisualIndex
    }
  }
  
  // 如果沒有找到目標，插入到最後
  if (targetVisualIndex < 0) {
    targetVisualIndex = visualOrder.length;
  }
  
  // 檢查 No-Op（同清單內移動時，如果位置沒有改變，不需要執行）
  if (sourceListId === targetListId && sourceLocation) {
    const sourceList = allLists.find(l => l.id === sourceListId);
    const sourceElement = pointerDragState.sourceElement;
    
    // Phase 3: 如果使用新機制（items 結構），直接比較 DOM 位置
    if (sourceList && sourceList.items && Array.isArray(sourceList.items) && sourceElement) {
      const originalParent = pointerDragState.originalParent;
      const originalNextSibling = pointerDragState.originalNextSibling;
      const currentParent = sourceElement.parentNode;
      const currentNextSibling = sourceElement.nextSibling;
      
      // 檢查是否回到原始位置
      const isBackToOriginalPosition = (
        currentParent === originalParent &&
        currentNextSibling === originalNextSibling
      );
      
      // 如果回到原始位置，則為 No-Op
      if (isBackToOriginalPosition) {
        // 已經在原始位置，不需要做任何操作
        cleanupPointerDrag();
        return;
      }
      
      // 如果不在原始位置，檢查目標位置是否就是原始位置
      // 這意味著用戶拖動後想要放回原位置
      const currentTarget = pointerDragState.currentTarget;
      const currentInsertType = pointerDragState.currentInsertType;
      
      if (currentTarget && currentInsertType) {
        // 檢查目標位置是否對應原始位置
        // 如果目標是 originalNextSibling 且 insertType 是 'before'，則回到原始位置
        // 或者如果目標是 originalParent 的最後一個子元素且 insertType 是 'after'，且 originalNextSibling 是 null
        if (currentTarget === originalNextSibling && currentInsertType === 'before') {
          // 目標是原始位置的下一個兄弟元素，且插入類型是 'before'，意味著回到原始位置
          // 恢復 DOM 到原始位置
          if (originalNextSibling && originalNextSibling.parentNode === originalParent) {
            originalParent.insertBefore(sourceElement, originalNextSibling);
          } else {
            originalParent.appendChild(sourceElement);
          }
          cleanupPointerDrag();
          return;
        }
        
        // 檢查是否目標位置就是原始位置（通過檢查目標元素的 previousSibling）
        if (currentInsertType === 'before' && currentTarget.previousSibling === sourceElement) {
          // 目標位置就在源元素之後，但我們想要回到原始位置
          // 這意味著源元素已經在目標位置之前了，需要恢復
          if (originalNextSibling && originalNextSibling.parentNode === originalParent) {
            originalParent.insertBefore(sourceElement, originalNextSibling);
          } else {
            originalParent.appendChild(sourceElement);
          }
          cleanupPointerDrag();
          return;
        }
      }
    } else {
      // 舊機制：使用 buildVisualOrder
    const currentVisualOrder = buildVisualOrder(list);
    let sourceVisualIdx = -1;
    
    if (draggedType === 'tab') {
      // 使用 location 對象來精確定位
      if (sourceList) {
        const tabInfo = getTabByLocation(sourceList, sourceLocation);
        if (tabInfo?.tab) {
          // 使用 tab 對象來匹配
          sourceVisualIdx = currentVisualOrder.findIndex(u => u.type === 'tab' && u.data === tabInfo.tab);
          // 如果找不到，使用 URL 作為後備
          if (sourceVisualIdx === -1) {
            sourceVisualIdx = currentVisualOrder.findIndex(u => u.type === 'tab' && u.data.url === tabInfo.tab.url);
          }
        }
      }
    } else if (draggedType === 'group') {
      // 獲取 draggedId
      const draggedId = sourceLocation.groupId || sourceLocation.id;
      sourceVisualIdx = currentVisualOrder.findIndex(u => u.type === 'group' && u.data.id === draggedId);
    }
    
    // 檢查是否為 No-Op
    if (sourceVisualIdx >= 0) {
      // 如果目標位置是源位置或源位置+1（插入到源位置之後），則為 No-Op
      if (targetVisualIndex === sourceVisualIdx || targetVisualIndex === sourceVisualIdx + 1) {
        cleanupPointerDrag();
        return;
      }
      
      // 如果源位置在目標位置之前，需要減 1（因為先移除源元素）
      if (sourceVisualIdx < targetVisualIndex) {
        targetVisualIndex -= 1;
        }
      }
    }
  }
  
  // 獲取 draggedId 和 sourceGroupId
  let draggedId = null;
  let sourceGroupId = null;
  
  if (draggedType === 'tab') {
    if (sourceLocation) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList) {
        const tabInfo = getTabByLocation(sourceList, sourceLocation);
        if (tabInfo?.tab) {
          draggedId = tabInfo.tab.url;
        }
      }
      sourceGroupId = sourceLocation.locationType === 'group' ? sourceLocation.groupId : null;
    }
    
    // 如果無法從 sourceLocation 獲取，嘗試從 sourceElement 獲取
    if (!draggedId && pointerDragState.sourceElement) {
      draggedId = pointerDragState.sourceElement.dataset.tabUrl;
    }
  } else if (draggedType === 'group') {
    draggedId = sourceLocation?.groupId || sourceLocation?.id;
    
    // 如果無法從 sourceLocation 獲取，嘗試從 sourceElement 獲取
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
  
  // 判斷目標位置是在群組內還是在未分組區域
  let targetGroupId = null;
  let targetTabIndex = null;
  
  if (draggedType === 'tab' && currentTarget && currentInsertType) {
    const targetElement = currentTarget;
    const targetType = targetElement.dataset.dragType;
    
    if (targetType === 'tab') {
      const groupId = targetElement.dataset.groupId;
      // 如果目標分頁在群組內，需要直接更新群組的 tabs 陣列
      if (groupId && groupId !== 'ungrouped' && groupId !== null) {
        targetGroupId = groupId;
        // 獲取目標分頁在群組中的索引
        const targetGroup = list.groups?.find(g => g.id === groupId);
        if (targetGroup && targetGroup.tabs) {
          const targetTabUrl = targetElement.dataset.tabUrl;
          // 先找到目標分頁對象
          const targetTab = targetGroup.tabs.find(t => t.url === targetTabUrl);
          if (targetTab) {
            // 獲取目標分頁的當前索引
            let currentTargetIndex = targetGroup.tabs.indexOf(targetTab);
            
            // 如果是同群組內移動，需要考慮源分頁的影響
            if (sourceGroupId === targetGroupId && sourceLocation) {
              const sourceTabInfo = getTabByLocation(list, sourceLocation);
              if (sourceTabInfo && sourceTabInfo.tab) {
                const sourceIndex = sourceTabInfo.tabIndex;
                // 如果源分頁在目標分頁之前，移除源分頁後目標索引會減 1
                if (sourceIndex < currentTargetIndex) {
                  currentTargetIndex -= 1;
                }
              }
            }
            
            targetTabIndex = currentTargetIndex;
            // 根據插入位置調整索引
            if (currentInsertType === 'after') {
              targetTabIndex += 1;
            }
          }
        }
      }
    } else if (targetType === 'group-empty') {
      // 目標是空群組的 drop target
      const groupId = targetElement.dataset.groupId;
      if (groupId && groupId !== 'ungrouped' && groupId !== null) {
        targetGroupId = groupId;
        targetTabIndex = 0; // 插入到空群組的第一個位置
      }
    }
  }
  
  // Phase 3: 如果清單使用 items 結構，直接從 DOM 反序列化並保存
  const targetList = allLists.find(l => l.id === targetListId);
  const sourceList = allLists.find(l => l.id === sourceListId);
  
  if (targetList && targetList.items && Array.isArray(targetList.items)) {
    // 使用新的 DOM manipulation 方式
    // 注意：在拖曳過程中，DOM 已經被直接操作（通過 insertBefore）
    // 所以這裡只需要從 DOM 反序列化並保存
    
    // 清理視覺元素
    cleanupPointerDrag();
    
    try {
      // 如果是跨清單拖曳，需要更新兩個清單
      if (isCrossList && sourceList && sourceList.items && Array.isArray(sourceList.items)) {
        // 先更新源清單（元素已經被移動到目標清單，所以源清單的 DOM 中已經沒有這個元素了）
        const sourceResponse = await persistDOMState(sourceListId);
        if (sourceResponse?.list) {
          const sourceListIndex = allLists.findIndex(l => l.id === sourceListId);
          if (sourceListIndex !== -1) {
            allLists[sourceListIndex] = sourceResponse.list;
          }
        }
      }
      
      // 更新目標清單（元素已經在目標清單的 DOM 中了）
      const targetResponse = await persistDOMState(targetListId);
      
      // 更新本地的 allLists
      if (targetResponse?.list) {
        const targetListIndex = allLists.findIndex(l => l.id === targetListId);
        if (targetListIndex !== -1) {
          allLists[targetListIndex] = targetResponse.list;
        }
      }
      
      // 重新渲染受影響的清單，確保 UI 完全同步（包括釘選按鈕、位置等）
      // 使用 setTimeout 確保 DOM 更新完成後再重新渲染
      setTimeout(() => {
        renderSingleList(targetListId);
        if (isCrossList && sourceListId) {
          renderSingleList(sourceListId);
        }
      }, 0);
      
      showStatus(isCrossList ? '已移動到其他清單' : '已更新排序', 'success');
    } catch (error) {
      console.error('[Drag] Failed to persist DOM state:', error);
      showStatus('無法更新排序', 'error');
      // 如果保存失敗，重新載入以恢復正確狀態
      await fetchAllLists();
    }
    return;
  }
  
  // 舊的邏輯：使用 groups + ungroupedTabs 結構
  // 清理視覺元素（在執行 drop 之前清理，避免視覺延遲）
  cleanupPointerDrag();
  
  // 如果目標位置在群組內，使用專門的函數處理
  if (draggedType === 'tab' && targetGroupId !== null && targetTabIndex !== null) {
    await moveTabWithinOrBetweenGroups(
      targetListId,
      draggedId,
      sourceGroupId,
      targetGroupId,
      targetTabIndex,
      sourceListId,
      sourceLocation
    );
  } else {
    // 否則使用原有的 reorderUnitByVisualIndex
    await reorderUnitByVisualIndex(
      targetListId,
      draggedId,
      draggedType,
      targetVisualIndex,
      sourceGroupId,
      sourceListId,
      sourceLocation
    );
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
    
    // 對於群組，確保 preview 中的 tabs-container 是收合的（節省空間）
    const previewTabsContainer = preview.querySelector('.tabs-container');
    if (previewTabsContainer) {
      previewTabsContainer.style.display = 'none';
    }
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
  
  // 計算預覽高度（使用原始元素的高度即可）
  let previewHeight = rect.height;
  
  // 設定固定定位樣式（使用 !important 確保覆蓋其他樣式）
  let baseStyles = `
    position: fixed !important;
    left: ${rect.left}px !important;
    top: ${rect.top}px !important;
    width: ${previewWidth}px !important;
    height: ${previewHeight}px !important;
    opacity: 0.8 !important;
    pointer-events: none !important;
    z-index: 10000 !important;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3) !important;
    border-radius: 4px !important;
    transition: none !important;
    will-change: transform !important;
    margin: 0 !important;
    visibility: visible !important;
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
  
  // 建立 placeholder 元素
  const placeholder = document.createElement('div');
  placeholder.classList.add('drag-placeholder');
  
  // 設定基本樣式（使用 !important 確保顯示）
  placeholder.style.cssText = `
    border: 2px dashed #6366f1 !important;
    border-radius: 4px !important;
    background-color: #e0e7ff !important;
    opacity: 0.6 !important;
    margin: 0 !important;
    padding: 0 !important;
    box-sizing: border-box !important;
    min-height: ${rect.height}px !important;
    height: ${rect.height}px !important;
    width: 100% !important;
    display: block !important;
    transition: none !important;
  `;
  
  // 複製 margin（保持間距）
  const marginTop = computedStyle.marginTop;
  const marginBottom = computedStyle.marginBottom;
  const marginLeft = computedStyle.marginLeft;
  const marginRight = computedStyle.marginRight;
  
  if (marginTop && marginTop !== '0px') placeholder.style.marginTop = marginTop;
  if (marginBottom && marginBottom !== '0px') placeholder.style.marginBottom = marginBottom;
  if (marginLeft && marginLeft !== '0px') placeholder.style.marginLeft = marginLeft;
  if (marginRight && marginRight !== '0px') placeholder.style.marginRight = marginRight;
  
  // 如果是列表項，需要保持列表項的顯示方式
  if (sourceElement.tagName === 'LI') {
    placeholder.style.display = 'list-item';
    // 對於列表項，寬度應該是 100%（相對於父容器）
    placeholder.style.width = '100%';
  } else {
    placeholder.style.display = computedStyle.display || 'block';
    // 對於其他元素，使用固定寬度
    placeholder.style.width = `${rect.width}px`;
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
    placeholder.style.minHeight = `${minVisibleHeight}px`;
    placeholder.style.height = `${minVisibleHeight}px`;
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
 * [DEPRECATED] 建立視覺順序（用於舊結構 groups + ungroupedTabs）
 * 
 * ⚠️ 此函數僅用於向後兼容舊結構。
 * 新結構（items）不需要此函數，因為 items 陣列順序即為視覺順序。
 * 
 * @deprecated 此函數僅保留用於舊資料遷移和向後兼容，新代碼應直接使用 list.items
 */
function buildVisualOrder(list) {
  const groups = list.groups || [];
  const ungroupedTabs = list.ungroupedTabs || [];
  const visualOrder = [];
  
  const sortedGroups = [...groups].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return 0;
  });
  
  const groupsWithInsertPos = sortedGroups.filter(g => g._insertAfterUngroupedIndex !== undefined);
  
  if (groupsWithInsertPos.length > 0) {
    const insertPoints = groupsWithInsertPos
      .map((g, idx) => ({ 
        group: g, 
        groupIndex: sortedGroups.indexOf(g),
        pos: g._insertAfterUngroupedIndex 
      }))
      .sort((a, b) => a.pos - b.pos);
    
    let ungroupedIdx = 0;
    const renderedGroupIndices = new Set();
    
    for (const insertPoint of insertPoints) {
      while (ungroupedIdx < insertPoint.pos && ungroupedIdx < ungroupedTabs.length) {
        visualOrder.push({ type: 'tab', data: ungroupedTabs[ungroupedIdx], visualIndex: visualOrder.length });
        ungroupedIdx++;
      }
      if (!renderedGroupIndices.has(insertPoint.groupIndex)) {
        visualOrder.push({ type: 'group', data: insertPoint.group, visualIndex: visualOrder.length });
        renderedGroupIndices.add(insertPoint.groupIndex);
      }
    }
    while (ungroupedIdx < ungroupedTabs.length) {
      visualOrder.push({ type: 'tab', data: ungroupedTabs[ungroupedIdx], visualIndex: visualOrder.length });
      ungroupedIdx++;
    }
    sortedGroups.forEach((group, groupIdx) => {
      if (!renderedGroupIndices.has(groupIdx)) {
        visualOrder.push({ type: 'group', data: group, visualIndex: visualOrder.length });
      }
    });
  } else {
    ungroupedTabs.forEach((tab) => {
      visualOrder.push({ type: 'tab', data: tab, visualIndex: visualOrder.length });
    });
    sortedGroups.forEach((group) => {
      visualOrder.push({ type: 'group', data: group, visualIndex: visualOrder.length });
    });
  }
  return visualOrder;
}

/**
 * [DEPRECATED] 基於未分組分頁的移除/插入索引，使用 delta 方式更新所有受影響群組的 _insertAfterUngroupedIndex
 * 
 * ⚠️ 此函數僅用於向後兼容舊結構（groups + ungroupedTabs）。
 * 新結構（items）不需要此函數，因為 items 陣列順序即為視覺順序。
 * 
 * @deprecated 此函數僅保留用於舊資料遷移，新代碼不應使用
 * 
 * @param {Object} list - 清單對象
 * @param {number|null} removedIndex - 移除的分頁在 ungroupedTabs 中的索引（如果為 null，表示沒有移除）
 * @param {number|null} insertedIndex - 插入的分頁在 ungroupedTabs 中的索引（如果為 null，表示沒有插入）
 * @param {boolean} insertAfterGroup - 是否插入到群組後面（如果為 true，只更新 _insertAfterUngroupedIndex > insertedIndex 的群組）
 */
function updateInsertAfterUngroupedIndexDelta(list, removedIndex, insertedIndex, insertAfterGroup = false) {
  if (!list.groups) return;
  
  // 情況 1：移除未分組分頁
  // 所有 _insertAfterUngroupedIndex > removedIndex 的群組，索引需要 -1
  if (removedIndex !== null && removedIndex !== undefined) {
    list.groups.forEach(group => {
      if (typeof group._insertAfterUngroupedIndex === 'number' && 
          group._insertAfterUngroupedIndex > removedIndex) {
        group._insertAfterUngroupedIndex--;
      }
    });
  }
  
  // 情況 2：插入未分組分頁
  // 如果 insertAfterGroup 為 true，只更新 _insertAfterUngroupedIndex > insertedIndex 的群組
  // 如果 insertAfterGroup 為 false，更新所有 _insertAfterUngroupedIndex >= insertedIndex 的群組
  // 注意：如果同時有移除和插入，這裡的 insertedIndex 應該是已經調整過的（考慮移除後的影響）
  if (insertedIndex !== null && insertedIndex !== undefined) {
    list.groups.forEach(group => {
      if (typeof group._insertAfterUngroupedIndex === 'number') {
        if (insertAfterGroup) {
          // 插入到群組後面，只更新 _insertAfterUngroupedIndex > insertedIndex 的群組
          if (group._insertAfterUngroupedIndex > insertedIndex) {
            group._insertAfterUngroupedIndex++;
          }
        } else {
          // 插入到未分組區域的其他位置，更新所有 _insertAfterUngroupedIndex >= insertedIndex 的群組
          if (group._insertAfterUngroupedIndex >= insertedIndex) {
            group._insertAfterUngroupedIndex++;
          }
        }
      }
    });
  }
}

/**
 * [DEPRECATED] 根據視覺順序，重建未分組列表與群組錨點，並更新群組陣列順序
 * 
 * ⚠️ 此函數僅用於向後兼容舊結構（groups + ungroupedTabs）。
 * 新結構（items）不需要此函數，因為 items 陣列順序即為視覺順序。
 * 
 * @deprecated 此函數僅保留用於舊資料遷移和向後兼容，新代碼不應使用
 */
function syncStateFromVisualOrder(list, visualOrder) {
  const newUngroupedTabs = [];
  const newGroupsOrder = []; 

  visualOrder.forEach((unit) => {
    if (unit.type === 'tab') {
      newUngroupedTabs.push(unit.data);
    } else if (unit.type === 'group') {
      newGroupsOrder.push(unit.data);
    }
  });

  list.ungroupedTabs = newUngroupedTabs;

  // 更新群組順序
  // 注意：此函數不再更新 _insertAfterUngroupedIndex，該值應由 updateInsertAfterUngroupedIndexDelta 負責更新
  if (list.groups) {
    const newGroupIds = new Set(newGroupsOrder.map(g => g.id));
    const missingGroups = list.groups.filter(g => !newGroupIds.has(g.id));
    
    // 對於沒有出現在 visualOrder 中的群組，確保它們有 _insertAfterUngroupedIndex（初始化邏輯）
    // 這只是一個安全措施，確保所有群組都有這個屬性
    const currentUngroupedCount = newUngroupedTabs.length;
    missingGroups.forEach(group => {
      if (group._insertAfterUngroupedIndex === undefined) {
        group._insertAfterUngroupedIndex = currentUngroupedCount;
      }
    });
    
    if (newGroupsOrder.length === list.groups.length) {
      list.groups = newGroupsOrder;
    } else {
      list.groups = [...newGroupsOrder, ...missingGroups];
    }
  }
}

/**
 * 從來源清單移除被拖曳的單元（分頁或群組）
 * @param {string} sourceListId - 來源清單 ID
 * @param {string} draggedId - 被拖曳的 ID（分頁 URL 或群組 ID）
 * @param {string} draggedType - 'tab' 或 'group'
 * @param {string|null} sourceGroupId - 來源群組 ID（如果是群組內的分頁）
 * @returns {Object|null} 被移除的資料物件，或 null
 */
function removeDraggedUnitFromSource(sourceListId, draggedId, draggedType, sourceGroupId = null) {
  const sourceList = allLists.find((l) => l.id === sourceListId);
  if (!sourceList) return null;

  if (draggedType === 'tab') {
    if (sourceGroupId === null) {
      // 從未分組分頁中移除
      const idx = sourceList.ungroupedTabs?.findIndex(t => t.url === draggedId) ?? -1;
      if (idx !== -1) {
        const tab = sourceList.ungroupedTabs[idx];
        sourceList.ungroupedTabs.splice(idx, 1);
        return tab;
      }
    } else {
      // 從群組中移除
      const group = sourceList.groups?.find(g => g.id === sourceGroupId);
      if (group) {
        const idx = group.tabs.findIndex(t => t.url === draggedId);
        if (idx !== -1) {
          const tab = group.tabs[idx];
          group.tabs.splice(idx, 1);
          // 如果群組變空，可以選擇是否移除群組（目前保留空群組）
          return tab;
        }
      }
    }
  } else if (draggedType === 'group') {
    // 移除整個群組
    const groupIdx = sourceList.groups?.findIndex(g => g.id === draggedId) ?? -1;
    if (groupIdx !== -1) {
      const group = sourceList.groups[groupIdx];
      sourceList.groups.splice(groupIdx, 1);
      return group;
    }
  }

  return null;
}

/**
 * 核心重構邏輯：根據視覺索引重新排列單元 (第一層排序)
 * @param {string} listId - 目標清單 ID
 * @param {string|Object} draggedIdOrLocation - 被拖曳的 ID（URL 或群組 ID）或 location 對象
 * @param {string} draggedType - 'tab' 或 'group'
 * @param {number} targetVisualIndex - 目標視覺索引
 * @param {string|null} sourceGroupId - 來源群組 ID（向後兼容，優先使用 location）
 * @param {string|null} sourceListId - 來源清單 ID
 * @param {Object|null} sourceLocation - location 對象（優先使用）
 */
async function reorderUnitByVisualIndex(listId, draggedIdOrLocation, draggedType, targetVisualIndex, sourceGroupId = null, sourceListId = null, sourceLocation = null) {
  const isCrossList = sourceListId && sourceListId !== listId;
  const draggedId = typeof draggedIdOrLocation === 'string' ? draggedIdOrLocation : (draggedIdOrLocation?.tab?.url || draggedIdOrLocation?.id);
  console.log(`%c[Reorder] Start: Type=${draggedType}, ID=${draggedId}, TargetIndex=${targetVisualIndex}, SourceList=${sourceListId || listId}`, 'color: #2563eb; font-weight: bold;');
  
  const list = allLists.find((l) => l.id === listId);
  if (!list) return;

  // 如果是跨清單拖曳，先從來源清單移除
  let draggedData = null;
  
  // 記錄未分組分頁的移除和插入索引（用於 delta 更新）
  let removedUngroupedIndex = null; // 目標清單的移除索引
  let insertedUngroupedIndex = null; // 目標清單的插入索引
  let insertAfterGroup = false; // 是否插入到群組後面
  let sourceRemovedUngroupedIndex = null; // 來源清單的移除索引（跨清單拖曳）

  if (isCrossList) {
    // 優先使用 location 對象
    if (sourceLocation && draggedType === 'tab') {
      const sourceList = allLists.find((l) => l.id === sourceListId);
      if (sourceList) {
        const tabInfo = getTabByLocation(sourceList, sourceLocation);
        if (tabInfo) {
          draggedData = tabInfo.tab;
          // 移除分頁
          if (sourceLocation.locationType === 'ungrouped') {
            // 記錄移除前的索引
            sourceRemovedUngroupedIndex = sourceLocation.tabIndex;
            sourceList.ungroupedTabs.splice(sourceLocation.tabIndex, 1);
          } else {
            const group = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
              ? sourceList.groups[sourceLocation.groupIndex]
              : sourceList.groups?.find(g => g.id === sourceLocation.groupId);
            if (group) {
              group.tabs.splice(sourceLocation.tabIndex, 1);
            }
          }
        }
      }
    } else {
      // 使用 removeDraggedUnitFromSource，需要記錄移除索引
      if (draggedType === 'tab' && sourceGroupId === null) {
        const sourceList = allLists.find((l) => l.id === sourceListId);
        if (sourceList) {
          const idx = sourceList.ungroupedTabs?.findIndex(t => t.url === draggedId) ?? -1;
          if (idx !== -1) {
            sourceRemovedUngroupedIndex = idx;
          }
        }
      }
      draggedData = removeDraggedUnitFromSource(sourceListId, draggedId, draggedType, sourceGroupId);
    }
    if (!draggedData) {
      console.error('[Reorder] Failed to remove from source list!');
      return;
    }
    // 跨清單拖曳時，將分頁的釘選狀態重置為 false
    if (draggedType === 'tab' && draggedData.pinned !== undefined) {
      draggedData.pinned = false;
    }
    // 確保目標清單有必要的結構
    if (!list.ungroupedTabs) list.ungroupedTabs = [];
    if (!list.groups) list.groups = [];
  } else {
    // 同清單內移動：先獲取 draggedData，但先不從源位置移除
    // 我們需要先構建視覺順序找到要移除的項，然後再移除
    if (draggedType === 'tab') {
      // 優先使用 location 對象
      if (sourceLocation) {
        const tabInfo = getTabByLocation(list, sourceLocation);
        if (tabInfo) {
          draggedData = tabInfo.tab;
        }
      } else {
        // 向後兼容：使用 URL 查找
        if (sourceGroupId === null) {
          const idx = list.ungroupedTabs.findIndex(t => t.url === draggedId);
          if (idx !== -1) {
            draggedData = list.ungroupedTabs[idx];
          }
        } else {
          const group = list.groups.find(g => g.id === sourceGroupId);
          if (group) {
            const idx = group.tabs.findIndex(t => t.url === draggedId);
            if (idx !== -1) {
              draggedData = group.tabs[idx];
            }
          }
        }
      }
    } else if (draggedType === 'group') {
      const groupIdx = list.groups.findIndex(g => g.id === draggedId);
      if (groupIdx !== -1) draggedData = list.groups[groupIdx];
    }
  }

  if (!draggedData) {
    console.error('[Reorder] Dragged data not found!');
    return;
  }

  // 構建視覺順序（在移除分頁之前，這樣才能正確找到要移除的項）
  let visualOrder = buildVisualOrder(list);
  
  // Debug Log: Before
  console.log('[Reorder] Order Before:', visualOrder.map((u, i) => `${i}:${u.type === 'tab' ? 'Tab' : 'Grp'}(${u.type==='tab'?u.data.url:u.data.name})`));

  // 如果是同清單內移動，從視覺順序中移除（使用 draggedData 對象引用精確匹配）
  if (!isCrossList) {
    if (draggedType === 'tab') {
      // 記錄未分組分頁的移除索引（在移除之前）
      if (sourceLocation && sourceLocation.locationType === 'ungrouped') {
        removedUngroupedIndex = sourceLocation.tabIndex;
      } else if (sourceGroupId === null) {
        // 向後兼容：使用 URL 查找
        const idx = list.ungroupedTabs.findIndex(t => t.url === draggedId);
        if (idx !== -1) {
          removedUngroupedIndex = idx;
        }
      }
      
      // 使用 draggedData 對象引用來精確匹配，避免相同 URL 的問題
      const visualIdx = visualOrder.findIndex(u => {
        if (u.type !== 'tab') return false;
        // 優先使用對象引用匹配（最精確）
        return u.data === draggedData;
      });
      if (visualIdx !== -1) {
        visualOrder.splice(visualIdx, 1);
      }
      // 無論 visualIdx 是否為 -1，都需要從源位置移除分頁
      // （因為群組內的分頁不在 visualOrder 中，visualIdx 會是 -1）
      if (sourceLocation) {
        if (sourceLocation.locationType === 'ungrouped') {
          const idx = list.ungroupedTabs.indexOf(draggedData);
          if (idx !== -1) {
            // 確保索引一致
            removedUngroupedIndex = idx;
            list.ungroupedTabs.splice(idx, 1);
          }
        } else {
          const group = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
            ? list.groups[sourceLocation.groupIndex]
            : list.groups.find(g => g.id === sourceLocation.groupId);
          if (group) {
            const idx = group.tabs.indexOf(draggedData);
            if (idx !== -1) group.tabs.splice(idx, 1);
          }
        }
      } else {
        // 向後兼容：使用 URL 查找移除
        if (sourceGroupId === null) {
          const idx = list.ungroupedTabs.indexOf(draggedData);
          if (idx !== -1) {
            removedUngroupedIndex = idx;
            list.ungroupedTabs.splice(idx, 1);
          }
        } else {
          const group = list.groups.find(g => g.id === sourceGroupId);
          if (group) {
            const idx = group.tabs.indexOf(draggedData);
            if (idx !== -1) group.tabs.splice(idx, 1);
          }
        }
      }
    } else if (draggedType === 'group') {
      const visualIdx = visualOrder.findIndex(u => u.type === 'group' && u.data.id === draggedId);
      if (visualIdx !== -1) {
        visualOrder.splice(visualIdx, 1);
        // 從群組陣列中移除
        const groupIdx = list.groups.findIndex(g => g.id === draggedId);
        if (groupIdx !== -1) list.groups.splice(groupIdx, 1);
      }
    }
  }

  let insertIndex = Math.min(targetVisualIndex, visualOrder.length);
  if (insertIndex < 0) insertIndex = 0;
  
  // 計算插入到未分組區域的索引（用於 delta 更新）
  // 需要計算在移除後，插入位置對應的未分組分頁索引
  // 注意：只有在分頁確實插入到未分組區域時，才需要設置 insertedUngroupedIndex
  // 如果插入到群組中，則不需要設置（因為會由 moveTabWithinOrBetweenGroups 處理）
  if (draggedType === 'tab') {
    // 計算插入位置之前有多少個未分組分頁
    let ungroupedCountBeforeInsert = 0;
    // 如果 insertIndex >= visualOrder.length，計算所有未分組分頁的數量
    // 如果 insertIndex < visualOrder.length，計算插入位置之前的未分組分頁數量
    const maxIndex = Math.min(insertIndex, visualOrder.length);
    for (let i = 0; i < maxIndex; i++) {
      if (visualOrder[i].type === 'tab') {
        ungroupedCountBeforeInsert++;
      }
    }
    // 檢查插入位置是否在未分組區域內
    // 插入到未分組區域的情況包括：
    // 1. 插入位置指向未分組分頁
    // 2. 插入位置指向群組（插入到群組前面，意味著插入到未分組區域）
    // 3. 插入到群組後面（插入位置在群組之後，意味著插入到未分組區域）
    // 4. 插入到最後（無論最後一個元素是什麼，都可以插入未分組分頁）
    let isInsertingToUngrouped = false;
    if (insertIndex < visualOrder.length) {
      // 插入位置指向一個元素
      const insertTarget = visualOrder[insertIndex];
      if (insertTarget?.type === 'tab') {
        // 插入位置指向未分組分頁
        isInsertingToUngrouped = true;
        insertedUngroupedIndex = ungroupedCountBeforeInsert;
      } else if (insertTarget?.type === 'group') {
        // 插入位置指向群組（插入到群組前面）
        // 這意味著插入到未分組區域，因為群組前面應該是未分組分頁的位置
        isInsertingToUngrouped = true;
        insertedUngroupedIndex = ungroupedCountBeforeInsert;
      }
      
      // 檢查插入位置之前的元素是否是群組（插入到群組後面）
      if (insertIndex > 0) {
        const prevElement = visualOrder[insertIndex - 1];
        if (prevElement?.type === 'group') {
          // 插入位置之前的元素是群組，意味著插入到群組後面
          // insertedUngroupedIndex 應該等於該群組的 _insertAfterUngroupedIndex
          insertedUngroupedIndex = prevElement.data._insertAfterUngroupedIndex ?? ungroupedCountBeforeInsert;
          insertAfterGroup = true;
        }
      }
    } else {
      // 插入到最後（insertIndex >= visualOrder.length）
      // 這意味著插入到清單末尾，無論最後一個元素是什麼，都可以插入未分組分頁
      // 如果最後一個元素是群組，插入到群組後面，應該被視為插入到未分組區域
      // 如果最後一個元素是未分組分頁，也應該被視為插入到未分組區域
      isInsertingToUngrouped = true;
      
      // 當插入到最後時，如果最後一個元素是群組，insertedUngroupedIndex 應該等於該群組的 _insertAfterUngroupedIndex
      // 如果最後一個元素是未分組分頁，insertedUngroupedIndex 應該等於 ungroupedCountBeforeInsert
      if (visualOrder.length > 0) {
        const lastElement = visualOrder[visualOrder.length - 1];
        if (lastElement?.type === 'group') {
          // 插入到群組後面，insertedUngroupedIndex 應該等於該群組的 _insertAfterUngroupedIndex
          insertedUngroupedIndex = lastElement.data._insertAfterUngroupedIndex ?? ungroupedCountBeforeInsert;
          insertAfterGroup = true;
        } else {
          // 插入到未分組分頁後面
          insertedUngroupedIndex = ungroupedCountBeforeInsert;
        }
      } else {
        // 清單為空
        insertedUngroupedIndex = 0;
      }
    }
  }
  
  visualOrder.splice(insertIndex, 0, { type: draggedType, data: draggedData });

  // Debug Log: After
  console.log('[Reorder] Order After:', visualOrder.map((u, i) => `${i}:${u.type === 'tab' ? 'Tab' : 'Grp'}(${u.type==='tab'?u.data.url:u.data.name})`));

  // 使用 syncStateFromVisualOrder 重建 ungroupedTabs 和群組順序
  // 但不再更新 _insertAfterUngroupedIndex（由 delta 更新函數負責）
  syncStateFromVisualOrder(list, visualOrder);
  
  // 使用 delta 方式更新 _insertAfterUngroupedIndex
  if (draggedType === 'tab') {
    if (sourceGroupId === null) {
      // 未分組分頁移動
      if (removedUngroupedIndex !== null && insertedUngroupedIndex !== null) {
        // 未分組分頁在未分組區域內移動
        // 先處理移除，再處理插入（插入索引需要根據移除調整）
        if (removedUngroupedIndex < insertedUngroupedIndex) {
          // 如果移除位置在插入位置之前，插入索引需要 -1（因為已經移除了）
          updateInsertAfterUngroupedIndexDelta(list, removedUngroupedIndex, null);
          // 如果插入到群組後面，需要特殊處理：更新所有在該群組之後的群組（在視覺順序中）
          if (insertAfterGroup && insertIndex > 0) {
            const prevGroup = visualOrder[insertIndex - 1];
            if (prevGroup && prevGroup.type === 'group') {
              // 找到所有在該群組之後的群組（在視覺順序中），並更新它們的 _insertAfterUngroupedIndex
              const prevGroupId = prevGroup.data.id;
              const adjustedInsertedIndex = insertedUngroupedIndex - 1;
              for (let i = insertIndex; i < visualOrder.length; i++) {
                const unit = visualOrder[i];
                if (unit.type === 'group' && unit.data.id !== prevGroupId) {
                  if (typeof unit.data._insertAfterUngroupedIndex === 'number' && 
                      unit.data._insertAfterUngroupedIndex >= adjustedInsertedIndex) {
                    unit.data._insertAfterUngroupedIndex++;
                  }
                }
              }
            } else {
              updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex - 1, insertAfterGroup);
            }
          } else {
            updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex - 1, insertAfterGroup);
          }
        } else {
          // 如果移除位置在插入位置之後或相同，先移除，再插入
          updateInsertAfterUngroupedIndexDelta(list, removedUngroupedIndex, null);
          // 如果插入到群組後面，需要特殊處理：更新所有在該群組之後的群組（在視覺順序中）
          if (insertAfterGroup && insertIndex > 0) {
            const prevGroup = visualOrder[insertIndex - 1];
            if (prevGroup && prevGroup.type === 'group') {
              // 找到所有在該群組之後的群組（在視覺順序中），並更新它們的 _insertAfterUngroupedIndex
              // 注意：在移除之後，prevGroup 的 _insertAfterUngroupedIndex 可能已經改變
              // 所以我們需要從 list.groups 中獲取最新的 _insertAfterUngroupedIndex
              const prevGroupId = prevGroup.data.id;
              const prevGroupInList = list.groups.find(g => g.id === prevGroupId);
              const adjustedInsertedIndex = prevGroupInList?._insertAfterUngroupedIndex ?? insertedUngroupedIndex;
              for (let i = insertIndex; i < visualOrder.length; i++) {
                const unit = visualOrder[i];
                if (unit.type === 'group' && unit.data.id !== prevGroupId) {
                  // 從 list.groups 中獲取最新的群組對象
                  const groupInList = list.groups.find(g => g.id === unit.data.id);
                  if (groupInList && typeof groupInList._insertAfterUngroupedIndex === 'number' && 
                      groupInList._insertAfterUngroupedIndex >= adjustedInsertedIndex) {
                    groupInList._insertAfterUngroupedIndex++;
                  }
                }
              }
            } else {
              updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex, insertAfterGroup);
            }
          } else {
            updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex, insertAfterGroup);
          }
        }
      } else if (removedUngroupedIndex !== null) {
        // 從未分組區域移出（移入群組的情況由 moveTabWithinOrBetweenGroups 處理，這裡不應該發生）
        // 但為了安全，還是處理一下
        updateInsertAfterUngroupedIndexDelta(list, removedUngroupedIndex, null);
      } else if (insertedUngroupedIndex !== null) {
        // 移入未分組區域（跨清單拖曳）
        // 如果插入到群組後面，需要特殊處理：更新所有在該群組之後的群組（在視覺順序中）
        if (insertAfterGroup && insertIndex > 0) {
          const prevGroup = visualOrder[insertIndex - 1];
          if (prevGroup && prevGroup.type === 'group') {
            // 找到所有在該群組之後的群組（在視覺順序中），並更新它們的 _insertAfterUngroupedIndex
            // 注意：需要從 list.groups 中獲取最新的 _insertAfterUngroupedIndex
            const prevGroupId = prevGroup.data.id;
            const prevGroupInList = list.groups.find(g => g.id === prevGroupId);
            const adjustedInsertedIndex = prevGroupInList?._insertAfterUngroupedIndex ?? insertedUngroupedIndex;
            for (let i = insertIndex; i < visualOrder.length; i++) {
              const unit = visualOrder[i];
              if (unit.type === 'group' && unit.data.id !== prevGroupId) {
                // 從 list.groups 中獲取最新的群組對象
                const groupInList = list.groups.find(g => g.id === unit.data.id);
                if (groupInList && typeof groupInList._insertAfterUngroupedIndex === 'number' && 
                    groupInList._insertAfterUngroupedIndex >= adjustedInsertedIndex) {
                  groupInList._insertAfterUngroupedIndex++;
                }
              }
            }
          } else {
            updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex, insertAfterGroup);
          }
        } else {
          updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex, insertAfterGroup);
        }
      }
    } else if (sourceGroupId !== null && insertedUngroupedIndex !== null) {
      // 從群組移出到未分組區域
      // 未分組分頁數量增加，需要更新所有受影響群組的 _insertAfterUngroupedIndex
      // 如果插入到群組後面，需要特殊處理：更新所有在該群組之後的群組（在視覺順序中）
      if (insertAfterGroup && insertIndex > 0) {
        const prevGroup = visualOrder[insertIndex - 1];
        if (prevGroup && prevGroup.type === 'group') {
          // 找到所有在該群組之後的群組（在視覺順序中），並更新它們的 _insertAfterUngroupedIndex
          // 注意：需要從 list.groups 中獲取最新的 _insertAfterUngroupedIndex
          const prevGroupId = prevGroup.data.id;
          const prevGroupInList = list.groups.find(g => g.id === prevGroupId);
          const adjustedInsertedIndex = prevGroupInList?._insertAfterUngroupedIndex ?? insertedUngroupedIndex;
          for (let i = insertIndex; i < visualOrder.length; i++) {
            const unit = visualOrder[i];
            if (unit.type === 'group' && unit.data.id !== prevGroupId) {
              // 從 list.groups 中獲取最新的群組對象
              const groupInList = list.groups.find(g => g.id === unit.data.id);
              if (groupInList && typeof groupInList._insertAfterUngroupedIndex === 'number' && 
                  groupInList._insertAfterUngroupedIndex >= adjustedInsertedIndex) {
                groupInList._insertAfterUngroupedIndex++;
              }
            }
          }
        } else {
          updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex, insertAfterGroup);
        }
      } else {
        updateInsertAfterUngroupedIndexDelta(list, null, insertedUngroupedIndex, insertAfterGroup);
      }
    }
  }

  try {
    // 如果是跨清單拖曳，需要更新兩個清單
    if (isCrossList) {
      const sourceList = allLists.find((l) => l.id === sourceListId);
      if (sourceList) {
        // 重要：如果從來源清單移出未分組分頁，使用 delta 更新來源清單的 _insertAfterUngroupedIndex
        if (sourceRemovedUngroupedIndex !== null) {
          updateInsertAfterUngroupedIndexDelta(sourceList, sourceRemovedUngroupedIndex, null);
        }
        await persistGroupsOrder(sourceListId, sourceList.groups || [], sourceList.ungroupedTabs || []);
      }
    }
    
    await persistGroupsOrder(listId, list.groups || [], list.ungroupedTabs || []);
    await fetchAllLists();
    console.log('%c[Reorder] Success & Persisted', 'color: green;');
    showStatus(isCrossList ? '已移動分頁' : '已更新排序', 'success');
  } catch (error) {
    console.error('[Reorder] Failed:', error);
    showStatus('無法更新排序', 'error');
  }
}

/**
 * 處理分頁在群組內或群組之間的移動
 * @param {string} listId - 目標清單 ID
 * @param {string} draggedTabUrl - 被拖曳的分頁 URL
 * @param {string|null} sourceGroupId - 來源群組 ID（null 表示未分組）
 * @param {string} targetGroupId - 目標群組 ID
 * @param {number} targetTabIndex - 目標分頁索引（在目標群組中的位置）
 * @param {string|null} sourceListId - 來源清單 ID
 * @param {Object|null} sourceLocation - 來源位置對象
 */
async function moveTabWithinOrBetweenGroups(listId, draggedTabUrl, sourceGroupId, targetGroupId, targetTabIndex, sourceListId = null, sourceLocation = null) {
  const isCrossList = sourceListId && sourceListId !== listId;
  const list = allLists.find(l => l.id === listId);
  if (!list) {
    console.error('[MoveTab] Target list not found:', listId);
    return;
  }
  
  console.log(`%c[MoveTab] Start: URL=${draggedTabUrl}, SourceGroup=${sourceGroupId}, TargetGroup=${targetGroupId}, TargetIndex=${targetTabIndex}`, 'color: #2563eb; font-weight: bold;');
  
  // 獲取被拖曳的分頁對象
  let draggedTab = null;
  
  // 記錄移除未分組分頁的索引（用於 delta 更新）
  let removedUngroupedIndex = null;
  let sourceRemovedUngroupedIndex = null; // 跨清單拖曳時，來源清單的移除索引
  
  if (isCrossList) {
    // 跨清單拖曳：從來源清單獲取分頁
    if (sourceLocation) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList) {
        const tabInfo = getTabByLocation(sourceList, sourceLocation);
        if (tabInfo) {
          draggedTab = tabInfo.tab;
          // 從來源清單移除
          if (sourceLocation.locationType === 'ungrouped') {
            // 記錄移除前的索引
            sourceRemovedUngroupedIndex = sourceLocation.tabIndex;
            sourceList.ungroupedTabs.splice(sourceLocation.tabIndex, 1);
          } else {
            const group = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
              ? sourceList.groups[sourceLocation.groupIndex]
              : sourceList.groups?.find(g => g.id === sourceLocation.groupId);
            if (group) {
              group.tabs.splice(sourceLocation.tabIndex, 1);
            }
          }
        }
      }
    }
  } else {
    // 同清單內移動：從當前清單獲取分頁
    if (sourceLocation) {
      const tabInfo = getTabByLocation(list, sourceLocation);
      if (tabInfo) {
        draggedTab = tabInfo.tab;
        // 從源位置移除
        if (sourceLocation.locationType === 'ungrouped') {
          // 記錄移除前的索引
          removedUngroupedIndex = sourceLocation.tabIndex;
          const idx = list.ungroupedTabs.indexOf(draggedTab);
          if (idx !== -1) {
            // 確保索引一致
            removedUngroupedIndex = idx;
            list.ungroupedTabs.splice(idx, 1);
          }
        } else {
          const group = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
            ? list.groups[sourceLocation.groupIndex]
            : list.groups?.find(g => g.id === sourceLocation.groupId);
          if (group) {
            const idx = group.tabs.indexOf(draggedTab);
            if (idx !== -1) group.tabs.splice(idx, 1);
          }
        }
      }
    } else {
      // 向後兼容：使用 URL 查找
      if (sourceGroupId === null) {
        const idx = list.ungroupedTabs.findIndex(t => t.url === draggedTabUrl);
        if (idx !== -1) {
          draggedTab = list.ungroupedTabs[idx];
          removedUngroupedIndex = idx;
          list.ungroupedTabs.splice(idx, 1);
        }
      } else {
        const group = list.groups.find(g => g.id === sourceGroupId);
        if (group) {
          const idx = group.tabs.findIndex(t => t.url === draggedTabUrl);
          if (idx !== -1) {
            draggedTab = group.tabs[idx];
            group.tabs.splice(idx, 1);
          }
        }
      }
    }
  }
  
  if (!draggedTab) {
    console.error('[MoveTab] Dragged tab not found!');
    return;
  }
  
  // 獲取目標群組
  const targetGroup = list.groups?.find(g => g.id === targetGroupId);
  if (!targetGroup) {
    console.error('[MoveTab] Target group not found:', targetGroupId);
    return;
  }
  
  // 確保目標群組有 tabs 陣列
  if (!targetGroup.tabs) {
    targetGroup.tabs = [];
  }
  
  // 檢查 No-Op（同群組內移動時，如果位置沒有改變，不需要執行）
  if (!isCrossList && sourceGroupId === targetGroupId) {
    const sourceTabInfo = sourceLocation ? getTabByLocation(list, sourceLocation) : null;
    if (sourceTabInfo && sourceTabInfo.tab === draggedTab) {
      const sourceIndex = sourceTabInfo.tabIndex;
      // 檢查是否為 No-Op（位置沒有改變）
      // 如果目標索引等於源索引（插入到源位置之前）或等於源索引+1（插入到源位置之後），則為 No-Op
      if (targetTabIndex === sourceIndex || targetTabIndex === sourceIndex + 1) {
        console.log('[MoveTab] No-Op: Position unchanged');
        return;
      }
    }
  }
  
  // 調整目標索引（如果源位置在目標位置之前，需要減 1，因為已經移除了源元素）
  let adjustedTargetIndex = targetTabIndex;
  if (!isCrossList && sourceGroupId === targetGroupId) {
    // 同群組內移動
    const sourceTabInfo = sourceLocation ? getTabByLocation(list, sourceLocation) : null;
    if (sourceTabInfo && sourceTabInfo.tab === draggedTab) {
      const sourceIndex = sourceTabInfo.tabIndex;
      // 如果源位置在目標位置之前，移除源元素後目標索引會減 1
      if (sourceIndex < targetTabIndex) {
        adjustedTargetIndex = targetTabIndex - 1;
      }
    }
  }
  
  // 確保索引在有效範圍內
  adjustedTargetIndex = Math.max(0, Math.min(adjustedTargetIndex, targetGroup.tabs.length));
  
  // 插入分頁到目標位置
  targetGroup.tabs.splice(adjustedTargetIndex, 0, draggedTab);
  
  // 跨清單拖曳時，將分頁的釘選狀態重置為 false
  if (isCrossList && draggedTab.pinned !== undefined) {
    draggedTab.pinned = false;
  }
  
  // 重要：使用 delta-based 方式更新 _insertAfterUngroupedIndex
  // 情況 1：分頁從未分組區域移入群組
  if (sourceGroupId === null && targetGroupId !== null) {
    // 已經從 ungroupedTabs 移除，使用 delta 更新
    if (removedUngroupedIndex !== null) {
      updateInsertAfterUngroupedIndexDelta(list, removedUngroupedIndex, null);
    }
  }
  // 情況 2：分頁從群組移出到未分組區域
  // 注意：這個情況在 moveTabWithinOrBetweenGroups 中不會發生，因為 targetGroupId 不會為 null
  // 如果未來需要支持，可以在這裡添加邏輯
  
  // 對於其他情況（同群組內移動、群組間移動），不需要更新 _insertAfterUngroupedIndex
  // 因為未分組分頁的數量沒有改變
  
  // 保存變更
  try {
    if (isCrossList) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList) {
        // 重要：如果從來源清單的未分組區域移出分頁，使用 delta 更新來源清單的 _insertAfterUngroupedIndex
        if (sourceRemovedUngroupedIndex !== null) {
          updateInsertAfterUngroupedIndexDelta(sourceList, sourceRemovedUngroupedIndex, null);
        }
        await persistGroupsOrder(sourceListId, sourceList.groups || [], sourceList.ungroupedTabs || []);
      }
    }
    await persistGroupsOrder(listId, list.groups || [], list.ungroupedTabs || []);
    await fetchAllLists();
    console.log('%c[MoveTab] Success & Persisted', 'color: green;');
    showStatus(isCrossList ? '已移動分頁' : '已更新排序', 'success');
  } catch (error) {
    console.error('[MoveTab] Failed:', error);
    showStatus('無法更新排序', 'error');
  }
}

// -----------------------------------------------------------------------------
// Drag Handlers
// -----------------------------------------------------------------------------

function handleDragStart(event, listId, index) {
  const target = event.currentTarget;
  dragState = { listId, index, type: 'tab' };
  dragSourceElement = target;
  target.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', '');
}

function handleGroupDragStart(event, listId, groupId) {
  const target = event.currentTarget;
  const actualTarget = event.target;
  if (actualTarget.closest('li[data-drag-type="tab"]')) {
    event.preventDefault();
    return;
  }
  dragState = { listId, groupId, type: 'group' };
  dragSourceElement = target;
  target.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', '');
}

function handleTabDragStart(event, listId, groupId, tabUrl, tabIndex, groupIndex) {
  const target = event.currentTarget;
  event.stopPropagation();
  
  // 確保 tabIndex 是有效的數字
  if (tabIndex === undefined || tabIndex === null || isNaN(tabIndex)) {
    console.error('handleTabDragStart: Invalid tabIndex', tabIndex);
    return;
  }
  
  // 構建完整的 location 對象以精確識別分頁
  const location = groupId && groupId !== 'ungrouped' && groupId !== null
    ? {
        locationType: 'group',
        groupId: groupId,
        groupIndex: groupIndex !== undefined && groupIndex !== null ? groupIndex : null,
        tabIndex: tabIndex
      }
    : {
        locationType: 'ungrouped',
        groupId: null,
        groupIndex: null,
        tabIndex: tabIndex
      };
  dragState = { 
    listId, 
    type: 'tab',
    location: location,
    tabUrl: tabUrl, // 保留以向後兼容
    groupId: groupId // 保留以向後兼容
  };
  dragSourceElement = target;
  target.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', '');
}

function handleDragOver(event) {
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  if (isPageView) {
    autoScrollDuringDrag(event);
  }
}

function handleDragEnter(event) {
  event.preventDefault();
  const target = event.currentTarget;
  if (currentDropTarget && currentDropTarget !== target) {
    currentDropTarget.classList.remove('drag-over');
  }
  currentDropTarget = target;
  target.classList.add('drag-over');
}

async function handleDrop(event, list) {
  event.preventDefault();
  const target = event.currentTarget;
  target.classList.remove('drag-over');
  
  if (!dragState) {
    clearDragVisuals();
    return;
  }

  const sourceListId = dragState.listId;
  const sourceIndex = dragState.index;
  const destinationListId = list.id;
  const destinationIndex = Number(target.dataset.index);

  // 如果是跨清單拖曳
  if (sourceListId !== destinationListId) {
    const sourceList = allLists.find((l) => l.id === sourceListId);
    if (!sourceList || !sourceList.tabs || sourceIndex < 0 || sourceIndex >= sourceList.tabs.length) {
      clearDragVisuals();
      return;
    }

    const movedTab = sourceList.tabs[sourceIndex];
    
    // 從來源清單移除
    sourceList.tabs.splice(sourceIndex, 1);
    
    // 加入到目標清單
    const insertIndex = Number.isNaN(destinationIndex) 
      ? list.tabs.length 
      : Math.min(destinationIndex, list.tabs.length);
    list.tabs.splice(insertIndex, 0, movedTab);

    clearDragVisuals();

    try {
      // 更新兩個清單
      await persistTabsOrder(sourceListId, sourceList.tabs);
      await persistTabsOrder(destinationListId, list.tabs);
      await fetchAllLists();
      showStatus('已移動分頁', 'success');
    } catch (error) {
      console.error('移動分頁失敗:', error);
      showStatus('無法移動分頁', 'error');
    }
    return;
  }

  // 同清單內重新排序
  if (Number.isNaN(destinationIndex) || sourceIndex === destinationIndex) {
    clearDragVisuals();
    return;
  }

  const reorderedTabs = [...list.tabs];
  const [movedTab] = reorderedTabs.splice(sourceIndex, 1);
  const insertIndex = Math.min(destinationIndex, reorderedTabs.length);
  reorderedTabs.splice(insertIndex, 0, movedTab);

  list.tabs = reorderedTabs;
  clearDragVisuals();

  try {
    await persistTabsOrder(list.id, reorderedTabs);
    await fetchAllLists();
  } catch (error) {
    console.error('重新排序失敗:', error);
    showStatus('無法更新分頁排序', 'error');
  }
}

// -----------------------------------------------------------------------------
// Specialized Drop Handlers
// -----------------------------------------------------------------------------

async function handleUngroupedTailDrop(event, listId, positionHint = 'end', visualIndex = null) {
  event.preventDefault();
  event.stopPropagation();

  const target = event.currentTarget;
  target.classList.remove('drag-over');

  if (!dragState) {
    clearDragVisuals();
    return;
  }
  if (dragState.type !== 'tab' && dragState.type !== 'group') {
    clearDragVisuals();
    return;
  }

  const list = allLists.find((l) => l.id === listId);
  if (!list) {
    clearDragVisuals();
    return;
  }

  // 先提取資料 (Fix for null bug)
  const draggedType = dragState.type;
  const sourceLocation = dragState.location;
  const sourceListId = dragState.listId;
  const isCrossList = sourceListId !== listId;
  
  // 如果沒有 location 對象且是 tab 類型，需要向後兼容
  if (draggedType === 'tab' && !sourceLocation) {
    console.warn('handleUngroupedTailDrop: Using legacy dragState without location');
    clearDragVisuals();
    return;
  }
  
  // 獲取 draggedId（用於向後兼容）
  let draggedId;
  if (draggedType === 'tab') {
    if (sourceLocation) {
      const sourceList = allLists.find(l => l.id === sourceListId);
      if (sourceList) {
        const tabInfo = getTabByLocation(sourceList, sourceLocation);
        draggedId = tabInfo?.tab?.url || dragState.tabUrl;
      } else {
        draggedId = dragState.tabUrl;
      }
    } else {
      draggedId = dragState.tabUrl;
    }
  } else {
    draggedId = dragState.groupId;
  }
  
  const sourceGroupId = sourceLocation?.locationType === 'group' ? sourceLocation.groupId : (dragState.groupId || null);

  let targetKIndex = -1;

  if (visualIndex !== null) {
    targetKIndex = parseInt(visualIndex, 10);
    
    // 只有同清單內移動時才需要檢查 No-Op 和調整索引
    if (!isCrossList) {
      const currentVisualOrder = buildVisualOrder(list);
      let sourceVisualIdx = -1;
      
      if (draggedType === 'tab') {
        // 優先使用 location 對象來精確定位
        if (sourceLocation) {
          const sourceList = allLists.find(l => l.id === sourceListId);
          if (sourceList) {
            const tabInfo = getTabByLocation(sourceList, sourceLocation);
            if (tabInfo?.tab) {
              // 使用 tab 對象來匹配
              sourceVisualIdx = currentVisualOrder.findIndex(u => u.type === 'tab' && u.data === tabInfo.tab);
              // 如果找不到，使用 URL 作為後備
              if (sourceVisualIdx === -1) {
                sourceVisualIdx = currentVisualOrder.findIndex(u => u.type === 'tab' && u.data.url === tabInfo.tab.url);
              }
            }
          }
        }
        // 向後兼容：使用 URL 查找
        if (sourceVisualIdx === -1) {
          sourceVisualIdx = currentVisualOrder.findIndex(u => u.type === 'tab' && u.data.url === draggedId);
        }
      } else {
          sourceVisualIdx = currentVisualOrder.findIndex(u => u.type === 'group' && u.data.id === draggedId);
      }
      
      if (sourceVisualIdx !== -1 && (targetKIndex === sourceVisualIdx || targetKIndex === sourceVisualIdx + 1)) {
          clearDragVisuals();
          return; 
      }
      
      if (sourceVisualIdx !== -1 && sourceVisualIdx < targetKIndex) {
          targetKIndex -= 1;
      }
    }
  } else {
    targetKIndex = buildVisualOrder(list).length;
  }

  clearDragVisuals();

  await reorderUnitByVisualIndex(
    listId, 
    draggedId,
    draggedType,
    targetKIndex, 
    sourceGroupId,
    sourceListId,
    sourceLocation
  );
}

async function handleTabDrop(event, listId, targetGroupId, targetTabUrl, targetLocation = null) {
  event.preventDefault();
  event.stopPropagation();
  const target = event.currentTarget;
  target.classList.remove('drag-over');

  if (!dragState || dragState.type !== 'tab') {
    clearDragVisuals();
    return;
  }
  
  const list = allLists.find(l => l.id === listId);
  if (!list) { clearDragVisuals(); return; }

  // 使用 location 對象來精確識別分頁
  const sourceLocation = dragState.location;
  const sourceListId = dragState.listId;
  const isCrossList = sourceListId !== listId;
  
  // 如果沒有 location 對象，說明是舊格式，需要向後兼容
  if (!sourceLocation) {
    // 向後兼容：使用舊的邏輯，但由於邏輯複雜，先確保不會崩潰
    console.warn('handleTabDrop: Using legacy dragState without location, falling back to URL-based lookup');
    clearDragVisuals();
    return;
  }
  
  // 獲取被拖動的分頁對象
  const sourceList = allLists.find(l => l.id === sourceListId);
  if (!sourceList) { clearDragVisuals(); return; }
  
  const sourceTabInfo = getTabByLocation(sourceList, sourceLocation);
  if (!sourceTabInfo) { clearDragVisuals(); return; }
  
  const sourceTab = sourceTabInfo.tab;
  const draggedTabUrl = sourceTab.url;
  const sourceGroupId = sourceLocation.locationType === 'group' ? sourceLocation.groupId : null;

  // 獲取目標分頁對象（使用 location 對象精確識別）
  let targetTabInfo = null;
  if (targetLocation) {
    targetTabInfo = getTabByLocation(list, targetLocation);
  } else {
    // 向後兼容：如果沒有提供 targetLocation，使用 URL 查找
    if (targetGroupId === null) {
      const idx = list.ungroupedTabs.findIndex(t => t.url === targetTabUrl);
      if (idx !== -1) {
        targetTabInfo = {
          group: null,
          tabIndex: idx,
          tab: list.ungroupedTabs[idx],
          isUngrouped: true
        };
      }
    } else {
      const tGroup = list.groups.find(g => g.id === targetGroupId);
      if (tGroup) {
        const idx = tGroup.tabs.findIndex(t => t.url === targetTabUrl);
        if (idx !== -1) {
          targetTabInfo = {
            group: tGroup,
            tabIndex: idx,
            tab: tGroup.tabs[idx],
            isUngrouped: false
          };
        }
      }
    }
  }
  
  if (!targetTabInfo) { clearDragVisuals(); return; }
  const targetTab = targetTabInfo.tab;

  // 1. 檢查 No-Op (原地不動) - 只有同清單內移動時才檢查
  if (!isCrossList) {
    let isNoOp = false;
    if (sourceGroupId === targetGroupId) {
      if (sourceGroupId === null) {
        const visualOrder = buildVisualOrder(list);
        // 使用對象引用精確匹配
        const sIdx = visualOrder.findIndex(u => u.type === 'tab' && u.data === sourceTab);
        const tIdx = visualOrder.findIndex(u => u.type === 'tab' && u.data === targetTab);
        if (sIdx !== -1 && tIdx !== -1 && sIdx === tIdx) isNoOp = true;
      } else {
        const group = list.groups.find(g => g.id === sourceGroupId);
        if (group) {
          // 使用對象引用精確匹配
          const sIdx = group.tabs.indexOf(sourceTab);
          const tIdx = group.tabs.indexOf(targetTab);
          if (sIdx !== -1 && tIdx !== -1 && sIdx === tIdx) isNoOp = true;
        }
      }
    }

    if (isNoOp) {
      clearDragVisuals();
      return;
    }
  }

  // 2. 找出「目標分頁」的釘選狀態（跨清單時也適用）
  const shouldBePinned = targetTab.pinned || false;

  // 3. 更新「來源分頁」的釘選狀態
  // 使用 location 對象來精確找到來源分頁
  if (sourceTabInfo.tab) {
    sourceTabInfo.tab.pinned = shouldBePinned;
  }

  // 4. 執行移動邏輯
  // Case A: 拖曳到「未分組分頁」
  if (targetGroupId === null) {
    const visualOrder = buildVisualOrder(list);
    // 使用 targetTab 對象引用精確匹配，而不是使用 URL
    let targetVisualIndex = visualOrder.findIndex(u => u.type === 'tab' && u.data === targetTab);
    
    if (targetVisualIndex === -1) { clearDragVisuals(); return; }

    clearDragVisuals();

    await reorderUnitByVisualIndex(
      listId,
      draggedTabUrl,
      'tab',
      targetVisualIndex,
      sourceGroupId,
      sourceListId,
      sourceLocation
    );
    return;
  }

  // Case B: 拖曳到「群組內」
  // 使用 location 對象來獲取和移除分頁
  // sourceTab 已經在上面定義了，不需要重複聲明
  
  if (isCrossList) {
    // 跨清單：從來源清單移除分頁（使用 location）
    if (sourceLocation.locationType === 'ungrouped') {
      sourceList.ungroupedTabs.splice(sourceLocation.tabIndex, 1);
    } else {
      const sGroup = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
        ? sourceList.groups[sourceLocation.groupIndex]
        : sourceList.groups?.find(g => g.id === sourceLocation.groupId);
      if (sGroup) {
        sGroup.tabs.splice(sourceLocation.tabIndex, 1);
      }
    }
  } else {
    // 同清單內移動：使用對象引用精確匹配，避免相同 URL 的問題
    if (sourceLocation.locationType === 'ungrouped') {
      // 記錄移除索引（在移除之前）
      const removedIndex = list.ungroupedTabs.indexOf(sourceTab);
      if (removedIndex !== -1) {
        // 從源位置移除分頁
        list.ungroupedTabs.splice(removedIndex, 1);
        // 使用 delta 更新 _insertAfterUngroupedIndex
        updateInsertAfterUngroupedIndexDelta(list, removedIndex, null);
      }
    } else {
      const sGroup = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
        ? list.groups[sourceLocation.groupIndex]
        : list.groups.find(g => g.id === sourceLocation.groupId);
      if (sGroup) {
        // 如果是同群組內拖曳，需要在移除源元素之前先計算插入位置
        if (sourceGroupId === targetGroupId) {
          const targetGroup = list.groups.find(g => g.id === targetGroupId);
          if (targetGroup && targetGroup === sGroup) {
            const targetIdx = targetGroup.tabs.findIndex(t => t.url === targetTabUrl);
            if (targetIdx !== -1) {
              // 使用對象引用找到源分頁的索引（更精確）
              const sourceIdx = sGroup.tabs.indexOf(sourceTab);
              if (sourceIdx === -1) {
                clearDragVisuals();
                return;
              }
              
              // [Fix] 移除源元素
              sGroup.tabs.splice(sourceIdx, 1);

              // [Fix] 統一插入到 targetIdx 位置
              // 無論是由前往後(1->2) 還是 由後往前(2->1)，在這個邏輯下都能達到「交換/佔位」的效果
              targetGroup.tabs.splice(targetIdx, 0, sourceTab);
              
              // 更新釘選狀態
              sourceTab.pinned = shouldBePinned;
              
              clearDragVisuals();
              try {
                await persistGroupsOrder(listId, list.groups || [], list.ungroupedTabs || []);
                await fetchAllLists();
                showStatus('已更新排序', 'success');
              } catch (error) {
                console.error('移動分頁失敗:', error);
                showStatus('無法移動分頁', 'error');
              }
              return;
            }
          }
        }
        
        // 不是同群組內拖曳，使用對象引用找到並移除源元素
        const idx = sGroup.tabs.indexOf(sourceTab);
        if (idx !== -1) {
          sGroup.tabs.splice(idx, 1);
        }
      }
    }
  }

  if (!sourceTab) { clearDragVisuals(); return; }

  // 再次確保狀態 (雖然前面已經設過 reference，但因為 splice 出來可能有 copy 行為，保險起見)
  // 跨清單拖曳時，將釘選狀態設為 false（因為跨清單時不應該保留釘選狀態）
  sourceTab.pinned = isCrossList ? false : shouldBePinned;

  const targetGroup = list.groups.find(g => g.id === targetGroupId);
  if (targetGroup) {
    // 跨群組或跨清單拖曳：源元素不在目標群組中，使用 targetTab 對象引用精確匹配
    const targetIndex = targetGroup.tabs.indexOf(targetTab);
    const insertIndex = targetIndex === -1 ? targetGroup.tabs.length : targetIndex;
    targetGroup.tabs.splice(insertIndex, 0, sourceTab);
  }

  clearDragVisuals();

  try {
    // 如果是跨清單拖曳，需要更新兩個清單
    if (isCrossList) {
      const sourceList = allLists.find((l) => l.id === sourceListId);
      if (sourceList) {
        await persistGroupsOrder(sourceListId, sourceList.groups || [], sourceList.ungroupedTabs || []);
      }
    }
    await persistGroupsOrder(listId, list.groups || [], list.ungroupedTabs || []);
    await fetchAllLists();
    showStatus(isCrossList ? '已移動分頁' : '已更新排序', 'success');
  } catch (error) {
    console.error('移動分頁失敗:', error);
    showStatus('無法移動分頁', 'error');
  }
}

async function handleGroupDrop(event, listId, targetGroupId) {
  event.preventDefault();
  event.stopPropagation();
  const target = event.currentTarget;
  target.classList.remove('drag-over');

  if (!dragState || dragState.type !== 'group') {
    clearDragVisuals();
    return;
  }
  
  const list = allLists.find(l => l.id === listId);
  if (!list) return;

  const draggedGroupId = dragState.groupId;
  const sourceListId = dragState.listId;
  const isCrossList = sourceListId !== listId;

  const visualOrder = buildVisualOrder(list);
  let targetVisualIndex = visualOrder.findIndex(u => u.type === 'group' && u.data.id === targetGroupId);
  
  if (targetVisualIndex === -1) { clearDragVisuals(); return; }

  // 移除索引調整邏輯，讓 reorderUnitByVisualIndex 統一處理
  // reorderUnitByVisualIndex 會先移除源元素，再插入到目標位置，因此不需要預先調整索引

  clearDragVisuals();

  await reorderUnitByVisualIndex(
    listId,
    draggedGroupId,
    'group',
    targetVisualIndex,
    null,
    sourceListId
  );
}

async function handleGroupDropOnTab(event, listId, targetGroupId, targetTabUrl, targetLocation = null) {
  event.preventDefault();
  event.stopPropagation();
  const target = event.currentTarget;
  target.classList.remove('drag-over');

  if (!dragState || dragState.type !== 'group') {
    clearDragVisuals();
    return;
  }
  
  const list = allLists.find(l => l.id === listId);
  if (!list) return;

  const draggedGroupId = dragState.groupId;
  const sourceListId = dragState.listId;
  const isCrossList = sourceListId !== listId;

  // 獲取目標分頁對象（使用 location 對象精確識別）
  let targetTab = null;
  if (targetLocation) {
    const targetTabInfo = getTabByLocation(list, targetLocation);
    if (targetTabInfo) {
      targetTab = targetTabInfo.tab;
    }
  } else {
    // 向後兼容：如果沒有提供 targetLocation，使用 URL 查找
    if (targetGroupId === null) {
      targetTab = list.ungroupedTabs.find(t => t.url === targetTabUrl);
    } else {
      const tGroup = list.groups.find(g => g.id === targetGroupId);
      targetTab = tGroup?.tabs.find(t => t.url === targetTabUrl);
    }
  }
  
  if (!targetTab) { clearDragVisuals(); return; }

  const visualOrder = buildVisualOrder(list);
  // 使用 targetTab 對象引用精確匹配，而不是使用 URL
  let targetVisualIndex = visualOrder.findIndex(u => u.type === 'tab' && u.data === targetTab);
  
  if (targetVisualIndex === -1) { clearDragVisuals(); return; }
  
  // 移除索引調整邏輯，讓 reorderUnitByVisualIndex 統一處理
  // reorderUnitByVisualIndex 會先移除源元素，再插入到目標位置，因此不需要預先調整索引

  clearDragVisuals();

  await reorderUnitByVisualIndex(
    listId,
    draggedGroupId,
    'group',
    targetVisualIndex,
    null,
    sourceListId
  );
}

async function handleGroupTailDrop(event, listId) {
  event.preventDefault();
  event.stopPropagation();
  const target = event.currentTarget;
  target.classList.remove('drag-over');

  if (!dragState || dragState.type !== 'group') {
    clearDragVisuals();
    return;
  }

  const list = allLists.find(l => l.id === listId);
  if (!list) return;

  const draggedGroupId = dragState.groupId;
  const sourceListId = dragState.listId;

  const visualOrder = buildVisualOrder(list);
  const targetVisualIndex = visualOrder.length; 

  clearDragVisuals();

  await reorderUnitByVisualIndex(
    listId,
    draggedGroupId,
    'group',
    targetVisualIndex,
    null,
    sourceListId
  );
}

// Special handler for group-internal tail slot
async function handleGroupTailTabDrop(event, listId, targetGroupId) {
  event.preventDefault();
  event.stopPropagation();
  const target = event.currentTarget;
  target.classList.remove('drag-over');

  if (!dragState || dragState.type !== 'tab') {
    clearDragVisuals();
    return;
  }

  const list = allLists.find((l) => l.id === listId);
  if (!list) { clearDragVisuals(); return; }

  // 使用 location 對象來精確識別分頁
  const sourceLocation = dragState.location;
  const sourceListId = dragState.listId;
  const isCrossList = sourceListId !== listId;
  
  // 如果沒有 location 對象，說明是舊格式，需要向後兼容
  if (!sourceLocation) {
    console.warn('handleGroupTailTabDrop: Using legacy dragState without location');
    clearDragVisuals();
    return;
  }
  
  // 獲取被拖動的分頁對象
  const sourceList = allLists.find(l => l.id === sourceListId);
  if (!sourceList) { clearDragVisuals(); return; }
  
  const sourceTabInfo = getTabByLocation(sourceList, sourceLocation);
  if (!sourceTabInfo) { clearDragVisuals(); return; }
  
  const sourceTab = sourceTabInfo.tab;
  const draggedTabUrl = sourceTab.url;
  const sourceGroupId = sourceLocation.locationType === 'group' ? sourceLocation.groupId : null;

  if (isCrossList) {
    // 跨清單：從來源清單移除分頁（使用 location）
    if (sourceLocation.locationType === 'ungrouped') {
      sourceList.ungroupedTabs.splice(sourceLocation.tabIndex, 1);
    } else {
      const sGroup = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
        ? sourceList.groups[sourceLocation.groupIndex]
        : sourceList.groups?.find(g => g.id === sourceLocation.groupId);
      if (sGroup) {
        sGroup.tabs.splice(sourceLocation.tabIndex, 1);
      }
    }
  } else {
    // 同清單內移動：從源位置移除分頁（使用 location）
    if (sourceLocation.locationType === 'ungrouped') {
      list.ungroupedTabs.splice(sourceLocation.tabIndex, 1);
    } else {
      const sGroup = sourceLocation.groupIndex !== null && sourceLocation.groupIndex !== undefined
        ? list.groups[sourceLocation.groupIndex]
        : list.groups.find(g => g.id === sourceLocation.groupId);
      if (sGroup) {
        sGroup.tabs.splice(sourceLocation.tabIndex, 1);
      }
    }
  }

  // 跨清單拖曳時，將釘選狀態設為 false
  if (isCrossList) {
    sourceTab.pinned = false;
  }

  // 確保目標清單有 groups 陣列
  if (!list.groups) list.groups = [];
  
  const targetGroup = list.groups.find(g => g.id === targetGroupId);
  if (targetGroup) {
    targetGroup.tabs.push(sourceTab);
  } else {
    // 如果目標群組不存在（不應該發生），創建一個
    console.warn(`目標群組 ${targetGroupId} 不存在，無法移動分頁`);
    clearDragVisuals();
    return;
  }

  clearDragVisuals();

  try {
    // 如果是跨清單拖曳，需要更新兩個清單
    if (isCrossList) {
      const sourceList = allLists.find((l) => l.id === sourceListId);
      if (sourceList) {
        await persistGroupsOrder(sourceListId, sourceList.groups || [], sourceList.ungroupedTabs || []);
      }
    }
    await persistGroupsOrder(listId, list.groups || [], list.ungroupedTabs || []);
    await fetchAllLists();
    showStatus(isCrossList ? '已移動分頁' : '已更新排序', 'success');
  } catch (error) {
    console.error('移動分頁失敗:', error);
    showStatus('無法移動分頁', 'error');
  }
}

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
  const response = await chrome.runtime.sendMessage({
    type: 'toggle-group-pin',
    listId,
    groupId,
    pinned: shouldPin
  });

  if (response?.status === 'ok') {
    allLists = response.allLists;
    await fetchAllLists();
  } else {
    throw new Error(response?.message || '無法更新群組釘選狀態');
  }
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
    // 只重新渲染受影響的清單，而不是重新渲染所有清單
    renderSingleList(listId);
    // 更新側邊欄（如果需要）
    if (isPageView && listNavigationEl) {
      renderSidebar();
    }
  } else {
    throw new Error(response?.message || '無法更新群組顏色');
  }
}

/**
 * 處理「未分組頁面」的釘選/取消釘選
 * [修正後邏輯]：透過操作 Visual Order 來移動分頁，並透過 syncState 自動修正群組位置
 */
async function togglePinForUngroupedTab(listId, tabUrl, shouldPin) {
  const list = allLists.find((l) => l.id === listId);
  if (!list) throw new Error('找不到清單');

  // 如果使用 items 結構，直接操作 items
  if (list.items && Array.isArray(list.items)) {
    // 找到對應的分頁 item 並更新釘選狀態
    const tabItem = list.items.find(item => item.type === 'tab' && item.url === tabUrl);
    if (!tabItem) throw new Error('找不到分頁');
    
    tabItem.pinned = shouldPin;
    
    // 簡單清晰的邏輯：分離已釘選分頁和未釘選分頁+群組，然後重新組合
    // 已釘選分頁 -> 未釘選分頁和群組（保持相對位置）
    const pinnedTabs = [];
    const unpinnedItems = []; // 包含未釘選分頁和所有群組
    
    list.items.forEach(item => {
      if (item.type === 'tab') {
        if (item.pinned) {
          pinnedTabs.push(item);
        } else {
          unpinnedItems.push(item);
        }
      } else if (item.type === 'group') {
        unpinnedItems.push(item);
      }
    });
    
    // 重新組合：已釘選分頁在最前面，然後是未釘選分頁和群組
    list.items = [...pinnedTabs, ...unpinnedItems];
    
    // 保存
    await persistDOMState(listId);
    renderSingleList(listId);
    return;
  }

  // 舊結構：使用 ungroupedTabs
  const targetTab = list.ungroupedTabs?.find((t) => t.url === tabUrl);
  if (!targetTab) throw new Error('找不到分頁');
  targetTab.pinned = shouldPin;

  // 2. 建立目前的視覺快照
  let visualOrder = buildVisualOrder(list);

  // 3. 在視覺陣列中找出該分頁並移除
  const visualIdx = visualOrder.findIndex(u => u.type === 'tab' && u.data.url === tabUrl);
  let targetUnit = null;
  if (visualIdx !== -1) {
    // 移除它
    [targetUnit] = visualOrder.splice(visualIdx, 1);
  }

  if (targetUnit) {
    if (shouldPin) {
      // [釘選]：將分頁移動到視覺順序的最開頭
      visualOrder.unshift(targetUnit);
    } else {
      // [取消釘選]：將分頁移動到「所有已釘選分頁」的後面
      let insertIndex = 0;
      while (insertIndex < visualOrder.length) {
        const u = visualOrder[insertIndex];
        if (u.type === 'tab' && u.data.pinned) {
          insertIndex++;
        } else {
          break;
        }
      }
      visualOrder.splice(insertIndex, 0, targetUnit);
    }
  }

  // 4. 利用 syncStateFromVisualOrder 寫回資料
  syncStateFromVisualOrder(list, visualOrder);

  // 5. 儲存
  await persistGroupsOrder(listId, list.groups || [], list.ungroupedTabs || []);
  await fetchAllLists();
}

/**
 * 處理「群組內頁面」的釘選/取消釘選
 */
async function toggleTabPinInGroup(listId, groupId, tabUrl, shouldPin) {
  const list = allLists.find((l) => l.id === listId);
  if (!list) throw new Error('找不到清單');

  // 如果使用 items 結構，直接操作 items
  if (list.items && Array.isArray(list.items)) {
    // 找到對應的群組 item
    const groupItem = list.items.find(item => item.type === 'group' && item.id === groupId);
    if (!groupItem) throw new Error('找不到群組');
    
    // 找到對應的分頁
    const tabIndex = groupItem.tabs?.findIndex(t => t.url === tabUrl);
    if (tabIndex === -1) throw new Error('找不到分頁');
    
    // 更新釘選狀態
    groupItem.tabs[tabIndex].pinned = shouldPin;
    
    // 重新排序：已釘選在前，未釘選在後
    const pinned = groupItem.tabs.filter(t => t.pinned);
    const unpinned = groupItem.tabs.filter(t => !t.pinned);
    groupItem.tabs = [...pinned, ...unpinned];
    
    // 保存
    await persistDOMState(listId);
    renderSingleList(listId);
    return;
  }

  // 舊結構：使用 groups
  if (!list.groups) throw new Error('找不到清單');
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

  // 4. 儲存
  await persistGroupsOrder(listId, list.groups, list.ungroupedTabs || []);
  await fetchAllLists();
}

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
      setTimeout(() => {
        copyButton.title = '複製網址';
      }, 1500);
    } catch {
      copyButton.title = '複製失敗';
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

  // 準備新結構的資料（groups + ungroupedTabs）
  const groups = (list.groups || []).map((group) => ({
    id: group.id,
    name: group.name || '未命名群組',
    color: group.color || 'grey',
    tabs: (group.tabs || [])
      .filter((tab) => tab.url) // 只包含有 URL 的分頁
      .map((tab) => ({
        title: tab.title || '未命名分頁',
        url: tab.url,
        note: tab.note || '',
      })),
    pinned: Boolean(group.pinned),
    _insertAfterUngroupedIndex: group._insertAfterUngroupedIndex,
  }));

  const ungroupedTabs = (list.ungroupedTabs || [])
    .filter((tab) => tab.url) // 只包含有 URL 的分頁
    .map((tab) => ({
      title: tab.title || '未命名分頁',
      url: tab.url,
      note: tab.note || '',
    }));

  // 計算總分頁數
  const totalTabCount = ungroupedTabs.length + groups.reduce((sum, g) => sum + g.tabs.length, 0);

  if (totalTabCount === 0) {
    setShareStatusEl(resultEl, '清單內沒有有效的分頁', true);
    return;
  }

  if (button) button.disabled = true;
  // 不顯示 loading toast，等待成功或失敗訊息

  try {
    const response = await fetch(`${getShareApiUrl()}/${list.sharedInfo.randomId}/update`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        groups, 
        ungroupedTabs, 
        name: list.name || '分享清單' 
      }),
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
    'public/open.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="' + fillColor + '"><path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h560v-280h80v280q0 33-23.5 56.5T760-120H200Zm188-212-56-56 372-372H560v-80h280v280h-80v-144L388-332Z"/></svg>'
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

  // 準備新結構的資料（groups + ungroupedTabs）
  const groups = (list.groups || [])
    .filter((group) => group.id) // 只包含有 id 的群組
    .map((group) => {
      const filteredTabs = (group.tabs || [])
      .filter((tab) => tab.url) // 只包含有 URL 的分頁
      .map((tab) => ({
        title: tab.title || '未命名分頁',
        url: tab.url,
        note: tab.note || '',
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

  const ungroupedTabs = (list.ungroupedTabs || [])
    .filter((tab) => tab.url) // 只包含有 URL 的分頁
    .map((tab) => ({
      title: tab.title || '未命名分頁',
      url: tab.url,
      note: tab.note || '',
    }));

  // 計算總分頁數
  const totalTabCount = ungroupedTabs.length + groups.reduce((sum, g) => sum + g.tabs.length, 0);

  if (totalTabCount === 0) {
    setShareStatusEl(resultEl, '清單內沒有有效的分頁', true);
    return;
  }

  sharePendingMap.set(listId, true);
  if (button) button.disabled = true;
  // 不顯示 loading toast，等待成功或失敗訊息

  try {
    // 構建 payload，確保格式正確
    // API 要求至少有一個非空陣列（groups 或 ungroupedTabs）
    // 我們已經確保 totalTabCount > 0，所以至少有一個非空陣列
    const payload = {
      name: list.name || '分享清單',
      groups: groups.length > 0 ? groups : [],
      ungroupedTabs: ungroupedTabs.length > 0 ? ungroupedTabs : [],
    };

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
      const message = result?.error || responseText || '分享失敗';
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
      message.textContent = error instanceof Error ? error.message : '更新失敗';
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
      showToast(error instanceof Error ? error.message : '更新失敗', 'error');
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

/**
 * 新的渲染函數：直接使用 items 陣列（Phase 2）
 * @param {Object} list - 清單物件（包含 items 陣列）
 * @param {boolean} isCurrentList - 是否為當前清單
 * @returns {HTMLElement} - groups-container 元素
 */
function renderItemsForList(list, isCurrentList = false) {
  const listId = list.id;
  const groupsContainer = document.createElement('div');
  groupsContainer.className = 'groups-container';
  
  // 確保每個元素都有 data-id 和 data-type（用於 DOM 反序列化）
  
  // 如果沒有 items，顯示空訊息
  if (!list.items || !Array.isArray(list.items) || list.items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-message';
    empty.textContent = '目前沒有分頁。';
    groupsContainer.appendChild(empty);
    return groupsContainer;
  }
  
  // 初始化 AutoAnimate（如果可用）
  if (typeof window !== 'undefined' && window.autoAnimate) {
    window.autoAnimate(groupsContainer, { duration: 200 });
  }
  
  // 直接遍歷 items 陣列渲染
  let currentTabBatch = [];
  let currentTabStartIndex = 0;
  
  list.items.forEach((item, index) => {
    if (item.type === 'tab') {
      // 累積未分組分頁
      currentTabBatch.push(item);
    } else if (item.type === 'group') {
      // 如果之前有累積的未分組分頁，先渲染它們
      if (currentTabBatch.length > 0) {
        const tabsContainer = renderUngroupedTabsFromItems(
          listId, 
          currentTabBatch, 
          isCurrentList, 
          currentTabStartIndex
        );
        groupsContainer.appendChild(tabsContainer);
        currentTabStartIndex += currentTabBatch.length;
        currentTabBatch = [];
      }
      
      // 渲染群組
      const groupElement = renderGroupFromItem(listId, item, index, isCurrentList);
      groupsContainer.appendChild(groupElement);
      
      // 為群組內的 tabs-container 初始化 AutoAnimate
      if (typeof window !== 'undefined' && window.autoAnimate) {
        const tabsContainer = groupElement.querySelector('.tabs-container');
        if (tabsContainer) {
          window.autoAnimate(tabsContainer, { duration: 200 });
        }
      }
    }
  });
  
  // 處理最後剩餘的未分組分頁批次
  if (currentTabBatch.length > 0) {
    const tabsContainer = renderUngroupedTabsFromItems(
      listId, 
      currentTabBatch, 
      isCurrentList, 
      currentTabStartIndex
    );
    groupsContainer.appendChild(tabsContainer);
  }
  
  return groupsContainer;
}

/**
 * 從 items 結構渲染未分組分頁
 */
function renderUngroupedTabsFromItems(listId, tabItems, isCurrentList, startIndex = 0) {
  const container = document.createElement('ul');
  container.className = 'tabs-container ungrouped-tabs';
  
  tabItems.forEach((item, index) => {
    // 移除 type 和 id，保留其他屬性
    const { type, id, ...tabData } = item;
    const isLastTab = index === tabItems.length - 1;
    
    // 使用 renderTabInGroup 渲染分頁（它會自動綁定拖曳事件）
    const tabElement = renderTabInGroup(listId, null, tabData, startIndex + index, isCurrentList, isLastTab, null);
    
    // 添加 data-id 和 data-type（用於 DOM 反序列化）
    // 注意：這些屬性要在 renderTabInGroup 之後設置，因為 renderTabInGroup 可能會設置其他屬性
    tabElement.dataset.id = id || tabData.url;
    tabElement.dataset.type = 'tab';
    
    // 確保 tabUrl 也存在（拖曳系統需要）
    if (!tabElement.dataset.tabUrl && tabData.url) {
      tabElement.dataset.tabUrl = tabData.url;
    }
    
    container.appendChild(tabElement);
  });
  
  return container;
}

/**
 * 從 items 結構渲染群組
 */
function renderGroupFromItem(listId, groupItem, groupIndex, isCurrentList) {
  // 移除 type，保留其他屬性（包括 id）
  const { type, ...groupData } = groupItem;
  
  // 確保所有必要的屬性都存在（renderGroup 和其他函數需要）
  if (!groupData.id && groupItem.id) {
    groupData.id = groupItem.id;
  }
  if (!groupData.name && groupItem.name) {
    groupData.name = groupItem.name;
  }
  if (!groupData.color && groupItem.color) {
    groupData.color = groupItem.color;
  }
  if (groupData.pinned === undefined && groupItem.pinned !== undefined) {
    groupData.pinned = groupItem.pinned;
  }
  
  // 處理群組內的 tabs，確保格式正確（移除 type 和 id）
  if (groupData.tabs && Array.isArray(groupData.tabs)) {
    groupData.tabs = groupData.tabs.map(tabItem => {
      const { type: tabType, id: tabId, ...tabData } = tabItem;
      return tabData; // 只保留 tab 資料，不包含 type 和 id
    });
  }
  
  // 使用現有的 renderGroup 函數
  const groupElement = renderGroup(listId, groupData, groupIndex, isCurrentList);
  
  // 添加 data-id 和 data-type（用於 DOM 反序列化）
  groupElement.dataset.id = groupData.id;
  groupElement.dataset.type = 'group';
  
  // 處理群組內的分頁（確保它們也有 data-id 和 data-type）
  // 注意：renderGroup 已經通過 renderTabInGroup 渲染了分頁，所以這裡只需要設置 data 屬性
  const tabsContainer = groupElement.querySelector('.tabs-container');
  if (tabsContainer && groupItem.tabs && Array.isArray(groupItem.tabs)) {
    groupItem.tabs.forEach((tabItem, tabIndex) => {
      const tabElement = tabsContainer.children[tabIndex];
      if (tabElement) {
        const { type: tabType, id: tabId, ...tabData } = tabItem;
        // 設置 data-id 和 data-type（用於 DOM 反序列化）
        tabElement.dataset.id = tabId || tabData.url;
        tabElement.dataset.type = 'tab';
        // 確保 tabUrl 也存在（renderTabInGroup 需要）
        if (!tabElement.dataset.tabUrl && tabData.url) {
          tabElement.dataset.tabUrl = tabData.url;
        }
      }
    });
  }
  
  return groupElement;
}

/**
 * 舊的渲染函數：使用 groups + ungroupedTabs（向後相容）
 */
function renderGroupsForList(list, isCurrentList = false) {
  const listId = list.id;
  const groupsContainer = document.createElement('div');
  groupsContainer.className = 'groups-container';
  
  // 臨時修復：如果資料已遷移到 items 結構，但前端仍使用舊結構
  // 從 items 重建 groups 和 ungroupedTabs（向後相容）
  if (list.items && Array.isArray(list.items) && (!list.groups || list.groups.length === 0) && (!list.ungroupedTabs || list.ungroupedTabs.length === 0)) {
    // 從 items 重建舊結構
    const groups = [];
    const ungroupedTabs = [];
    const groupMap = new Map(); // 用於追蹤已建立的群組
    
    list.items.forEach((item) => {
      if (item.type === 'tab') {
        // 移除 type 和 id，保留其他屬性
        const { type, id, ...tabData } = item;
        ungroupedTabs.push(tabData);
      } else if (item.type === 'group') {
        // 移除 type，保留其他屬性（包括 tabs）
        const { type, ...groupData } = item;
        // 處理群組內的 tabs，移除 type
        if (groupData.tabs) {
          groupData.tabs = groupData.tabs.map(tab => {
            const { type: tabType, id: tabId, ...tabData } = tab;
            return tabData;
          });
        }
        groups.push(groupData);
      }
    });
    
    // 臨時設置回 list 物件（不修改原始資料，只為渲染使用）
    list.groups = groups;
    list.ungroupedTabs = ungroupedTabs;
  }
  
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

  // Fix 1 & 2: 在計算視覺順序前，先強制對未分組分頁進行排序 (釘選在前)
  // 這解決了合併後順序錯亂的問題，也能確保即使 index 算錯，釘選分頁永遠在群組上方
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
  // 保存群組名稱和顏色到 dataset（用於 DOM 反序列化）
  if (group.name) {
    groupDiv.dataset.groupName = group.name;
  }
  if (group.color) {
    groupDiv.dataset.groupColor = group.color;
  }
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
  
  // 移除群組標題的釘選按鈕（不再支援群組釘選）

  const groupName = document.createElement('h4');
  groupName.className = 'group-name';
  groupName.textContent = group.name;
  if (isPageView) {
    groupName.contentEditable = false;
    groupName.addEventListener('click', () => {
      groupName.contentEditable = true;
      groupName.focus();
      const range = document.createRange();
      range.selectNodeContents(groupName);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    groupName.addEventListener('blur', async () => {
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
    // 添加開啟群組按鈕
    const list = allLists.find((l) => l.id === listId);
    if (list) {
      const openGroupControl = createOpenGroupControl(list, group);
      groupHeader.appendChild(openGroupControl);
    }

    // 添加顏色選擇下拉選單
    const colorSelect = createGroupColorSelect(listId, group, groupDiv);
    groupHeader.appendChild(colorSelect);
    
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
    
    // 構建 location 對象
    const location = groupId && groupId !== 'ungrouped' && groupId !== null
      ? {
          locationType: 'group',
          groupId: groupId,
          groupIndex: groupIndex,
          tabIndex: tabIndex
        }
      : {
          locationType: 'ungrouped',
          groupId: null,
          groupIndex: null,
          tabIndex: tabIndex
        };
    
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
  // 過濾無效的 favicon URL（避免 chrome-extension://invalid/ 錯誤）
  const validFavIconUrl = tab.favIconUrl && 
    !tab.favIconUrl.includes('chrome-extension://invalid/') && 
    !tab.favIconUrl.includes('chrome://invalid/') &&
    tab.favIconUrl.trim() !== '';
    
  if (validFavIconUrl) {
    const icon = document.createElement('img');
    icon.className = 'tab-favicon';
    icon.src = tab.favIconUrl;
    icon.alt = '';
    icon.onerror = function() {
      // 如果 favicon 載入失敗，隱藏 icon 並顯示占位符
      this.style.display = 'none';
      // 檢查是否已經有占位符
      if (!titleRow.querySelector('.tab-favicon--placeholder')) {
        const placeholder = document.createElement('span');
        placeholder.className = 'tab-favicon tab-favicon--placeholder';
        titleRow.insertBefore(placeholder, this);
      }
    };
    titleRow.appendChild(icon);
  } else {
    // 如果沒有 favicon 或 favicon URL 無效，顯示一個預設的占位符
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
  
  // 添加一個 flex spacer，讓按鈕靠右對齊
  const spacer = document.createElement('span');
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
        // 顯示成功狀態（可選：暫時改變顏色或顯示勾選）
        setTimeout(() => {
          copyButton.title = '複製網址';
        }, 1500);
      } catch (error) {
        console.error('複製失敗:', error);
        copyButton.title = '複製失敗';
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
        // 構建 location 對象
        const location = groupId && groupId !== 'ungrouped' && groupId !== null
          ? {
              locationType: 'group',
              groupId: groupId,
              groupIndex: groupIndex, // 從參數獲取
              tabIndex: tabIndex
            }
          : {
              locationType: 'ungrouped',
              groupId: null,
              groupIndex: null,
              tabIndex: tabIndex
            };
        showNoteEditor(listId, tab, noteText, titleEl, location);
      }
    });
    titleRow.appendChild(noteButton);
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
          // 構建 location 對象
          const location = groupId && groupId !== 'ungrouped' && groupId !== null
            ? {
                locationType: 'group',
                groupId: groupId,
                groupIndex: groupIndex,
                tabIndex: tabIndex
              }
            : {
                locationType: 'ungrouped',
                groupId: null,
                groupIndex: null,
                tabIndex: tabIndex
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
    grey: '#9AA0A6',
    blue: '#1A73E8',
    red: '#EA4335',
    yellow: '#FCC934',
    green: '#34A853',
    pink: '#FB447B',
    purple: '#9C27B0',
    cyan: '#13B9FD',
    orange: '#FF9800'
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
    
    // 選項顏色指示器
    const optionIndicator = document.createElement('span');
    optionIndicator.className = 'group-color-select-option-indicator';
    optionIndicator.style.backgroundColor = getChromeGroupColor(color);
    
    // 選項標籤
    const optionLabel = document.createElement('span');
    optionLabel.textContent = getChromeGroupColorLabel(color);
    
    option.appendChild(optionIndicator);
    option.appendChild(optionLabel);
    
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
        // 更新選項的 active 狀態
        colors.forEach((c) => {
          const opt = optionsMenu.querySelector(`[data-color="${c}"]`);
          if (opt) {
            opt.dataset.active = c === newColor ? 'true' : 'false';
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
  };
  
  const openOptions = () => {
    closeAllDropdowns();
    // 計算按鈕位置，設置下拉選單位置
    const buttonRect = button.getBoundingClientRect();
    optionsMenu.style.top = `${buttonRect.bottom + 4}px`;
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
  // 過濾無效的 favicon URL（避免 chrome-extension://invalid/ 錯誤）
  const validFavIconUrl = tab.favIconUrl && 
    !tab.favIconUrl.includes('chrome-extension://invalid/') && 
    !tab.favIconUrl.includes('chrome://invalid/') &&
    tab.favIconUrl.trim() !== '';
    
  if (validFavIconUrl) {
      const icon = document.createElement('img');
      icon.className = 'tab-favicon';
      icon.src = tab.favIconUrl;
      icon.alt = '';
      icon.onerror = function() {
      // 如果 favicon 載入失敗，隱藏 icon 並顯示占位符
        this.style.display = 'none';
      // 檢查是否已經有占位符
      if (!titleRow.querySelector('.tab-favicon--placeholder')) {
        const placeholder = document.createElement('span');
        placeholder.className = 'tab-favicon tab-favicon--placeholder';
        titleRow.insertBefore(placeholder, this);
      }
      };
      titleRow.appendChild(icon);
    } else {
    // 如果沒有 favicon 或 favicon URL 無效，顯示一個預設的占位符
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
  
  // 添加一個 flex spacer，讓按鈕靠右對齊
  const spacer = document.createElement('span');
  spacer.className = 'tab-title-spacer';
  titleRow.appendChild(spacer);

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
          setTimeout(() => {
            copyButton.title = '複製網址';
          }, 1500);
        } catch (error) {
          console.error('複製失敗:', error);
          copyButton.title = '複製失敗';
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
            tabIndex: index
          };
          showNoteEditor(listId, tab, noteText, titleEl, location);
        }
      });
      titleRow.appendChild(noteButton);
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
              tabIndex: index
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
  button.className = 'list-delete-button';
  button.textContent = '刪除清單';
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
  };

  const openOptions = () => {
    closeAllDropdowns();
    // 計算按鈕位置，設置下拉選單位置
    const buttonRect = openButton.getBoundingClientRect();
    optionsMenu.style.top = `${buttonRect.bottom + 6}px`;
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

  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'open-list-main';

  const label = document.createElement('span');
  label.className = 'open-list-main-label';
  label.textContent = '開啟清單';

  const modeDisplay = document.createElement('span');
  modeDisplay.className = 'open-list-mode-display';

  const optionsMenu = document.createElement('div');
  optionsMenu.className = 'open-list-options';

  const options = [
    { key: 'new', label: '新視窗' },
    { key: 'current', label: '目前視窗' },
  ];

  const updateModeLabel = () => {
    const option = options.find((item) => item.key === currentMode);
    modeDisplay.textContent = `${option?.label || '新視窗'} ▾`;
  };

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
  };

  const openOptions = () => {
    closeAllDropdowns();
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

  openButton.addEventListener('click', () => {
    closeOptions();
    openListByMode(list, currentMode);
  });

  modeDisplay.addEventListener('click', (event) => {
    event.stopPropagation();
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
    optionButton.addEventListener('click', (event) => {
      event.stopPropagation();
      currentMode = option.key;
      updateModeLabel();
      setSelectedOption(option.key);
      closeOptions();
    });
    optionsMenu.appendChild(optionButton);
  });

  updateModeLabel();
  setSelectedOption(currentMode);

  openButton.appendChild(label);
  openButton.appendChild(modeDisplay);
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
  button.className = 'remove-duplicates-button';
  button.textContent = '移除重複';
  button.title = '檢查並移除與其他清單重複的分頁';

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
  button.className = 'merge-list-button';
  button.textContent = '合併清單';
  button.title = '將此清單與其他清單合併';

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

  // 檢查來源清單是否有分頁（使用新結構：groups 和 ungroupedTabs）
  let hasTabs = false;
  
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
  
  // 向後相容：檢查舊結構 list.tabs
  if (!hasTabs && sourceList.tabs && Array.isArray(sourceList.tabs) && sourceList.tabs.length > 0) {
    hasTabs = true;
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
    
    // 計算群組數量
    const groupCount = (list.groups && Array.isArray(list.groups)) ? list.groups.length : 0;
    
    // 計算總分頁數量（包含所有群組中的分頁和未分組分頁）
    let totalTabCount = 0;
    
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
    
    // 向後相容：檢查舊結構 list.tabs
    if (totalTabCount === 0 && list.tabs && Array.isArray(list.tabs)) {
      totalTabCount = list.tabs.length;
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
  console.log('=== openListByMode called ===');
  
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
    // 使用 scrollIntoView，讓瀏覽器自動處理 CSS 的 scroll-margin-top
    groupHeader.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      const groups = list.groups || [];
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
      // 暫存清單只有在有分頁時才顯示（使用 ungroupedTabs）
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
    
    const nameContainer = createEditableListName(list.id, list.name, isCurrentList);
    
    const actionsContainer = document.createElement('div');
    actionsContainer.className = 'list-actions';
    
    // 暫存清單不顯示刪除按鈕
    if (!isStashList(list)) {
    actionsContainer.appendChild(createDeleteListButton(list, listSection));
    }
    
    // 在 popup 中隱藏「移除重複項目」和「合併清單」按鈕，在 HTML 頁面中顯示
    if (isPageView) {
      actionsContainer.appendChild(createRemoveDuplicatesButton(list, listSection));
      // 暫存清單不顯示合併按鈕
      if (!isStashList(list)) {
      actionsContainer.appendChild(createMergeListButton(list, listSection));
      }
    }
    // 「開啟清單」按鈕在 popup 和 HTML 頁面中都顯示
    actionsContainer.appendChild(createOpenListControl(list));
    
    // 將按鈕容器添加到名稱容器中
    nameContainer.appendChild(actionsContainer);
    listSection.appendChild(nameContainer);

    const addEntryWrapper = createAddEntryButton(listSection, list);
    listSection.appendChild(addEntryWrapper);

    // Phase 2: 優先使用新的 items 結構渲染（如果可用）
    let groupsContainer;
    if (list.items && Array.isArray(list.items)) {
      groupsContainer = renderItemsForList(list, isCurrentList);
    } else {
      // 向後相容：使用舊的 groups + ungroupedTabs 結構
      groupsContainer = renderGroupsForList(list, isCurrentList);
    }
    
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

/**
 * 重新渲染單個清單（用於拖曳後更新）
 * @param {string} listId - 清單 ID
 */
function renderSingleList(listId) {
  const list = allLists.find(l => l.id === listId);
  if (!list) {
    console.warn('[Render] List not found:', listId);
    return;
  }
  
  const listSection = document.querySelector(`.list-section[data-list-id="${listId}"]`);
  if (!listSection) {
    console.warn('[Render] List section not found:', listId);
    return;
  }
  
  // 保存當前狀態
  const isCollapsed = collapsedLists.has(listId);
  const oldGroupsContainer = listSection.querySelector('.groups-container');
  
  // 重新渲染 groups-container
  const isCurrentList = list.id === currentListId;
  let newGroupsContainer;
  if (list.items && Array.isArray(list.items)) {
    newGroupsContainer = renderItemsForList(list, isCurrentList);
  } else {
    // 向後相容：使用舊的 groups + ungroupedTabs 結構
    newGroupsContainer = renderGroupsForList(list, isCurrentList);
  }
  
  // 恢復收合狀態
  if (isCollapsed) {
    newGroupsContainer.style.display = 'none';
  }
  
  // 替換舊的 groups-container
  if (oldGroupsContainer && oldGroupsContainer.parentNode) {
    oldGroupsContainer.parentNode.replaceChild(newGroupsContainer, oldGroupsContainer);
  } else {
    // 如果找不到舊的容器，插入到適當位置
    const addEntryWrapper = listSection.querySelector('.add-entry-wrapper');
    if (addEntryWrapper) {
      listSection.insertBefore(newGroupsContainer, addEntryWrapper);
    } else {
      listSection.appendChild(newGroupsContainer);
    }
  }
  
  // 更新側邊欄（如果需要）
  if (isPageView && listNavigationEl) {
    renderSidebar();
  }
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
              });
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

async function addListEntry(listId, tab, groupId = null) {
  const response = await chrome.runtime.sendMessage({
    type: 'add-tab-entry',
    listId,
    tab,
    groupId,
  });
  if (response?.status === 'ok') {
    showStatus('已新增分頁', 'success');
    await fetchAllLists();
  } else {
    throw new Error(response?.message || '新增分頁失敗');
  }
}

// 載入書籤選擇器
async function loadBookmarkSelector(container) {
  container.innerHTML = '';
  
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
      const bookmarkTree = createBookmarkTree(response.bookmarksTree, container);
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
function createBookmarkTree(bookmarksTree, container) {
  const tree = document.createElement('div');
  tree.className = 'bookmark-tree';

  // 過濾掉根節點，只顯示實際的書籤資料夾
  const rootNodes = Array.isArray(bookmarksTree) ? bookmarksTree : [bookmarksTree];
  
  rootNodes.forEach((rootNode) => {
    if (rootNode.children && rootNode.children.length > 0) {
      rootNode.children.forEach((node) => {
        const nodeElement = createBookmarkNode(node, container);
        if (nodeElement) {
          tree.appendChild(nodeElement);
        }
      });
    }
  });

  return tree;
}

// 建立書籤節點 UI
function createBookmarkNode(node, container) {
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
      updateSelectedBookmarks(container, checkbox, e.target.checked);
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

    // 遞迴建立子節點
    node.children.forEach((child) => {
      const childElement = createBookmarkNode(child, container);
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
function updateSelectedBookmarks(container, checkbox, isChecked) {
  const form = container.closest('.inline-add-form');
  if (!form || !form.setSelectedBookmarks) {
    console.error('無法找到表單或 setSelectedBookmarks 函數', { 
      form: !!form, 
      hasSetSelectedBookmarks: !!form?.setSelectedBookmarks 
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
 * 顯示覆蓋父清單的確認對話框
 * @param {string} parentListName - 父清單名稱
 * @param {string} parentListId - 父清單 ID
 * @returns {Promise<boolean>} - true = 覆蓋, false = 不覆蓋
 */
function showOverwriteParentListDialog(parentListName, parentListId) {
  return new Promise((resolve) => {
    // 找到 captureButton 的父元素作為容器
    const container = captureButton?.parentElement || document.body;
    
    // 創建帶有 HTML 的提示訊息
    const promptElement = document.createElement('p');
    promptElement.style.margin = '0 0 8px 0';
    
    const textNode = document.createTextNode('是否要覆蓋父清單：');
    promptElement.appendChild(textNode);
    
    // 創建超連結樣式的父清單名稱
    const parentListLink = document.createElement('a');
    parentListLink.href = '#';
    parentListLink.className = 'parent-list-link';
    parentListLink.textContent = parentListName;
    parentListLink.style.color = '#2563eb';
    parentListLink.style.textDecoration = 'underline';
    parentListLink.style.cursor = 'pointer';
    parentListLink.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showParentListViewModal(parentListId);
    });
    
    promptElement.appendChild(parentListLink);
    promptElement.appendChild(document.createTextNode('？'));
    
    // 移除現有的確認對話框
    const existing = container.querySelector('.delete-confirmation');
    if (existing) {
      existing.remove();
    }

    const confirmation = document.createElement('div');
    confirmation.className = 'delete-confirmation overwrite-parent-list-confirmation';

    const actions = document.createElement('div');
    actions.className = 'delete-confirmation-actions';

    const yesBtn = document.createElement('button');
    yesBtn.type = 'button';
    yesBtn.className = 'confirm-delete-button';
    yesBtn.textContent = '是';

    const noBtn = document.createElement('button');
    noBtn.type = 'button';
    noBtn.className = 'cancel-delete-button';
    noBtn.textContent = '否';

    yesBtn.addEventListener('click', () => {
      confirmation.remove();
      resolve(true);
    });

    noBtn.addEventListener('click', () => {
      confirmation.remove();
      resolve(false);
    });

    actions.appendChild(yesBtn);
    actions.appendChild(noBtn);
    confirmation.appendChild(promptElement);
    confirmation.appendChild(actions);
    container.appendChild(confirmation);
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
  // 過濾無效的 favicon URL（避免 chrome-extension://invalid/ 錯誤）
  const validFavIconUrl = tab.favIconUrl && 
    !tab.favIconUrl.includes('chrome-extension://invalid/') && 
    !tab.favIconUrl.includes('chrome://invalid/') &&
    tab.favIconUrl.trim() !== '';
    
  if (validFavIconUrl) {
    const icon = document.createElement('img');
    icon.className = 'tab-favicon';
    icon.src = tab.favIconUrl;
    icon.alt = '';
    icon.onerror = function() {
      // 如果 favicon 載入失敗，隱藏 icon 並顯示占位符
      this.style.display = 'none';
      // 檢查是否已經有占位符
      if (!titleRow.querySelector('.tab-favicon--placeholder')) {
        const placeholder = document.createElement('span');
        placeholder.className = 'tab-favicon tab-favicon--placeholder';
        titleRow.insertBefore(placeholder, this);
      }
    };
    titleRow.appendChild(icon);
  } else {
    // 如果沒有 favicon 或 favicon URL 無效，顯示一個預設的占位符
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
  titleRow.appendChild(title);
  
  // 添加一個 flex spacer，讓按鈕靠右對齊
  const spacer = document.createElement('span');
  spacer.className = 'tab-title-spacer';
  titleRow.appendChild(spacer);
  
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
        setTimeout(() => {
          copyButton.title = '複製網址';
        }, 1500);
      } catch (error) {
        console.error('複製失敗:', error);
        copyButton.title = '複製失敗';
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

    // 發送訊息覆蓋父清單
    const response = await chrome.runtime.sendMessage({
      type: 'update-parent-list',
      windowId: currentWindow.id,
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
      await overwriteParentList(parentListId);
      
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
          const targetGroup = targetList.groups?.find((g) => g.id === autoOpenGroupId);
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
