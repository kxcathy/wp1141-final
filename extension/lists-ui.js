const statusEl = document.getElementById('status');
const listEl = document.getElementById('tabList');
const captureButton = document.getElementById('captureButton');
let allLists = [];
let currentListId = null;
const collapsedLists = new Set(); // Track which lists are collapsed
const viewMode = document.body?.dataset?.view || 'popup';
const isPageView = viewMode === 'page';
const openFullPageButton = document.getElementById('openFullPageButton');
const getShareApiUrl = () =>
  (typeof window !== 'undefined' && window.SHARE_API_URL) || 'http://localhost:3000/api/lists';
const sharePendingMap = new Map();
const activeDropdowns = new Set();
let dragState = null;
let dragSourceElement = null;
let currentDropTarget = null;
let activeAddForm = null;
let activeAddFormSection = null;
let captureMode = 'close'; // 'close' | 'keep'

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

// 檢測清單中的重複項目
function findDuplicateTabs(targetListId) {
  const targetList = allLists.find((l) => l.id === targetListId);
  
  if (!targetList || !targetList.tabs || targetList.tabs.length === 0) {
    return {
      duplicates: [],
      totalCount: 0
    };
  }

  const duplicates = [];
  const targetTabs = targetList.tabs || [];

  // 遍歷目標清單的每個分頁
  targetTabs.forEach((targetTab, targetIndex) => {
    if (!targetTab.url) return;

    const normalizedTargetUrl = normalizeUrl(targetTab.url);
    const otherListsWithDuplicate = [];

    // 檢查其他所有清單
    allLists.forEach((otherList) => {
      // 跳過目標清單本身
      if (otherList.id === targetListId) return;

      if (!otherList.tabs || otherList.tabs.length === 0) return;

      // 檢查其他清單中是否有相同 URL 的分頁
      otherList.tabs.forEach((otherTab, otherIndex) => {
        if (!otherTab.url) return;

        const normalizedOtherUrl = normalizeUrl(otherTab.url);

        if (normalizedTargetUrl === normalizedOtherUrl) {
          otherListsWithDuplicate.push({
            listId: otherList.id,
            listName: otherList.name || '未命名清單',
            tabIndex: otherIndex,
            tab: otherTab
          });
        }
      });
    });

    // 如果找到重複項目，記錄下來
    if (otherListsWithDuplicate.length > 0) {
      duplicates.push({
        tab: targetTab,
        targetListIndex: targetIndex,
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

if (isPageView) {
  document.addEventListener('dragend', () => {
    clearDragVisuals();
  });
}

document.addEventListener('click', (event) => {
  if (!event.target.closest('.open-list-control')) {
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

  // Move existing button into wrapper
  const parent = captureButton.parentElement;
  if (parent) {
    parent.insertBefore(wrapper, captureButton);
  }
  wrapper.appendChild(captureButton);

  // Build integrated label + mode display inside main button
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

function handleDragStart(event, listId, index) {
  const target = event.currentTarget;
  dragState = { listId, index };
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
      statusEl.textContent = '已移動分頁';
    } catch (error) {
      console.error('移動分頁失敗:', error);
      statusEl.textContent = '無法移動分頁';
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
    statusEl.textContent = '無法更新分頁排序';
  }
}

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

function autoScrollDuringDrag(event) {
  const { clientY } = event;
  const distanceFromTop = clientY;
  const distanceFromBottom = window.innerHeight - clientY;
  const THRESHOLD = 60;
  const SPEED = 18;
  if (distanceFromTop < THRESHOLD) {
    window.scrollBy(0, -SPEED);
  } else if (distanceFromBottom < THRESHOLD) {
    window.scrollBy(0, SPEED);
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

function createNoteRow(listId, index, tab) {
  const container = document.createElement('div');
  container.className = 'note-row';

  const noteButton = document.createElement('button');
  noteButton.type = 'button';
  noteButton.className = 'note-button';
  noteButton.textContent = '備註';

  const noteText = document.createElement('div');
  noteText.className = 'tab-note';
  noteText.textContent = tab.note || '';

  if (!tab.note) {
    noteText.classList.add('tab-note--empty');
  }

  noteButton.addEventListener('click', (event) => {
    event.stopPropagation();
    showNoteEditor(listId, index, tab, noteText);
  });

  container.appendChild(noteButton);
  container.appendChild(noteText);
  return container;
}

function showNoteEditor(listId, index, tab, noteTextEl) {
  const existing = document.querySelector('.note-editor');
  if (existing) existing.remove();

  const editor = document.createElement('div');
  editor.className = 'note-editor';

  const textarea = document.createElement('textarea');
  textarea.rows = 3;
  textarea.className = 'note-editor-input';
  textarea.value = tab.note || '';

  const actions = document.createElement('div');
  actions.className = 'note-editor-actions';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'note-editor-confirm';
  confirmBtn.textContent = '確定';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'note-editor-cancel';
  cancelBtn.textContent = '取消';

  confirmBtn.addEventListener('click', async () => {
    const newNote = textarea.value.trim();
    try {
      await updateTabNote(listId, index, newNote);
      noteTextEl.textContent = newNote;
      if (newNote) {
        noteTextEl.classList.remove('tab-note--empty');
      } else {
        noteTextEl.classList.add('tab-note--empty');
      }
      editor.remove();
    } catch (error) {
      console.error('更新備註失敗:', error);
      statusEl.textContent = '無法更新備註';
    }
  });

  cancelBtn.addEventListener('click', () => editor.remove());

  actions.appendChild(confirmBtn);
  actions.appendChild(cancelBtn);
  editor.appendChild(textarea);
  editor.appendChild(actions);

  document.body.appendChild(editor);
  textarea.focus();
}

async function updateTabNote(listId, index, note) {
  const response = await chrome.runtime.sendMessage({
    type: 'update-tab-note',
    listId,
    index,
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
    return Math.min(num, 999); // reasonable cap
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
  copyButton.className = 'share-copy-button';
  copyButton.textContent = '複製';
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(sharedInfo.shareUrl);
      copyButton.textContent = '已複製';
      setTimeout(() => {
        copyButton.textContent = '複製';
      }, 1500);
    } catch {
      copyButton.textContent = '複製失敗';
    }
  });
  linkWrapper.appendChild(copyButton);

  const meta = document.createElement('div');
  meta.className = 'share-info-meta';
  const parts = [];
  if (sharedInfo.customId) {
    parts.push(`自訂 ID：${sharedInfo.customId}`);
  }
  if (sharedInfo.publishedAt) {
    parts.push(`發布時間：${formatDate(sharedInfo.publishedAt)}`);
  }
  if (sharedInfo.expireTime) {
    parts.push(`到期：${formatDate(sharedInfo.expireTime)}`);
  }
  meta.textContent = parts.join('｜');

  infoText.appendChild(linkWrapper);
  if (parts.length > 0) {
    infoText.appendChild(meta);
  }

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

  const websiteList = list.tabs
    .filter((tab) => tab.url)
    .map((tab) => ({
      title: tab.title || '未命名分頁',
      url: tab.url,
      note: tab.note || '', // 包含備註
    }));

  if (!websiteList.length) {
    setShareStatusEl(resultEl, '清單內沒有有效的分頁', true);
    return;
  }

  if (button) button.disabled = true;
  setShareStatusEl(resultEl, '更新中…');

  try {
    const response = await fetch(`${getShareApiUrl()}/${list.sharedInfo.randomId}/update`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ websiteList, name: list.name || '分享清單' }),
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result?.error || '更新失敗');
    }

    setShareStatusEl(resultEl, '清單已更新');
  } catch (error) {
    const message = error instanceof Error ? error.message : '更新失敗';
    setShareStatusEl(resultEl, message, true);
  } finally {
    if (button) button.disabled = false;
    renderShareInfo(resultEl, list.sharedInfo);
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

function renderTabsForList(list, isCurrentList = false) {
  const tabs = list.tabs || [];
  const listId = list.id;
  const tabsContainer = document.createElement('ul');
  tabsContainer.className = 'tabs-container';
  tabsContainer.dataset.listId = listId; // 標記清單 ID，方便跨清單拖曳
  
  // 為 tabs-container 添加拖曳處理，支援跨清單拖曳（包括空清單）
  if (isPageView) {
    tabsContainer.addEventListener('dragover', handleDragOver);
    tabsContainer.addEventListener('dragenter', (event) => {
      event.preventDefault();
      if (dragState && dragState.listId !== listId) {
        tabsContainer.classList.add('drag-over-container');
      }
    });
    tabsContainer.addEventListener('dragleave', (event) => {
      // 只有當離開整個容器時才移除樣式
      if (!tabsContainer.contains(event.relatedTarget)) {
        tabsContainer.classList.remove('drag-over-container');
      }
    });
    tabsContainer.addEventListener('drop', async (event) => {
      event.preventDefault();
      tabsContainer.classList.remove('drag-over-container');
      
      if (!dragState || dragState.listId === listId) {
        clearDragVisuals();
        return;
      }

      // 跨清單拖曳到空清單
      const sourceList = allLists.find((l) => l.id === dragState.listId);
      if (!sourceList || !sourceList.tabs || dragState.index < 0 || dragState.index >= sourceList.tabs.length) {
        clearDragVisuals();
        return;
      }

      const movedTab = sourceList.tabs[dragState.index];
      sourceList.tabs.splice(dragState.index, 1);
      if (!list.tabs) {
        list.tabs = [];
      }
      list.tabs.push(movedTab);

      clearDragVisuals();

      try {
        await persistTabsOrder(dragState.listId, sourceList.tabs);
        await persistTabsOrder(listId, list.tabs);
        await fetchAllLists();
        statusEl.textContent = '已移動分頁';
      } catch (error) {
        console.error('移動分頁失敗:', error);
        statusEl.textContent = '無法移動分頁';
      }
    });
  }
  
  if (!tabs.length) {
    const empty = document.createElement('li');
    empty.textContent = '目前沒有分頁。';
    tabsContainer.appendChild(empty);
    return tabsContainer;
  }

  tabs.forEach((tab, index) => {
    const item = document.createElement('li');
    if (isPageView) {
      item.draggable = true;
      item.dataset.index = index;
      item.dataset.listId = listId; // 標記清單 ID
      item.addEventListener('dragstart', (event) => handleDragStart(event, listId, index));
      item.addEventListener('dragend', () => clearDragVisuals());
      item.addEventListener('dragover', handleDragOver);
      item.addEventListener('dragenter', handleDragEnter);
      item.addEventListener('drop', (event) => handleDrop(event, list));
    }
    const titleRow = document.createElement('div');
    titleRow.className = 'tab-title-row';

    if (isPageView) {
      const pinButton = document.createElement('button');
      pinButton.type = 'button';
      pinButton.className = 'pin-button';
      pinButton.setAttribute('aria-label', '釘選分頁');
      pinButton.textContent = '📌';
      if (tab.pinned) {
        pinButton.classList.add('pin-button--active');
      }
      pinButton.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await togglePinForTab(listId, index, !tab.pinned);
        } catch (error) {
          console.error('更新釘選狀態失敗:', error);
          statusEl.textContent = '無法更新釘選狀態';
        }
      });
      titleRow.appendChild(pinButton);
    }

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = `${index + 1}. ${tab.title || '未命名分頁'}`;
    titleRow.appendChild(title);
    
    const urlContainer = document.createElement('div');
    urlContainer.className = 'url-container';
    
    const urlLink = document.createElement('a');
    urlLink.className = 'tab-url';
    urlLink.href = tab.url || '#';
    urlLink.target = '_blank';
    urlLink.rel = 'noreferrer';
    urlLink.textContent = tab.url || '';
    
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
    
    urlContainer.appendChild(urlLink);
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
    
    item.appendChild(titleRow);
    item.appendChild(urlContainer);

    if (isPageView) {
      const noteRow = createNoteRow(listId, index, tab);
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
  
  const panel = document.createElement('div');
  panel.className = 'share-controls';
  const statusEl = document.createElement('div');
  statusEl.className = 'share-status';
  statusEl.dataset.listId = list.id;

  const shareIsActive = hasActiveShare(list.sharedInfo);

  if (shareIsActive) {
    renderShareInfo(statusEl, list.sharedInfo);

  const actionRow = document.createElement('div');
  actionRow.className = 'share-actions share-actions--info';
    const rightCol = document.createElement('div');
    rightCol.className = 'secondary-actions secondary-actions--stack';

    const updateBtn = document.createElement('button');
    updateBtn.type = 'button';
    updateBtn.textContent = '更新內容';
    updateBtn.addEventListener('click', () => {
      updateSharedList(list.id, statusEl, updateBtn);
    });

    rightCol.appendChild(updateBtn);
    rightCol.appendChild(createCustomIdEditor(list));
    actionRow.appendChild(rightCol);
    panel.appendChild(statusEl);
    panel.appendChild(actionRow);
    return panel;
  }

  const durationField = document.createElement('div');
  durationField.className = 'share-field duration-group';
  const durationLabel = document.createElement('label');
  durationLabel.textContent = '有效期限';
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

  const durationHint = document.createElement('small');
  durationHint.textContent = '至少輸入一項數字即可，預設為七天';

  durationField.appendChild(durationInputsWrap);
  durationField.appendChild(durationHint);

  const customField = document.createElement('div');
  customField.className = 'share-field';
  const customLabel = document.createElement('label');
  customLabel.textContent = '自訂 ID（可選）';
  const customInput = document.createElement('input');
  customInput.type = 'text';
  customInput.placeholder = '例如：my-list';
  const customHint = document.createElement('small');
  customHint.textContent = '僅可包含字母、數字、連字號(-)、底線(_)';
  customField.appendChild(customLabel);
  customField.appendChild(customInput);
  customField.appendChild(customHint);

  const publishBtn = document.createElement('button');
  publishBtn.type = 'button';
  publishBtn.textContent = '發布清單';
  publishBtn.addEventListener('click', () => {
    const customDuration = parseDurationInputs(dayInput.value, hourInput.value, minuteInput.value);
    const customId = customInput.value.trim();
    const statusTarget = statusElFor(list.id);

    if (!customDuration.valid) {
      setShareStatusEl(statusTarget, '請輸入有效的天/小時/分鐘數，至少一個需要大於 0', true);
      return;
    }

    publishListFor(
      list.id,
      {
        expireDuration: customDuration.durationText,
        customId,
      },
      statusTarget,
      publishBtn
    );
  });

  const actionRow = document.createElement('div');
  actionRow.className = 'share-actions';
  const primaryActions = document.createElement('div');
  primaryActions.className = 'primary-actions';
  primaryActions.appendChild(customField);
  const secondaryActions = document.createElement('div');
  secondaryActions.className = 'secondary-actions';
  secondaryActions.appendChild(publishBtn);
  actionRow.appendChild(primaryActions);
  actionRow.appendChild(secondaryActions);

  panel.appendChild(durationField);
  panel.appendChild(actionRow);
  if (list.sharedInfo && list.sharedInfo.expireTime && list.sharedInfo.expireTime <= Date.now()) {
    setShareStatusEl(statusEl, '上次分享已過期，請重新發布');
  }
  panel.appendChild(statusEl);
  return panel;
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

// 建立「移除重複項目」按鈕
function createRemoveDuplicatesButton(list, listSection) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'remove-duplicates-button';
  button.textContent = '移除重複項目';
  button.title = '檢查並移除與其他清單重複的分頁';
  
  button.addEventListener('click', async (event) => {
    event.stopPropagation();
    
    // 檢查重複項目
    const result = findDuplicateTabs(list.id);
    
    if (result.totalCount === 0) {
      statusEl.textContent = '沒有重複項目';
      return;
    }
    
    // 顯示確認彈出視窗
    showDuplicateRemovalModal(result, list.id);
  });
  
  return button;
}

// 建立「合併清單」按鈕
function createMergeListButton(list, listSection) {
  // 暫存清單不顯示合併按鈕
  if (isStashList(list)) {
    return document.createElement('div'); // 返回空元素以保持佈局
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
    statusEl.textContent = '找不到來源清單';
    return;
  }

  // 檢查來源清單是否有分頁
  if (!sourceList.tabs || sourceList.tabs.length === 0) {
    statusEl.textContent = '來源清單為空，無法合併';
    return;
  }

  // 過濾出可合併的清單（排除暫存清單和來源清單本身）
  const availableLists = allLists.filter((list) => {
    return !isStashList(list) && list.id !== sourceListId;
  });

  if (availableLists.length === 0) {
    statusEl.textContent = '沒有可合併的清單';
    return;
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  
  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'merge-list-modal';
  
  // 標題
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '選擇要合併的清單';
  modal.appendChild(title);
  
  // 說明文字
  const description = document.createElement('div');
  description.className = 'modal-description';
  description.textContent = `將「${sourceList.name || '未命名清單'}」與以下清單合併：`;
  modal.appendChild(description);
  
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
      statusEl.textContent = '請先選擇要合併的清單';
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
      statusEl.textContent = '請先選擇要合併的清單';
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
    const tabCount = list.tabs ? list.tabs.length : 0;
    listInfo.textContent = `${tabCount} 個分頁`;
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
    statusEl.textContent = '找不到清單';
    return;
  }
  
  statusEl.textContent = '合併中...';
  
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
      
      statusEl.textContent = successMessage;
      
      // 重新渲染所有清單
      await fetchAllLists(false);
    } else {
      throw new Error(response?.message || '合併失敗');
    }
  } catch (error) {
    console.error('合併清單失敗:', error);
    statusEl.textContent = error instanceof Error ? error.message : '無法合併清單';
  }
}

// 顯示重複項目移除確認彈出視窗
function showDuplicateRemovalModal(duplicateResult, targetListId) {
  // 如果已經有彈出視窗，先移除
  const existingModal = document.querySelector('.duplicate-removal-modal');
  if (existingModal) {
    existingModal.remove();
  }

  // 建立遮罩層
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  
  // 建立彈出視窗
  const modal = document.createElement('div');
  modal.className = 'duplicate-removal-modal';
  
  // 標題
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '發現重複項目';
  modal.appendChild(title);
  
  // 統計資訊
  const stats = document.createElement('div');
  stats.className = 'modal-stats';
  stats.textContent = `找到 ${duplicateResult.totalCount} 個重複項目`;
  modal.appendChild(stats);
  
  // 重複項目列表容器
  const duplicatesList = document.createElement('div');
  duplicatesList.className = 'duplicates-list';
  
  // 顯示每個重複項目
  duplicateResult.duplicates.forEach((dup, index) => {
    const item = document.createElement('div');
    item.className = 'duplicate-item';
    
    const tabTitle = document.createElement('div');
    tabTitle.className = 'duplicate-tab-title';
    tabTitle.textContent = `${index + 1}. ${dup.tab.title || '未命名分頁'}`;
    item.appendChild(tabTitle);
    
    const tabUrl = document.createElement('div');
    tabUrl.className = 'duplicate-tab-url';
    tabUrl.textContent = dup.tab.url;
    item.appendChild(tabUrl);
    
    const otherListsInfo = document.createElement('div');
    otherListsInfo.className = 'duplicate-other-lists';
    const listsText = dup.otherLists.map(l => l.listName).join('、');
    otherListsInfo.textContent = `出現在：${listsText}`;
    item.appendChild(otherListsInfo);
    
    duplicatesList.appendChild(item);
  });
  
  modal.appendChild(duplicatesList);
  
  // 操作按鈕容器
  const actions = document.createElement('div');
  actions.className = 'modal-actions';
  
  const removeFromTargetButton = document.createElement('button');
  removeFromTargetButton.type = 'button';
  removeFromTargetButton.className = 'modal-button modal-button-primary';
  removeFromTargetButton.textContent = '對此清單移除';
  removeFromTargetButton.addEventListener('click', async () => {
    await handleRemoveDuplicates(targetListId, 'remove-from-target', duplicateResult.duplicates);
    closeModal();
  });
  
  const removeFromOthersButton = document.createElement('button');
  removeFromOthersButton.type = 'button';
  removeFromOthersButton.className = 'modal-button modal-button-secondary';
  removeFromOthersButton.textContent = '對其他清單移除';
  removeFromOthersButton.addEventListener('click', async () => {
    await handleRemoveDuplicates(targetListId, 'remove-from-others', duplicateResult.duplicates);
    closeModal();
  });
  
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'modal-button modal-button-cancel';
  cancelButton.textContent = '取消';
  cancelButton.addEventListener('click', () => {
    closeModal();
  });
  
  actions.appendChild(removeFromTargetButton);
  actions.appendChild(removeFromOthersButton);
  actions.appendChild(cancelButton);
  modal.appendChild(actions);
  
  // 關閉彈出視窗的函數
  const closeModal = () => {
    overlay.remove();
    modal.remove();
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
      document.removeEventListener('keydown', handleEscKey);
    }
  };
  document.addEventListener('keydown', handleEscKey);
  
  // 添加到頁面
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  
  // 聚焦到第一個按鈕
  removeFromTargetButton.focus();
}

// 處理移除重複項目的邏輯
async function handleRemoveDuplicates(targetListId, action, duplicates) {
  if (!duplicates || duplicates.length === 0) {
    statusEl.textContent = '沒有可移除的項目';
    return;
  }

  statusEl.textContent = '處理中...';

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'remove-duplicate-tabs',
      targetListId,
      action,
      duplicates
    });

    if (response?.status === 'ok') {
      const removedCount = response.removedCount || 0;
      
      // 根據操作類型顯示不同的結果訊息
      let resultMessage = '';
      if (action === 'remove-from-target') {
        resultMessage = `已從此清單移除 ${removedCount} 個項目`;
      } else {
        resultMessage = `已從其他清單移除 ${removedCount} 個項目`;
      }
      
      statusEl.textContent = resultMessage;
      
      // 更新清單資料
      if (response.lists) {
        allLists = response.lists;
        if (response.currentListId !== undefined) {
          currentListId = response.currentListId;
        }
      }
      
      // 重新渲染所有清單，但不清除狀態訊息（保留成功訊息）
      await fetchAllLists(false);
    } else {
      throw new Error(response?.message || '移除失敗');
    }
  } catch (error) {
    console.error('移除重複項目失敗:', error);
    statusEl.textContent = '無法移除重複項目';
  }
}

/**
 * 檢查清單是否被分享
 */
function isListShared(listId) {
  const list = allLists.find((l) => l.id === listId);
  return list?.sharedInfo?.randomId ? true : false;
}

/**
 * 刪除資料庫中的分享清單
 */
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

/**
 * 顯示第二層確認視窗（詢問是否刪除被分享的版本）
 */
function showDeleteSharedConfirmation(listSection, listId, randomId, onConfirm, onCancel) {
  // 移除第一層確認視窗
  const firstConfirmation = listSection.querySelector('.delete-confirmation');
  if (firstConfirmation) {
    firstConfirmation.remove();
  }

  // 如果已經有第二層確認視窗，不重複顯示
  if (listSection.querySelector('.delete-shared-confirmation')) return;

  const confirmation = document.createElement('div');
  confirmation.className = 'delete-confirmation delete-shared-confirmation';

  const prompt = document.createElement('p');
  prompt.textContent = '此清單已被分享，是否要刪除被分享的版本？刪除後其他人將無法再存取此分享清單。';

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

  yesBtn.addEventListener('click', async () => {
    confirmation.remove();
    await onConfirm(listId, randomId);
  });

  noBtn.addEventListener('click', async () => {
    confirmation.remove();
    await onCancel(listId);
  });

  actions.appendChild(yesBtn);
  actions.appendChild(noBtn);
  confirmation.appendChild(prompt);
  confirmation.appendChild(actions);
  listSection.appendChild(confirmation);
}

/**
 * 執行本地清單刪除
 */
async function deleteLocalList(listId) {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'delete-list', listId });
    if (response?.status === 'ok') {
      statusEl.textContent = '已刪除清單';
      await fetchAllLists();
    } else {
      statusEl.textContent = response?.message || '刪除失敗';
    }
  } catch (error) {
    console.error('刪除清單失敗:', error);
    statusEl.textContent = '無法刪除清單';
  }
}

