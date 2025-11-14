let capturedTabs = [];

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'capture-tabs') {
    chrome.tabs.query({ currentWindow: true }, (tabs) => {
      capturedTabs = tabs.map((tab) => ({
        id: tab.id,
        title: tab.title,
        url: tab.url,
        pinned: Boolean(tab.pinned)
      }));
      sendResponse({ status: 'ok', tabs: capturedTabs });
    });
    return true;
  }

  if (message?.type === 'get-captured-tabs') {
    sendResponse({ status: 'ok', tabs: capturedTabs });
  }
});
