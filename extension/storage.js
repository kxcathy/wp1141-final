const STORAGE_KEY = 'tab_organizer_state';

const DEFAULT_STATE = {
  lists: [],
  currentListId: null
};

/**
 * 從舊結構（groups + ungroupedTabs）構建視覺順序
 * 這個函數複製了 lists-ui.js 中 buildVisualOrder 的邏輯
 * @param {Object} list - 清單對象
 * @returns {Array} 視覺順序陣列，每個元素為 { type: 'tab'|'group', data: ... }
 */
function buildVisualOrderFromOldStructure(list) {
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
        visualOrder.push({ type: 'tab', data: ungroupedTabs[ungroupedIdx] });
        ungroupedIdx++;
      }
      if (!renderedGroupIndices.has(insertPoint.groupIndex)) {
        visualOrder.push({ type: 'group', data: insertPoint.group });
        renderedGroupIndices.add(insertPoint.groupIndex);
      }
    }
    while (ungroupedIdx < ungroupedTabs.length) {
      visualOrder.push({ type: 'tab', data: ungroupedTabs[ungroupedIdx] });
      ungroupedIdx++;
    }
    sortedGroups.forEach((group, groupIdx) => {
      if (!renderedGroupIndices.has(groupIdx)) {
        visualOrder.push({ type: 'group', data: group });
      }
    });
  } else {
    ungroupedTabs.forEach((tab) => {
      visualOrder.push({ type: 'tab', data: tab });
    });
    sortedGroups.forEach((group) => {
      visualOrder.push({ type: 'group', data: group });
    });
  }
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
 * 將清單遷移到新結構（items 陣列）
 * @param {Object} list - 清單對象
 * @returns {Object} 遷移後的清單對象
 */
function migrateToNewStructure(list) {
  // 如果已經有新結構，清理可能存在的 _insertAfterUngroupedIndex
  if (list.items && Array.isArray(list.items)) {
    return {
      ...list,
      items: list.items.map(item => {
        // 移除可能存在的 _insertAfterUngroupedIndex
        const { _insertAfterUngroupedIndex, ...cleanItem } = item;
        return cleanItem;
      })
    };
  }
  
  // 從舊結構遷移
  const items = [];
  
  // 情況1: 暫存清單（只有 ungroupedTabs）
  const isStash = list.id === '__stash__' || list.isStash === true;
  if (isStash) {
    const ungroupedTabs = list.ungroupedTabs || list.tabs || [];
    ungroupedTabs.forEach(tab => {
      items.push({
        type: 'ungroup',
        id: generateId(),
        pinned: Boolean(tab.pinned),
        tabs: [{
          title: tab.title || '',
          url: tab.url || '',
          note: tab.note || '',
          pinned: Boolean(tab.pinned)
        }]
      });
    });
    return {
      ...list,
      items,
      // 保留舊欄位用於向後兼容
      groups: list.groups,
      ungroupedTabs: list.ungroupedTabs
    };
  }
  
  // 情況2: 有舊的 tabs 陣列（沒有 groups）
  if (list.tabs && !list.groups) {
    const tabs = list.tabs || [];
    tabs.forEach(tab => {
      items.push({
        type: 'ungroup',
        id: generateId(),
        pinned: Boolean(tab.pinned),
        tabs: [{
          title: tab.title || '',
          url: tab.url || '',
          note: tab.note || '',
          pinned: Boolean(tab.pinned)
        }]
      });
    });
    return {
      ...list,
      items,
      // 保留舊欄位用於向後兼容
      groups: list.groups,
      ungroupedTabs: list.ungroupedTabs
    };
  }
  
  // 情況3: 有 groups 和 ungroupedTabs（需要構建視覺順序）
  if (list.groups || list.ungroupedTabs) {
    const visualOrder = buildVisualOrderFromOldStructure(list);
    
    visualOrder.forEach(unit => {
      if (unit.type === 'tab') {
        // 未分組分頁：創建 ungroup item
        items.push({
          type: 'ungroup',
          id: generateId(),
          pinned: Boolean(unit.data.pinned),
          tabs: [{
            title: unit.data.title || '',
            url: unit.data.url || '',
            note: unit.data.note || '',
            pinned: Boolean(unit.data.pinned)
          }]
        });
      } else if (unit.type === 'group') {
        // 群組：轉換為 group item（移除 _insertAfterUngroupedIndex）
        const { _insertAfterUngroupedIndex, ...groupWithoutIndex } = unit.data;
        items.push({
          type: 'group',
          id: groupWithoutIndex.id,
          name: groupWithoutIndex.name || '未命名群組',
          color: groupWithoutIndex.color || 'grey',
          pinned: Boolean(groupWithoutIndex.pinned),
          tabs: (groupWithoutIndex.tabs || []).map(tab => ({
            title: tab.title || '',
            url: tab.url || '',
            note: tab.note || '',
            pinned: Boolean(tab.pinned)
          }))
        });
      }
    });
    
    return {
      ...list,
      items,
      // 保留舊欄位用於向後兼容
      groups: list.groups,
      ungroupedTabs: list.ungroupedTabs
    };
  }
  
  // 情況4: 沒有數據，返回空 items
  return {
    ...list,
    items: [],
    groups: list.groups || [],
    ungroupedTabs: list.ungroupedTabs || []
  };
}

async function loadState() {
  const stored = await chrome.storage.local.get({ [STORAGE_KEY]: DEFAULT_STATE });
  const state = stored[STORAGE_KEY] ?? DEFAULT_STATE;
  return {
    lists: Array.isArray(state.lists) ? state.lists : [],
    currentListId: state.currentListId ?? null
  };
}

async function persistState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}

export { loadState, persistState, migrateToNewStructure }; 