/**
 * 執行完整的清單刪除流程
 */
async function executeListDeletion(listId, listSection) {
  // 檢查清單是否被分享
  if (!isListShared(listId)) {
    // 沒有分享，直接刪除本地紀錄
    await deleteLocalList(listId);
    return;
  }

  // 有分享，取得 randomId
  const list = allLists.find((l) => l.id === listId);
  const randomId = list?.sharedInfo?.randomId;

  if (!randomId) {
    // 沒有 randomId，直接刪除本地紀錄
    await deleteLocalList(listId);
    return;
  }

  // 如果沒有傳入 listSection，嘗試找到它
  if (!listSection) {
    // 嘗試通過 list name 找到對應的 listSection
    const listNameEl = Array.from(document.querySelectorAll('.list-name')).find(
      (el) => {
        const section = el.closest('.list-section');
        if (!section) return false;
        // 檢查這個 section 是否包含刪除按鈕，且按鈕的點擊事件會觸發這個 listId
        const deleteBtn = section.querySelector('.list-delete-button');
        return deleteBtn && section;
      }
    );
    listSection = listNameEl?.closest('.list-section') || null;
  }

  if (!listSection) {
    // 找不到對應的 listSection，直接執行刪除流程（使用 confirm 作為備選）
    const shouldDeleteShared = confirm(
      '此清單已被分享，是否要刪除被分享的版本？刪除後其他人將無法再存取此分享清單。'
    );
    if (shouldDeleteShared) {
      await handleDeleteWithSharedList(listId, randomId);
    } else {
      await handleDeleteWithoutSharedList(listId);
    }
    return;
  }

  // 顯示第二層確認視窗
  showDeleteSharedConfirmation(
    listSection,
    listId,
    randomId,
    handleDeleteWithSharedList, // 用戶點擊「是」
    handleDeleteWithoutSharedList // 用戶點擊「否」
  );
}

