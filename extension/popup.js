const statusEl = document.getElementById('status');
const listEl = document.getElementById('tabList');
const captureButton = document.getElementById('captureButton');

let allLists = [];
let currentListId = null;
const collapsedLists = new Set(); // Track which lists are collapsed

function renderTabsForList(tabs = [], listId, isCurrentList = false) {
  const tabsContainer = document.createElement('ul');
  tabsContainer.className = 'tabs-container';
  
  if (!tabs.length) {
    const empty = document.createElement('li');
    empty.textContent = '目前沒有分頁。';
    tabsContainer.appendChild(empty);
    return tabsContainer;
  }

  tabs.forEach((tab, index) => {
    const item = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = `${index + 1}. ${tab.title || '未命名分頁'}`;
    
    const urlContainer = document.createElement('div');
    urlContainer.className = 'url-container';
    
    const url = document.createElement('small');
    url.textContent = tab.url || '';
    
    const copyButton = document.createElement('button');
    copyButton.className = 'copy-button';
    copyButton.setAttribute('aria-label', '複製網址');
    copyButton.textContent = '📋';
    copyButton.title = '複製網址';
    
    copyButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (tab.url) {
        try {
          await navigator.clipboard.writeText(tab.url);
          copyButton.textContent = '✓';
          copyButton.title = '已複製！';
          setTimeout(() => {
            copyButton.textContent = '📋';
            copyButton.title = '複製網址';
          }, 1500);
        } catch (error) {
          console.error('複製失敗:', error);
          copyButton.textContent = '✗';
          setTimeout(() => {
            copyButton.textContent = '📋';
          }, 1500);
        }
      }
    });
    
    urlContainer.appendChild(url);
    urlContainer.appendChild(copyButton);
    
    // Add delete button for all lists
    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-button';
    deleteButton.setAttribute('aria-label', '刪除分頁');
    deleteButton.textContent = '🗑️';
    deleteButton.title = '刪除分頁';
    
    deleteButton.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const response = await chrome.runtime.sendMessage({ 
          type: 'delete-tab', 
          url: tab.url,
          listId: listId
        });
        if (response?.status === 'ok') {
          await fetchAllLists();
          statusEl.textContent = '已刪除分頁';
        } else {
          statusEl.textContent = '刪除失敗';
        }
      } catch (error) {
        console.error('刪除失敗:', error);
        statusEl.textContent = '無法刪除分頁';
      }
    });
    
    urlContainer.appendChild(deleteButton);
    
    item.appendChild(title);
    item.appendChild(urlContainer);
    tabsContainer.appendChild(item);
  });
  
  return tabsContainer;
}

function createEditableListName(listId, currentName, isCurrentList) {
  const nameContainer = document.createElement('div');
  nameContainer.className = 'list-name-container';
  
  // Collapse/expand toggle button
  const toggleButton = document.createElement('button');
  toggleButton.className = 'collapse-button';
  toggleButton.setAttribute('aria-label', '收合/展開清單');
  const isCollapsed = collapsedLists.has(listId);
  toggleButton.textContent = isCollapsed ? '▶' : '▼';
  toggleButton.title = isCollapsed ? '展開清單' : '收合清單';
  
  toggleButton.addEventListener('click', (e) => {
    e.stopPropagation();
    // Find the tabs container for this list
    const listSection = toggleButton.closest('.list-section');
    const tabsContainer = listSection?.querySelector('.tabs-container');
    
    if (collapsedLists.has(listId)) {
      collapsedLists.delete(listId);
      toggleButton.textContent = '▼';
      toggleButton.title = '收合清單';
      if (tabsContainer) tabsContainer.style.display = '';
    } else {
      collapsedLists.add(listId);
      toggleButton.textContent = '▶';
      toggleButton.title = '展開清單';
      if (tabsContainer) tabsContainer.style.display = 'none';
    }
  });
  
  const nameDisplay = document.createElement('h3');
  nameDisplay.className = 'list-name';
  nameDisplay.textContent = currentName;
  nameDisplay.contentEditable = false;
  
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
          statusEl.textContent = '已更新清單名稱';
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
  
  nameContainer.appendChild(toggleButton);
  nameContainer.appendChild(nameDisplay);
  return nameContainer;
}

function renderAllLists() {
  listEl.innerHTML = '';
  
  if (allLists.length === 0) {
    const empty = document.createElement('li');
    empty.textContent = '目前沒有已整理的分頁。點擊「建立新清單」開始。';
    listEl.appendChild(empty);
    return;
  }
  
  allLists.forEach((list, index) => {
    const isCurrentList = list.id === currentListId;
    const listSection = document.createElement('li');
    listSection.className = `list-section ${isCurrentList ? 'current-list' : 'previous-list'}`;
    
    const nameContainer = createEditableListName(list.id, list.name, isCurrentList);
    listSection.appendChild(nameContainer);
    
    const tabsContainer = renderTabsForList(list.tabs, list.id, isCurrentList);
    const isCollapsed = collapsedLists.has(list.id);
    if (isCollapsed) {
      tabsContainer.style.display = 'none';
    }
    listSection.appendChild(tabsContainer);
    
    listEl.appendChild(listSection);
  });
}

async function createNewList() {
  captureButton.disabled = true;
  statusEl.textContent = '建立中…';
  try {
    const response = await chrome.runtime.sendMessage({ type: 'create-new-list' });
    if (response?.status === 'ok') {
      allLists = response.allLists;
      currentListId = response.list.id;
      renderAllLists();
      statusEl.textContent = `已建立新清單：${response.list.name}`;
    } else {
      statusEl.textContent = '建立失敗';
    }
  } catch (error) {
    console.error(error);
    statusEl.textContent = '無法與背景服務連線';
  } finally {
    captureButton.disabled = false;
  }
}

async function fetchAllLists() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-all-lists' });
    if (response?.status === 'ok') {
      allLists = response.lists;
      currentListId = response.currentListId;
      renderAllLists();
      if (allLists.length > 0) {
        statusEl.textContent = '';
      }
    }
  } catch (error) {
    console.error(error);
  }
}

captureButton?.addEventListener('click', createNewList);

document.addEventListener('DOMContentLoaded', () => {
  fetchAllLists();
});
