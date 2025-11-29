import { loadState, persistState } from './storage.js';

let lists = [];
let currentListId = null;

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
});

const ensureState = () => stateInitialization;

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
});
