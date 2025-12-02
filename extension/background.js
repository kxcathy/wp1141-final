import { loadState, persistState } from './storage.js';

let lists = [];
let currentListId = null;

// 暫存清單的特殊 ID
const STASH_LIST_ID = '__stash__';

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

const stateInitialization = loadState().then((state) => {
  lists =
    state.lists?.map((list) => ({
      ...list,
      sharedInfo: list.sharedInfo || null,
      tabs: (list.tabs || []).map((tab) => ({
        ...tab,
        note: tab.note || '',
        pinned: Boolean(tab.pinned)
      }))
    })) ?? [];
  currentListId = state.currentListId;
  
  // 確保暫存清單存在
  ensureStashList();
  
  // 儲存狀態以確保暫存清單被持久化
  return saveState();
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'create-new-list') {
    ensureState().then(() => {
      chrome.tabs.query({ currentWindow: true }, (tabs) => {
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
          tabs: tabs.map((tab) => ({
            id: tab.id,
            title: tab.title,
            url: tab.url,
            pinned: Boolean(tab.pinned),
            note: ''
          }))
        };

        lists.unshift(newList);
        currentListId = newList.id;

        saveState()
          .then(() => sendResponse({ status: 'ok', list: newList, allLists: lists }))
          .catch((error) => {
            console.error('Failed to persist state:', error);
            sendResponse({ status: 'error', message: '無法儲存資料' });
          });
      });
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

      const index = targetList.tabs.findIndex((tab) => tab.url === urlToDelete);
      if (index === -1) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      targetList.tabs.splice(index, 1);

      saveState()
        .then(() => sendResponse({ status: 'ok', list: targetList, allLists: lists }))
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

  if (message?.type === 'reorder-list-tabs') {
    ensureState().then(() => {
      const { listId, tabs: reorderedTabs } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      list.tabs = Array.isArray(reorderedTabs)
        ? reorderedTabs.map((tab) => ({
            ...tab,
            note: tab.note || '',
            pinned: Boolean(tab.pinned)
          }))
        : list.tabs;

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            lists,
            currentListId
          })
        )
        .catch((error) => {
          console.error('Failed to persist tabs order:', error);
          sendResponse({ status: 'error', message: '無法儲存排序' });
        });
    });
    return true;
  }

  if (message?.type === 'add-tab-entry') {
    ensureState().then(() => {
      const { listId, tab } = message;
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

      list.tabs.push(newTab);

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
      const { listId, index, note } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list || !Array.isArray(list.tabs) || index < 0 || index >= list.tabs.length) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      list.tabs[index].note = note || '';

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
          .then(() =>
            sendResponse({
              status: 'ok',
              message: '已更新暫存清單中的項目',
              list: stashList,
              lists,
              currentListId
            })
          )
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
        .then(() =>
          sendResponse({
            status: 'ok',
            message: '已加入暫存清單',
            list: stashList,
            lists,
            currentListId
          })
        )
        .catch((error) => {
          console.error('Failed to persist add to stash:', error);
          sendResponse({ status: 'error', message: '無法加入暫存清單' });
        });
    });
    return true;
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
        saveState().catch((error) => {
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
        .then(() => {
          // 可選：顯示通知給用戶
          chrome.notifications?.create({
            type: 'basic',
            iconUrl: chrome.runtime.getURL('icons/icon48.png'),
            title: 'Tab Organizer',
            message: '已加入暫存清單'
          }).catch(() => {
            // 如果 notifications permission 不存在，忽略錯誤
          });
        })
        .catch((error) => {
          console.error('Failed to persist add to stash:', error);
        });
    });
  }
});
