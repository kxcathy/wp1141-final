const STATUS_TIMEOUT = 2000;

const DEFAULT_CONFIG = {
  apiBaseUrl: window.SHARE_DEFAULT_API_URL || 'http://localhost:3000/api/lists',
};

function $(selector) {
  return document.querySelector(selector);
}

async function loadConfig() {
  try {
    const { shareConfig } = await chrome.storage.local.get({
      shareConfig: DEFAULT_CONFIG,
    });
    return {
      apiBaseUrl: shareConfig?.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
    };
  } catch (error) {
    console.error('Failed to load share config:', error);
    return DEFAULT_CONFIG;
  }
}

async function saveConfig(config) {
  await chrome.storage.local.set({ shareConfig: config });
}

function showStatus(message, isError = false) {
  const statusEl = $('#status');
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.className = isError ? 'error' : 'success';
  if (STATUS_TIMEOUT) {
    setTimeout(() => {
      statusEl.textContent = '';
      statusEl.className = '';
    }, STATUS_TIMEOUT);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const form = $('#apiForm');
  const apiInput = $('#apiBaseUrl');
  const resetButton = $('#resetButton');

  const config = await loadConfig();
  apiInput.value = config.apiBaseUrl;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const apiBaseUrl = apiInput.value.trim();
    if (!apiBaseUrl) {
      showStatus('請輸入有效的 API 網址', true);
      return;
    }
    try {
      new URL(apiBaseUrl);
    } catch {
      showStatus('請輸入有效的 URL', true);
      return;
    }

    await saveConfig({ apiBaseUrl });
    showStatus('已儲存');
  });

  resetButton.addEventListener('click', async () => {
    apiInput.value = DEFAULT_CONFIG.apiBaseUrl;
    await saveConfig(DEFAULT_CONFIG);
    showStatus('已恢復預設值');
  });
});

