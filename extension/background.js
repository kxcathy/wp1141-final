let lists = [];
let currentListId = null;

function generateListId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function getCurrentList() {
  if (!currentListId) return null;
  return lists.find(list => list.id === currentListId);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'create-new-list') {
    chrome.tabs.query({ currentWindow: true }, (tabs) => {
      const newList = {
        id: generateListId(),
        name: `新清單 ${new Date().toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}`,
        createdAt: Date.now(),
        tabs: tabs.map((tab) => ({
          id: tab.id,
          title: tab.title,
          url: tab.url,
          pinned: Boolean(tab.pinned)
        }))
      };
      
      lists.unshift(newList); // Add to beginning
      currentListId = newList.id;
      
      sendResponse({ status: 'ok', list: newList, allLists: lists });
    });
    return true;
  }

  if (message?.type === 'get-all-lists') {
    sendResponse({ status: 'ok', lists: lists, currentListId: currentListId });
  }

  if (message?.type === 'delete-tab') {
    const { url: urlToDelete, listId } = message;
    const targetList = listId 
      ? lists.find(l => l.id === listId)
      : getCurrentList();
    
    if (targetList) {
      const index = targetList.tabs.findIndex(tab => tab.url === urlToDelete);
      if (index !== -1) {
        targetList.tabs.splice(index, 1);
        sendResponse({ status: 'ok', list: targetList, allLists: lists });
      } else {
        sendResponse({ status: 'error', message: 'Tab not found' });
      }
    } else {
      sendResponse({ status: 'error', message: 'List not found' });
    }
  }

  if (message?.type === 'update-list-name') {
    const { listId, newName } = message;
    const list = lists.find(l => l.id === listId);
    
    if (list) {
      list.name = newName.trim() || list.name;
      sendResponse({ status: 'ok', list: list, allLists: lists });
    } else {
      sendResponse({ status: 'error', message: 'List not found' });
    }
  }
});
