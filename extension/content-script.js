// Content script 用於橋接網頁和 Extension
// 監聽來自網頁的 window.postMessage，然後轉發給 background script

(function() {
  'use strict';

  // 監聽來自網頁的消息
  window.addEventListener('message', (event) => {
    // 只處理來自同源的消息（安全考量）
    if (event.origin !== window.location.origin) {
      return;
    }

    // 處理檢查 Extension 是否準備好的請求
    if (event.data && event.data.type === 'TAB_ORGANIZER_CHECK_READY') {
      // 回應 Extension 已準備好
      window.postMessage(
        {
          type: 'TAB_ORGANIZER_READY'
        },
        window.location.origin
      );
      return;
    }

    // 只處理特定類型的消息
    if (event.data && event.data.type === 'TAB_ORGANIZER_OPEN_TABS') {
      const { urls, openInNewWindow } = event.data;

      // 轉發給 background script
      chrome.runtime.sendMessage(
        {
          type: 'open-tabs-from-web',
          urls: urls,
          openInNewWindow: openInNewWindow || false
        },
        (response) => {
          // 將回應發送回網頁
          window.postMessage(
            {
              type: 'TAB_ORGANIZER_RESPONSE',
              success: response && response.status === 'ok',
              data: response
            },
            window.location.origin
          );
        }
      );
    }
  });

  // 通知網頁 Extension 已準備好（在 DOM 載入完成後發送）
  const sendReadyMessage = () => {
    window.postMessage(
      {
        type: 'TAB_ORGANIZER_READY'
      },
      window.location.origin
    );
  };

  // 如果 DOM 已經載入完成，立即發送；否則等待 DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', sendReadyMessage);
  } else {
    // DOM 已經載入完成，立即發送
    sendReadyMessage();
  }
})();

