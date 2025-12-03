import { loadState, persistState } from './storage.js';

let lists = [];
let currentListId = null;

// 暫存清單的特殊 ID
const STASH_LIST_ID = '__stash__';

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

// 建立暫存清單
function createStashList() {
  return {
    id: STASH_LIST_ID,
    name: '暫存清單',
    createdAt: Date.now(),
    sharedInfo: null,
    isStash: true, // 標記為暫存清單
    tabs: []
  };
}

// 確保暫存清單存在
function ensureStashList() {
  const stashList = lists.find((list) => list.id === STASH_LIST_ID);
  if (!stashList) {
    const newStashList = createStashList();
    lists.unshift(newStashList); // 放在最前面
    return newStashList;
  }
  return stashList;
}

// 更新 extension badge 顯示暫存清單項目數量
async function updateStashBadge() {
  const stashList = ensureStashList();
  const count = stashList.tabs ? stashList.tabs.length : 0;
  
  if (count > 0) {
    // 顯示數量，最多顯示 99+
    const badgeText = count > 99 ? '99+' : count.toString();
    await chrome.action.setBadgeText({ text: badgeText });
    await chrome.action.setBadgeBackgroundColor({ color: '#4CAF50' }); // 綠色背景
  } else {
    // 如果沒有項目，清除 badge
    await chrome.action.setBadgeText({ text: '' });
  }
}

function generateListId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function getCurrentList() {
  if (!currentListId) return null;
  return lists.find((list) => list.id === currentListId);
}

async function saveState() {
  await persistState({ lists, currentListId });
}

const stateInitialization = loadState().then(async (state) => {
  lists =
    state.lists?.map((list) => {
      // Migrate old format (tabs array) to new format (groups array)
      if (list.tabs && !list.groups) {
        return {
          ...list,
          sharedInfo: list.sharedInfo || null,
          groups: [{
            id: generateListId(),
            chromeGroupId: null,
            name: '未分組',
            color: 'grey',
            tabs: (list.tabs || []).map((tab) => ({
              ...tab,
              note: tab.note || '',
              pinned: Boolean(tab.pinned)
            })),
            pinned: false
          }]
        };
      }
      // New format with groups
      return {
        ...list,
        sharedInfo: list.sharedInfo || null,
        groups: (list.groups || []).map((group) => ({
          ...group,
          pinned: Boolean(group.pinned),
          tabs: (group.tabs || []).map((tab) => ({
            ...tab,
            note: tab.note || '',
            pinned: Boolean(tab.pinned)
          }))
        })),
        ungroupedTabs: (list.ungroupedTabs || []).map((tab) => ({
          ...tab,
          note: tab.note || '',
          pinned: Boolean(tab.pinned)
        }))
      };
    }) ?? [];
  currentListId = state.currentListId;
  
  // 確保暫存清單存在
  ensureStashList();
  
  // 儲存狀態以確保暫存清單被持久化
  await saveState();
  
  // 更新 badge
  await updateStashBadge();
});

const ensureState = () => stateInitialization;

// 註冊右鍵選單
function setupContextMenu() {
  // 先清除可能存在的舊選單（避免重複註冊）
  chrome.contextMenus.removeAll(() => {
    // 建立「存入暫存清單」選單項目
    chrome.contextMenus.create({
      id: 'add-to-stash',
      title: '存入暫存清單',
      contexts: ['link'] // 只在連結上顯示
    });
  });
}

// Extension 安裝或啟動時註冊右鍵選單
chrome.runtime.onInstalled.addListener(() => {
  setupContextMenu();
});

// 如果 extension 已經安裝，直接註冊選單
setupContextMenu();

function findTabInList(list, url) {
  // Check groups first
  for (const group of list.groups || []) {
    const tabIndex = group.tabs.findIndex((tab) => tab.url === url);
    if (tabIndex !== -1) {
      return { group, tabIndex, tab: group.tabs[tabIndex] };
    }
  }
  // Check ungrouped tabs
  if (list.ungroupedTabs) {
    const tabIndex = list.ungroupedTabs.findIndex((tab) => tab.url === url);
    if (tabIndex !== -1) {
      return { group: null, tabIndex, tab: list.ungroupedTabs[tabIndex], isUngrouped: true };
    }
  }
  return null;
}

