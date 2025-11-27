if (!window.SHARE_DEFAULT_API_URL) {
  window.SHARE_DEFAULT_API_URL = 'https://wp1141-final.vercel.app/api/lists';
}

if (!window.SHARE_API_URL) {
  window.SHARE_API_URL = window.SHARE_DEFAULT_API_URL;
}

async function loadApiConfig() {
  try {
    const { shareConfig } = await chrome.storage.local.get({
      shareConfig: {
        apiBaseUrl: window.SHARE_DEFAULT_API_URL,
      },
    });
    return shareConfig;
  } catch (error) {
    console.error('Failed to load share config:', error);
    return {
      apiBaseUrl: window.SHARE_DEFAULT_API_URL,
    };
  }
}

loadApiConfig().then((config) => {
  window.SHARE_API_URL = config.apiBaseUrl || window.SHARE_DEFAULT_API_URL;
});

