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
    const url = document.createElement('small');
    url.textContent = tab.url || '';
    item.appendChild(title);
    item.appendChild(url);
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
