const statusEl = document.getElementById('status');
const listEl = document.getElementById('tabList');
const captureButton = document.getElementById('captureButton');

function renderTabs(tabs = []) {
  listEl.innerHTML = '';
  if (!tabs.length) {
    const empty = document.createElement('li');
    empty.textContent = '目前沒有已整理的分頁。';
    listEl.appendChild(empty);
    return;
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
          url: tab.url 
        });
        if (response?.status === 'ok') {
          // Re-fetch and re-render the updated list
          await fetchTabs();
          statusEl.textContent = '已刪除分頁';
        } else {
          statusEl.textContent = '刪除失敗';
        }
      } catch (error) {
        console.error('刪除失敗:', error);
        statusEl.textContent = '無法刪除分頁';
      }
    });
    
    urlContainer.appendChild(url);
    urlContainer.appendChild(copyButton);
    urlContainer.appendChild(deleteButton);
    
    item.appendChild(title);
    item.appendChild(urlContainer);
    listEl.appendChild(item);
  });
}

async function requestTabsCapture() {
  captureButton.disabled = true;
  statusEl.textContent = '整理中…';
  try {
    const response = await chrome.runtime.sendMessage({ type: 'capture-tabs' });
    if (response?.status === 'ok') {
      renderTabs(response.tabs);
      statusEl.textContent = `已整理 ${response.tabs.length} 個分頁`;
    } else {
      statusEl.textContent = '整理失敗';
    }
  } catch (error) {
    console.error(error);
    statusEl.textContent = '無法與背景服務連線';
  } finally {
    captureButton.disabled = false;
  }
}

async function fetchTabs() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-captured-tabs' });
    if (response?.status === 'ok') {
      renderTabs(response.tabs);
      statusEl.textContent = response.tabs.length ? '已載入最近整理結果' : '';
    }
  } catch (error) {
    console.error(error);
  }
}

captureButton?.addEventListener('click', requestTabsCapture);

document.addEventListener('DOMContentLoaded', () => {
  fetchTabs();
});