function findGroupInList(list, groupId) {
  return list.groups?.find((g) => g.id === groupId) || null;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'create-new-list') {
    ensureState().then(async () => {
      try {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        const tabGroups = await chrome.tabGroups.query({ windowId: tabs[0]?.windowId });

        // Create a map of groupId -> group info
        const groupMap = new Map();
        tabGroups.forEach((group) => {
          groupMap.set(group.id, {
            id: group.id,
            name: group.title || '未命名群組',
            color: group.color || 'grey'
          });
        });

        // 按照分頁在視窗中的順序排序（確保順序正確）
        const sortedTabs = [...tabs].sort((a, b) => (a.index || 0) - (b.index || 0));

        // Organize tabs into groups (保持順序)
        const groupsMap = new Map();
        const ungroupedTabs = [];
        
        // 記錄每個群組第一次出現的位置（用於設置 _insertAfterUngroupedIndex）
        const groupFirstAppearance = new Map();
        let ungroupedCount = 0;

        // 按照視覺順序遍歷分頁，建立正確的順序
        sortedTabs.forEach((tab) => {
          const tabData = {
            id: tab.id,
            title: tab.title,
            url: tab.url,
            pinned: Boolean(tab.pinned),
            note: ''
          };

          if (tab.groupId !== chrome.tabs.TAB_GROUP_ID_NONE && groupMap.has(tab.groupId)) {
            const groupId = tab.groupId.toString();
            if (!groupsMap.has(groupId)) {
              const groupInfo = groupMap.get(tab.groupId);
              groupsMap.set(groupId, {
                id: generateListId(),
                chromeGroupId: groupId,
                name: groupInfo.name,
                color: groupInfo.color,
                tabs: [],
                pinned: false,
                _insertAfterUngroupedIndex: undefined // 稍後會設置
              });
              // 記錄群組第一次出現時，前面有多少個未分組分頁
              groupFirstAppearance.set(groupId, ungroupedCount);
            }
            groupsMap.get(groupId).tabs.push(tabData);
          } else {
            ungroupedTabs.push(tabData);
            ungroupedCount++;
          }
        });

        // Convert groups map to array and set _insertAfterUngroupedIndex
        const groups = Array.from(groupsMap.values()).map(group => {
          const chromeGroupId = group.chromeGroupId;
          if (groupFirstAppearance.has(chromeGroupId)) {
            group._insertAfterUngroupedIndex = groupFirstAppearance.get(chromeGroupId);
          }
          return group;
        });
        
        // Store ungrouped tabs separately (not in a group)
        const newList = {
          id: generateListId(),
          name: `新清單 ${new Date().toLocaleString('zh-TW', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          })}`,
          createdAt: Date.now(),
          sharedInfo: null,
          groups: groups,
          ungroupedTabs: ungroupedTabs
        };

        lists.unshift(newList);
        currentListId = newList.id;

        await saveState();
        sendResponse({ status: 'ok', list: newList, allLists: lists });
      } catch (error) {
        console.error('Failed to create new list:', error);
        sendResponse({ status: 'error', message: '無法建立清單' });
      }
    });
    return true;
  }

  if (message?.type === 'get-all-lists') {
    ensureState().then(() => {
      sendResponse({ status: 'ok', lists, currentListId });
    });
    return true;
  }

  if (message?.type === 'delete-tab') {
    ensureState().then(() => {
      const { url: urlToDelete, listId } = message;
      const targetList = listId ? lists.find((l) => l.id === listId) : getCurrentList();

      if (!targetList) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const isStashList = targetList.id === STASH_LIST_ID || targetList.isStash === true;

      if (isStashList) {
        const index = (targetList.tabs || []).findIndex((tab) => tab.url === urlToDelete);
        if (index === -1) {
          sendResponse({ status: 'error', message: 'Tab not found' });
          return;
        }
        targetList.tabs.splice(index, 1);
      } else {
        const found = findTabInList(targetList, urlToDelete);
        if (!found) {
          sendResponse({ status: 'error', message: 'Tab not found' });
          return;
        }

        if (found.isUngrouped) {
          targetList.ungroupedTabs.splice(found.tabIndex, 1);
        } else if (found.group) {
          found.group.tabs.splice(found.tabIndex, 1);
        }
      }

      saveState()
        .then(async () => {
          // 如果刪除的是暫存清單的項目，更新 badge
          if (isStashList) {
            await updateStashBadge();
          }
          sendResponse({ status: 'ok', list: targetList, allLists: lists });
        })
        .catch((error) => {
          console.error('Failed to persist delete:', error);
          sendResponse({ status: 'error', message: '無法更新資料' });
        });
    });
    return true;
  }

  if (message?.type === 'update-list-name') {
    ensureState().then(() => {
      const { listId, newName } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      list.name = newName.trim() || list.name;

      saveState()
        .then(() => sendResponse({ status: 'ok', list, allLists: lists }))
        .catch((error) => {
          console.error('Failed to persist rename:', error);
          sendResponse({ status: 'error', message: '無法更新資料' });
        });
    });
    return true;
  }

  if (message?.type === 'delete-list') {
    ensureState().then(() => {
      const { listId } = message;
      
      // 防止刪除暫存清單
      if (listId === STASH_LIST_ID) {
        sendResponse({ status: 'error', message: '無法刪除暫存清單' });
        return;
      }
      
      const index = lists.findIndex((l) => l.id === listId);

      if (index === -1) {
        sendResponse({ status: 'error', message: '找不到清單' });
        return;
      }

      lists.splice(index, 1);
      if (currentListId === listId) {
        currentListId = lists[0]?.id ?? null;
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            lists,
            currentListId
          })
        )
        .catch((error) => {
          console.error('Failed to persist delete list:', error);
          sendResponse({ status: 'error', message: '無法刪除清單' });
        });
    });
    return true;
  }

  if (message?.type === 'merge-lists') {
    ensureState().then(async () => {
      try {
        const { sourceListId, targetListId, mergeDirection } = message;
        
        // 防止合併暫存清單
        if (sourceListId === STASH_LIST_ID || targetListId === STASH_LIST_ID) {
          sendResponse({ status: 'error', message: '無法合併暫存清單' });
          return;
        }
        
        // 取得兩個清單
        const sourceList = lists.find((l) => l.id === sourceListId);
        const targetList = lists.find((l) => l.id === targetListId);
        
        if (!sourceList) {
          sendResponse({ status: 'error', message: '找不到來源清單' });
          return;
        }
        
        if (!targetList) {
          sendResponse({ status: 'error', message: '找不到目標清單' });
          return;
        }
        
        // 確保 tabs 陣列存在
        const sourceTabs = sourceList.tabs || [];
        const targetTabs = targetList.tabs || [];
        
        if (sourceTabs.length === 0) {
          sendResponse({ status: 'error', message: '來源清單為空，無法合併' });
          return;
        }
        
        // 根據合併方向決定合併邏輯
        let mergedTabs = [];
        let listToDelete = null;
        
        if (mergeDirection === 'merge-to-target') {
          // 合併過去：將來源清單的分頁合併到目標清單
          // 先加入目標清單的分頁，再加入來源清單的分頁
          mergedTabs = [...targetTabs];
          
          // 建立目標清單的 URL 集合（用於去重）
          const targetUrlSet = new Set();
          targetTabs.forEach((tab) => {
            if (tab.url) {
              targetUrlSet.add(normalizeUrl(tab.url));
            }
          });
          
          // 加入來源清單的分頁（去重）
          sourceTabs.forEach((tab) => {
            if (tab.url) {
              const normalizedUrl = normalizeUrl(tab.url);
              if (!targetUrlSet.has(normalizedUrl)) {
                mergedTabs.push({
                  ...tab,
                  note: tab.note || '',
                  pinned: Boolean(tab.pinned)
                });
                targetUrlSet.add(normalizedUrl);
              }
            } else {
              // 沒有 URL 的分頁也加入
              mergedTabs.push({
                ...tab,
                note: tab.note || '',
                pinned: Boolean(tab.pinned)
              });
            }
          });
          
          // 更新目標清單
          targetList.tabs = mergedTabs;
          listToDelete = sourceListId;
        } else if (mergeDirection === 'merge-to-source') {
          // 合併回來：將目標清單的分頁合併到來源清單
          // 先加入來源清單的分頁，再加入目標清單的分頁
          mergedTabs = [...sourceTabs];
          
          // 建立來源清單的 URL 集合（用於去重）
          const sourceUrlSet = new Set();
          sourceTabs.forEach((tab) => {
            if (tab.url) {
              sourceUrlSet.add(normalizeUrl(tab.url));
            }
          });
          
          // 加入目標清單的分頁（去重）
          targetTabs.forEach((tab) => {
            if (tab.url) {
              const normalizedUrl = normalizeUrl(tab.url);
              if (!sourceUrlSet.has(normalizedUrl)) {
                mergedTabs.push({
                  ...tab,
                  note: tab.note || '',
                  pinned: Boolean(tab.pinned)
                });
                sourceUrlSet.add(normalizedUrl);
              }
            } else {
              // 沒有 URL 的分頁也加入
              mergedTabs.push({
                ...tab,
                note: tab.note || '',
                pinned: Boolean(tab.pinned)
              });
            }
          });
          
          // 更新來源清單
          sourceList.tabs = mergedTabs;
          listToDelete = targetListId;
        } else {
          sendResponse({ status: 'error', message: '無效的合併方向' });
          return;
        }
        
        // 對合併後的分頁進行排序：釘選的分頁在最前面
        const pinnedTabs = [];
        const unpinnedTabs = [];
        
        mergedTabs.forEach((tab) => {
          if (tab.pinned) {
            pinnedTabs.push(tab);
          } else {
            unpinnedTabs.push(tab);
          }
        });
        
        // 重新組合：釘選的分頁在前，未釘選的分頁在後
        const sortedTabs = [...pinnedTabs, ...unpinnedTabs];
        
        // 更新對應清單的分頁順序
        if (mergeDirection === 'merge-to-target') {
          targetList.tabs = sortedTabs;
        } else {
          sourceList.tabs = sortedTabs;
        }
        
        // 刪除對應的清單
        if (listToDelete) {
          const deleteIndex = lists.findIndex((l) => l.id === listToDelete);
          if (deleteIndex !== -1) {
            lists.splice(deleteIndex, 1);
            // 如果刪除的是當前清單，更新 currentListId
            if (currentListId === listToDelete) {
              currentListId = lists[0]?.id ?? null;
            }
          }
        }
        
        // 儲存狀態
        await saveState();
        
        sendResponse({
          status: 'ok',
          lists,
          currentListId,
          mergedCount: mergedTabs.length,
          deletedListId: listToDelete
        });
      } catch (error) {
        console.error('Failed to merge lists:', error);
        sendResponse({ status: 'error', message: '合併清單失敗' });
      }
    });
    return true;
  }

  if (message?.type === 'reorder-list-tabs') {
    ensureState().then(async () => {
      const {
        listId,
        tabs: reorderedTabs,
        groups: reorderedGroups,
        ungroupedTabs: reorderedUngroupedTabs,
      } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const isStashList = listId === STASH_LIST_ID || list.isStash === true;

      if (isStashList) {
        // 暫存清單維持扁平 tabs 結構
        if (Array.isArray(reorderedTabs)) {
          list.tabs = reorderedTabs.map((tab) => ({
            ...tab,
            note: tab.note || '',
            pinned: Boolean(tab.pinned),
          }));
        }
      } else {
        // 一般清單使用 groups + ungroupedTabs 結構
        if (Array.isArray(reorderedGroups)) {
          list.groups = reorderedGroups.map((group) => ({
            ...group,
            pinned: Boolean(group.pinned),
            tabs: (group.tabs || []).map((tab) => ({
              ...tab,
              note: tab.note || '',
              pinned: Boolean(tab.pinned),
            })),
          }));
        }

        if (Array.isArray(reorderedUngroupedTabs)) {
          list.ungroupedTabs = reorderedUngroupedTabs.map((tab) => ({
            ...tab,
            note: tab.note || '',
            pinned: Boolean(tab.pinned),
          }));
        }
      }

      await saveState();
      
      // 如果更新的是暫存清單，更新 badge
      if (isStashList) {
        await updateStashBadge();
      }
      
      sendResponse({
        status: 'ok',
        lists,
        currentListId
      });
    }).catch((error) => {
      console.error('Failed to persist tabs order:', error);
      sendResponse({ status: 'error', message: '無法儲存排序' });
    });
    return true;
  }

  if (message?.type === 'add-tab-entry') {
    ensureState().then(() => {
      const { listId, tab, groupId } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const newTab = {
        id: generateListId(),
        title: tab.title || '未命名分頁',
        url: tab.url,
        pinned: Boolean(tab.pinned),
        note: tab.note || ''
      };

      // Find target group or add to ungrouped tabs
      if (groupId) {
        const targetGroup = findGroupInList(list, groupId);
        if (!targetGroup) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        targetGroup.tabs.push(newTab);
      } else {
        // Add to ungrouped tabs
        if (!list.ungroupedTabs) {
          list.ungroupedTabs = [];
        }
        list.ungroupedTabs.push(newTab);
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            lists,
            currentListId,
          })
        )
        .catch((error) => {
          console.error('Failed to persist new tab:', error);
          sendResponse({ status: 'error', message: '無法新增分頁' });
        });
    });
    return true;
  }

  if (message?.type === 'update-tab-note') {
    ensureState().then(() => {
      const { listId, url, note } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const found = findTabInList(list, url);
      if (!found) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      found.tab.note = note || '';

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist tab note:', error);
          sendResponse({ status: 'error', message: '無法更新備註' });
        });
    });
    return true;
  }

  if (message?.type === 'toggle-group-pin') {
    ensureState().then(() => {
      const { listId, groupId } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const group = findGroupInList(list, groupId);
      if (!group) {
        sendResponse({ status: 'error', message: 'Group not found' });
        return;
      }

      group.pinned = !group.pinned;

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group pin:', error);
          sendResponse({ status: 'error', message: '無法更新群組釘選' });
        });
    });
    return true;
  }

  if (message?.type === 'delete-group') {
    ensureState().then(() => {
      const { listId, groupId } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const groupIndex = list.groups?.findIndex((g) => g.id === groupId) ?? -1;
      if (groupIndex === -1) {
        sendResponse({ status: 'error', message: 'Group not found' });
        return;
      }

      list.groups.splice(groupIndex, 1);

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group delete:', error);
          sendResponse({ status: 'error', message: '無法刪除群組' });
        });
    });
    return true;
  }

  if (message?.type === 'update-group-name') {
    ensureState().then(() => {
      const { listId, groupId, newName } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const group = findGroupInList(list, groupId);
      if (!group) {
        sendResponse({ status: 'error', message: 'Group not found' });
        return;
      }

      group.name = newName.trim() || group.name;

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group name:', error);
          sendResponse({ status: 'error', message: '無法更新群組名稱' });
        });
    });
    return true;
  }

  if (message?.type === 'update-group-color') {
    ensureState().then(() => {
      const { listId, groupId, color } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const group = findGroupInList(list, groupId);
      if (!group) {
        sendResponse({ status: 'error', message: 'Group not found' });
        return;
      }

      group.color = color || group.color;

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group color:', error);
          sendResponse({ status: 'error', message: '無法更新群組顏色' });
        });
    });
    return true;
  }

  if (message?.type === 'create-group') {
    ensureState().then(() => {
      const { listId, name, color } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      // 確保 groups 和 ungroupedTabs 陣列存在
      if (!list.groups) {
        list.groups = [];
      }
      if (!list.ungroupedTabs) {
        list.ungroupedTabs = [];
      }

      // 創建新群組
      const newGroup = {
        id: generateListId(),
        chromeGroupId: null,
        name: name || '未命名',
        color: color || 'grey',
        tabs: [],
        pinned: false,
        _insertAfterUngroupedIndex: 0  // 設置為 0，讓群組顯示在最上方（第一個未分組分頁之前）
      };

      // 將新群組放在最上方（陣列最前面）
      list.groups.unshift(newGroup);

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists,
            group: newGroup
          })
        )
        .catch((error) => {
          console.error('Failed to create group:', error);
          sendResponse({ status: 'error', message: '無法建立群組' });
        });
    });
    return true;
  }

  if (message?.type === 'move-tab-to-group') {
    ensureState().then(() => {
      const { listId, tabUrl, targetGroupId } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const found = findTabInList(list, tabUrl);
      if (!found) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      // Remove from old location
      if (found.isUngrouped) {
        list.ungroupedTabs.splice(found.tabIndex, 1);
      } else {
        found.group.tabs.splice(found.tabIndex, 1);
      }

      // Add to new location
      if (targetGroupId === null || targetGroupId === undefined) {
        // Move to ungrouped
        if (!list.ungroupedTabs) {
          list.ungroupedTabs = [];
        }
        list.ungroupedTabs.push(found.tab);
      } else {
        // Move to group
        const targetGroup = findGroupInList(list, targetGroupId);
        if (!targetGroup) {
          sendResponse({ status: 'error', message: 'Target group not found' });
          return;
        }
        targetGroup.tabs.push(found.tab);
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist tab move:', error);
          sendResponse({ status: 'error', message: '無法移動分頁' });
        });
    });
    return true;
  }

  if (message?.type === 'mark-shared-info') {
    ensureState().then(() => {
      const { listId, sharedInfo } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      list.sharedInfo = sharedInfo || null;

      saveState()
        .then(() => sendResponse({ status: 'ok', list, allLists: lists }))
        .catch((error) => {
          console.error('Failed to persist shared info:', error);
          sendResponse({ status: 'error', message: '無法更新分享狀態' });
        });
    });
    return true;
  }

  // 取得暫存清單 ID
  if (message?.type === 'get-stash-list-id') {
    ensureState().then(() => {
      const stashList = ensureStashList();
      saveState().then(() => {
        sendResponse({ status: 'ok', stashListId: stashList.id, stashList });
      });
    });
    return true;
  }

  // 新增項目到暫存清單
  if (message?.type === 'add-to-stash') {
    ensureState().then(() => {
      const { tab } = message;
      
      if (!tab || !tab.url) {
        sendResponse({ status: 'error', message: '缺少必要的分頁資訊' });
        return;
      }

      const stashList = ensureStashList();
      
      // 檢查是否已存在相同 URL（避免重複）
      const existingIndex = stashList.tabs.findIndex((t) => t.url === tab.url);
      if (existingIndex !== -1) {
        // 如果已存在，更新標題（可能標題有變化）
        stashList.tabs[existingIndex].title = tab.title || stashList.tabs[existingIndex].title;
        saveState()
          .then(async () => {
            await updateStashBadge();
            sendResponse({
              status: 'ok',
              message: '已更新暫存清單中的項目',
              list: stashList,
              lists,
              currentListId
            });
          })
          .catch((error) => {
            console.error('Failed to persist update stash:', error);
            sendResponse({ status: 'error', message: '無法更新暫存清單' });
          });
        return;
      }

      // 新增新項目
      const newTab = {
        id: generateListId(),
        title: tab.title || '未命名分頁',
        url: tab.url,
        pinned: false,
        note: ''
      };

      stashList.tabs.push(newTab);

      saveState()
        .then(async () => {
          await updateStashBadge();
          sendResponse({
            status: 'ok',
            message: '已加入暫存清單',
            list: stashList,
            lists,
            currentListId
          });
        })
        .catch((error) => {
          console.error('Failed to persist add to stash:', error);
          sendResponse({ status: 'error', message: '無法加入暫存清單' });
        });
    });
    return true;
  }

  // 取得書籤樹結構
  if (message?.type === 'get-bookmarks-tree') {
    ensureState().then(async () => {
      try {
        const bookmarksTree = await chrome.bookmarks.getTree();
        sendResponse({ status: 'ok', bookmarksTree });
      } catch (error) {
        console.error('Failed to get bookmarks tree:', error);
        sendResponse({ status: 'error', message: '無法取得書籤資料' });
      }
    });
    return true;
  }

  // 取得特定書籤節點的子項目
  if (message?.type === 'get-bookmark-children') {
    ensureState().then(async () => {
      try {
        const { bookmarkId } = message;
        if (!bookmarkId) {
          sendResponse({ status: 'error', message: '缺少書籤 ID' });
          return;
        }
        
        const children = await chrome.bookmarks.getChildren(bookmarkId);
        sendResponse({ status: 'ok', children });
      } catch (error) {
        console.error('Failed to get bookmark children:', error);
        sendResponse({ status: 'error', message: '無法取得書籤子項目' });
      }
    });
    return true;
  }

  // 取得特定書籤節點
  if (message?.type === 'get-bookmark') {
    ensureState().then(async () => {
      try {
        const { bookmarkIds } = message;
        if (!bookmarkIds || !Array.isArray(bookmarkIds)) {
          sendResponse({ status: 'error', message: '缺少書籤 ID 陣列' });
          return;
        }
        
        const bookmarks = await chrome.bookmarks.get(bookmarkIds);
        sendResponse({ status: 'ok', bookmarks });
      } catch (error) {
        console.error('Failed to get bookmarks:', error);
        sendResponse({ status: 'error', message: '無法取得書籤資料' });
      }
    });
    return true;
  }

  // 移除重複項目
  if (message?.type === 'remove-duplicate-tabs') {
    ensureState().then(async () => {
      try {
        const { targetListId, action, duplicates } = message;
        
        if (!targetListId || !action || !Array.isArray(duplicates)) {
          sendResponse({ status: 'error', message: '缺少必要的參數' });
          return;
        }

        const targetList = lists.find((l) => l.id === targetListId);
        if (!targetList) {
          sendResponse({ status: 'error', message: '找不到目標清單' });
          return;
        }

        let removedCount = 0;
        const affectedLists = new Set([targetListId]);

        if (action === 'remove-from-target') {
          // 從目標清單移除重複項目
          // 需要從後往前移除，避免索引變化
          const indicesToRemove = duplicates
            .map(dup => dup.targetListIndex)
            .sort((a, b) => b - a); // 降序排列

          indicesToRemove.forEach(index => {
            if (index >= 0 && index < targetList.tabs.length) {
              targetList.tabs.splice(index, 1);
              removedCount++;
            }
          });
        } else if (action === 'remove-from-others') {
          // 從其他清單移除重複項目
          // 先收集每個清單要移除的索引，然後從後往前移除
          const listIndicesToRemove = new Map(); // Map<listId, Set<index>>
          
          duplicates.forEach(dup => {
            dup.otherLists.forEach(otherListInfo => {
              const listId = otherListInfo.listId;
              if (!listIndicesToRemove.has(listId)) {
                listIndicesToRemove.set(listId, new Set());
              }
              listIndicesToRemove.get(listId).add(otherListInfo.tabIndex);
            });
          });
          
          // 對每個清單，從後往前移除項目
          listIndicesToRemove.forEach((indicesSet, listId) => {
            const otherList = lists.find((l) => l.id === listId);
            if (!otherList || !otherList.tabs) return;
            
            // 將索引轉為陣列並降序排列
            const indices = Array.from(indicesSet)
              .filter(index => index >= 0 && index < otherList.tabs.length)
              .sort((a, b) => b - a);
            
            indices.forEach(index => {
              otherList.tabs.splice(index, 1);
              removedCount++;
            });
            
            if (indices.length > 0) {
              affectedLists.add(listId);
            }
          });
        } else {
          sendResponse({ status: 'error', message: '無效的操作類型' });
          return;
        }

        // 更新所有受影響的清單的狀態（確保資料格式正確）
        const affectedListIds = Array.from(affectedLists);
        for (const listId of affectedListIds) {
          const list = lists.find((l) => l.id === listId);
          if (list && list.tabs) {
            // 確保 tabs 格式正確
            list.tabs = list.tabs.map((tab) => ({
              ...tab,
              note: tab.note || '',
              pinned: Boolean(tab.pinned)
            }));
          }
        }

        // 如果更新的是暫存清單，更新 badge
        if (targetListId === STASH_LIST_ID) {
          await updateStashBadge();
        }

        await saveState();

        sendResponse({
          status: 'ok',
          removedCount,
          affectedLists: affectedListIds,
          lists,
          currentListId
        });
      } catch (error) {
        console.error('Failed to remove duplicate tabs:', error);
        sendResponse({ status: 'error', message: '無法移除重複項目' });
      }
    });
    return true;
  }

  // 從網頁開啟多個分頁
  if (message?.type === 'open-tabs-from-web') {
    // 使用 Promise 包裝整個處理流程，確保 sendResponse 能正確傳遞
    (async () => {
      let responseSent = false;
      const safeSendResponse = (response) => {
        if (!responseSent) {
          responseSent = true;
          sendResponse(response);
        }
      };

      try {
        await ensureState();
        
        const { urls, openInNewWindow } = message;
        
        console.log('[open-tabs-from-web] 收到請求:', { urlsCount: urls?.length, openInNewWindow });
        
        // 驗證 urls 參數
        if (!Array.isArray(urls) || urls.length === 0) {
          safeSendResponse({ status: 'error', error: '無效的 URL 陣列' });
          return;
        }

        // 驗證 URL 格式（基本檢查）
        const validUrls = urls.filter(url => {
          if (typeof url !== 'string' || !url.trim()) {
            return false;
          }
          // 基本 URL 格式檢查
          try {
            new URL(url);
            return true;
          } catch {
            return false;
          }
        });

        console.log('[open-tabs-from-web] 有效 URL 數量:', validUrls.length);

        if (validUrls.length === 0) {
          safeSendResponse({ status: 'error', error: '沒有有效的 URL' });
          return;
        }

        let openedCount = 0;

        if (openInNewWindow) {
          // 在新視窗開啟所有分頁
          chrome.windows.create({ url: validUrls }, (win) => {
            const err = chrome.runtime.lastError;
            if (err) {
              safeSendResponse({ status: 'error', error: `無法建立新視窗: ${err.message}` });
              return;
            }
            openedCount = validUrls.length;
            console.log('[open-tabs-from-web] 在新視窗開啟了', openedCount, '個分頁');
            safeSendResponse({ status: 'ok', count: openedCount });
          });
        } else {
          // 在目前視窗開啟分頁（背景分頁）
          try {
            const win = await new Promise((resolve, reject) => {
              chrome.windows.getCurrent({ populate: false }, (win) => {
                const err = chrome.runtime.lastError;
                if (err) {
                  reject(new Error(`無法取得目前視窗: ${err.message}`));
                  return;
                }
                resolve(win);
              });
            });

            console.log('[open-tabs-from-web] 開始逐個建立分頁，目標視窗 ID:', win.id);

            // 逐個建立分頁
            for (let i = 0; i < validUrls.length; i++) {
              const url = validUrls[i];
              console.log(`[open-tabs-from-web] 正在建立分頁 ${i + 1}/${validUrls.length}:`, url);
              
              await new Promise((tabResolve, tabReject) => {
                chrome.tabs.create({ windowId: win.id, url, active: false }, (tab) => {
                  const tabErr = chrome.runtime.lastError;
                  if (tabErr) {
                    console.error(`[open-tabs-from-web] 建立分頁失敗:`, tabErr);
                    tabReject(new Error(`無法建立分頁: ${tabErr.message}`));
                    return;
                  }
                  openedCount++;
                  console.log(`[open-tabs-from-web] 成功建立分頁 ${openedCount}/${validUrls.length}`);
                  tabResolve(tab);
                });
              });
            }
            
            console.log('[open-tabs-from-web] 所有分頁建立完成，共', openedCount, '個');
            safeSendResponse({ status: 'ok', count: openedCount });
          } catch (tabError) {
            console.error('[open-tabs-from-web] 發生錯誤:', tabError);
            safeSendResponse({ 
              status: 'error', 
              error: `開啟分頁時發生錯誤: ${tabError.message}`,
              count: openedCount // 回傳已成功開啟的數量
            });
          }
        }
      } catch (error) {
        console.error('[open-tabs-from-web] 處理請求時發生錯誤:', error);
        safeSendResponse({ status: 'error', error: `處理請求時發生錯誤: ${error.message}` });
      }
    })();
    
    return true; // 保持訊息通道開啟以支援非同步回應
  }
});