/**
 * 處理刪除分享版本的流程（用戶點擊「是」）
 */
async function handleDeleteWithSharedList(listId, randomId) {
  // 先刪除資料庫中的分享清單
  statusEl.textContent = '正在刪除分享清單…';
  const deleteResult = await deleteSharedListFromDatabase(randomId);

  if (!deleteResult.success) {
    // 刪除失敗，詢問用戶是否仍要刪除本地紀錄
    const shouldContinue = confirm(
      `無法刪除分享清單：${deleteResult.error}\n\n是否仍要刪除本地清單？`
    );
    if (!shouldContinue) {
      statusEl.textContent = '已取消刪除';
      return;
    }
  } else {
    statusEl.textContent = `已刪除分享清單（${deleteResult.deletedCount} 個版本）`;
  }

  // 刪除本地紀錄
  await deleteLocalList(listId);
}

/**
 * 處理不刪除分享版本的流程（用戶點擊「否」）
 */
async function handleDeleteWithoutSharedList(listId) {
  // 只刪除本地紀錄，保留資料庫中的分享清單
  await deleteLocalList(listId);
}

function showDeleteConfirmation(listSection, listId) {
  if (listSection.querySelector('.delete-confirmation')) return;
  const confirmation = document.createElement('div');
  confirmation.className = 'delete-confirmation';

  const prompt = document.createElement('p');
  prompt.textContent = '確定要刪除此清單？此操作將移除所有分頁資料。';

  const actions = document.createElement('div');
  actions.className = 'delete-confirmation-actions';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'confirm-delete-button';
  confirmBtn.textContent = '確定';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'cancel-delete-button';
  cancelBtn.textContent = '取消';

  confirmBtn.addEventListener('click', async () => {
    confirmation.remove();
    await executeListDeletion(listId, listSection);
  });
  cancelBtn.addEventListener('click', () => confirmation.remove());

  actions.appendChild(confirmBtn);
  actions.appendChild(cancelBtn);
  confirmation.appendChild(prompt);
  confirmation.appendChild(actions);
  listSection.appendChild(confirmation);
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

async function openListByMode(list, mode) {
  const urls = list.tabs
    .filter((tab) => tab.url)
    .map((tab) => tab.url)
    .filter(Boolean);

  if (!urls.length) {
    statusEl.textContent = '清單內沒有有效的分頁';
    return;
  }

  try {
    statusEl.textContent = '正在開啟清單…';
    if (mode === 'current') {
      await appendUrlsToCurrentWindow(urls);
      statusEl.textContent = '已將清單加入目前視窗';
    } else {
      await openUrlsInNewWindow(urls);
      statusEl.textContent = '已在新視窗開啟清單';
    }
  } catch (error) {
    console.error('開啟清單失敗:', error);
    statusEl.textContent = '無法開啟清單';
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

function statusElFor(listId) {
  return listEl.querySelector(`.share-status[data-list-id="${listId}"]`);
}

function setShareStatusEl(resultEl, message, isError = false) {
  if (!resultEl) return;
  resultEl.innerHTML = '';
  resultEl.textContent = message;
  resultEl.style.color = isError ? '#dc2626' : '#0f172a';
  const existingBtn = resultEl.querySelector('button');
  if (!isError && existingBtn) {
    existingBtn.remove();
  }
}

async function publishListFor(listId, publishOptions, resultEl, button) {
  if (sharePendingMap.get(listId)) return;
  const list = allLists.find((l) => l.id === listId);
  if (!list) {
    setShareStatusEl(resultEl, '找不到該清單', true);
    return;
  }

  const websiteList = list.tabs
    .filter((tab) => tab.url)
    .map((tab) => ({
      title: tab.title || '未命名分頁',
      url: tab.url,
      note: tab.note || '', // 包含備註
    }));

  if (!websiteList.length) {
    setShareStatusEl(resultEl, '清單內沒有有效的分頁', true);
    return;
  }

  sharePendingMap.set(listId, true);
  if (button) button.disabled = true;
  setShareStatusEl(resultEl, '發布中…');

  try {
    const payload = {
      websiteList,
      name: list.name || '分享清單',
      ...(publishOptions?.customId ? { customId: publishOptions.customId } : {}),
    };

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
    if (response.headers.get('content-type')?.includes('application/json')) {
      result = JSON.parse(responseText);
    }

    if (!response.ok) {
      const message = result?.error || responseText || '分享失敗';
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

    renderShareInfo(resultEl, shareData);
    if (button) {
      button.textContent = '重新發布';
    }

    // Refresh UI so the share block switches to the "已發布" layout immediately
    await fetchAllLists();
  } catch (error) {
    const message = error instanceof Error ? error.message : '分享失敗';
    setShareStatusEl(resultEl, message, true);
  } finally {
    sharePendingMap.delete(listId);
    if (button) button.disabled = false;
  }
}
function renderAllLists() {
  listEl.innerHTML = '';
  
  // 過濾掉空的暫存清單
  const visibleLists = allLists.filter((list) => {
    if (isStashList(list)) {
      // 暫存清單只有在有分頁時才顯示
      return list.tabs && list.tabs.length > 0;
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
    empty.textContent = '目前沒有已整理的分頁。點擊「建立新清單」開始。';
    listEl.appendChild(empty);
    return;
  }
  
  sortedLists.forEach((list, index) => {
    const isCurrentList = list.id === currentListId;
    const listSection = document.createElement('li');
    listSection.className = `list-section ${isCurrentList ? 'current-list' : 'previous-list'}`;
    if (isStashList(list)) {
      listSection.classList.add('stash-list'); // 添加特殊 class 以便樣式區分
    }
    
    const nameContainer = createEditableListName(list.id, list.name, isCurrentList);
    listSection.appendChild(nameContainer);
    
    const actionsContainer = document.createElement('div');
    actionsContainer.className = 'list-actions';
    actionsContainer.appendChild(createDeleteListButton(list, listSection));
    actionsContainer.appendChild(createRemoveDuplicatesButton(list, listSection));
    actionsContainer.appendChild(createMergeListButton(list, listSection));
    if (isPageView) {
      actionsContainer.appendChild(createOpenListControl(list));
    }
    listSection.appendChild(actionsContainer);

    const addEntryWrapper = createAddEntryButton(listSection, list);
    listSection.appendChild(addEntryWrapper);

    const tabsContainer = renderTabsForList(list, isCurrentList);
    const isCollapsed = collapsedLists.has(list.id);
    if (isCollapsed) {
      tabsContainer.style.display = 'none';
    }
    listSection.appendChild(tabsContainer);
    
    listSection.appendChild(createShareControls(list));
    
    listEl.appendChild(listSection);
  });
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
  button.textContent = '+ 新增分頁';
  button.addEventListener('click', () => {
    if (activeAddFormSection === listSection) {
      removeActiveAddForm();
      return;
    }
    showAddEntryForm(listSection, list);
  });

  wrapper.appendChild(button);
  return wrapper;
}

function removeActiveAddForm() {
  if (activeAddForm) {
    activeAddForm.remove();
  }
  activeAddForm = null;
  activeAddFormSection = null;
}

function showAddEntryForm(listSection, list) {
  removeActiveAddForm();

  const form = document.createElement('form');
  form.className = 'inline-add-form';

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
  urlInput.placeholder = '貼上分頁網址';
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
  actions.className = 'inline-add-actions';

  const confirmButton = document.createElement('button');
  confirmButton.type = 'submit';
  confirmButton.className = 'inline-add-confirm';
  confirmButton.textContent = '確定';
  confirmButton.disabled = true;

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'inline-add-cancel';
  cancelButton.textContent = '取消';
  cancelButton.addEventListener('click', () => removeActiveAddForm());

  // 當前模式
  let currentMode = 'url';
  let selectedBookmarks = [];

  // 切換模式
  const switchMode = (mode) => {
    currentMode = mode;
    urlModeButton.classList.toggle('active', mode === 'url');
    bookmarkModeButton.classList.toggle('active', mode === 'bookmark');
    urlInputContainer.style.display = mode === 'url' ? 'block' : 'none';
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
        statusEl.textContent = '請輸入網址';
        return;
      }
    } else {
      const bookmarksToAdd = form.selectedBookmarks || [];
      if (bookmarksToAdd.length === 0) {
        statusEl.textContent = '請至少選擇一個書籤';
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
          statusEl.textContent = '請至少選擇一個書籤';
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
          statusEl.textContent = `已加入 ${successCount} 個書籤`;
        }
      }
      removeActiveAddForm();
    } catch (error) {
      console.error('新增分頁失敗:', error);
      statusEl.textContent = '無法新增分頁';
      confirmButton.disabled = false;
    }
  });

  actions.appendChild(confirmButton);
  actions.appendChild(cancelButton);
  
  form.appendChild(modeToggle);
  form.appendChild(urlInputContainer);
  form.appendChild(bookmarkSelectorContainer);
  form.appendChild(actions);

  const tabsContainer = listSection.querySelector('.tabs-container');
  if (tabsContainer) {
    listSection.insertBefore(form, tabsContainer);
  } else {
    listSection.appendChild(form);
  }

  activeAddForm = form;
  activeAddFormSection = listSection;
  urlInput.focus();

  // 將 selectedBookmarks 和 updateConfirmButtonState 綁定到 form，方便書籤選擇器存取
  form.selectedBookmarks = selectedBookmarks;
  form.updateConfirmButtonState = updateConfirmButtonState;
  form.setSelectedBookmarks = (bookmarks) => {
    selectedBookmarks = bookmarks;
    form.selectedBookmarks = bookmarks;
    updateConfirmButtonState();
  };
}

async function addListEntry(listId, tab) {
  const response = await chrome.runtime.sendMessage({
    type: 'add-tab-entry',
    listId,
    tab,
  });
  if (response?.status === 'ok') {
    statusEl.textContent = '已新增分頁';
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
    toggleButton.addEventListener('click', () => {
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
      if (captureMode === 'close') {
        await focusPageAndCloseOtherTabs();
      }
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

async function fetchAllLists(clearStatus = false) {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-all-lists' });
    if (response?.status === 'ok') {
      allLists = response.lists;
      currentListId = response.currentListId;
      renderAllLists();
      // 只有在明確要求清除狀態時才清除，避免覆蓋重要的操作結果訊息
      if (clearStatus && allLists.length > 0) {
        statusEl.textContent = '';
      }
    }
  } catch (error) {
    console.error(error);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  setupCaptureModeControls();
  fetchAllLists(true); // 初始化時清除狀態訊息
});
