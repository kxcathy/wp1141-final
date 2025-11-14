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

  if (message?.type === 'delete-tab') {
    const urlToDelete = message.url;
    const index = capturedTabs.findIndex(tab => tab.url === urlToDelete);
    
    if (index !== -1) {
      capturedTabs.splice(index, 1);
      sendResponse({ status: 'ok', tabs: capturedTabs });
    } else {
      sendResponse({ status: 'error', message: 'Tab not found' });
    }
  }
});