// 處理右鍵選單點擊事件
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'add-to-stash') {
    // 確保狀態已初始化
    ensureState().then(() => {
      const linkUrl = info.linkUrl;
      const linkText = info.linkText || info.selectionText || '';
      
      if (!linkUrl) {
        console.error('無法取得連結 URL');
        return;
      }

      // 使用現有的 add-to-stash 訊息處理邏輯
      const stashList = ensureStashList();
      
      // 檢查是否已存在相同 URL
      const existingIndex = stashList.tabs.findIndex((t) => t.url === linkUrl);
      if (existingIndex !== -1) {
        // 如果已存在，更新標題
        stashList.tabs[existingIndex].title = linkText || stashList.tabs[existingIndex].title;
        saveState()
          .then(async () => {
            await updateStashBadge();
          })
          .catch((error) => {
            console.error('Failed to persist update stash:', error);
          });
        return;
      }

      // 新增新項目
      const newTab = {
        id: generateListId(),
        title: linkText || '未命名連結',
        url: linkUrl,
        pinned: false,
        note: ''
      };

      stashList.tabs.push(newTab);

      saveState()
        .then(async () => {
          // 更新 badge 顯示暫存清單項目數量
          await updateStashBadge();
        })
        .catch((error) => {
          console.error('Failed to persist add to stash:', error);
        });
    });
  }
});
