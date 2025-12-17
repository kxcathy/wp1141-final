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
      console.log('[content-script] 收到 TAB_ORGANIZER_OPEN_TABS 消息，完整數據:', event.data);
      
      const { urls, urlsWithGroups, openInNewWindow } = event.data;

      console.log('[content-script] 解析後的數據:', {
        hasUrls: !!urls,
        hasUrlsWithGroups: !!urlsWithGroups,
        urlsLength: urls?.length,
        urlsWithGroupsLength: urlsWithGroups?.length,
        urlsWithGroupsType: typeof urlsWithGroups,
        urlsWithGroupsIsArray: Array.isArray(urlsWithGroups),
        openInNewWindow
      });

      // 優先使用 urlsWithGroups，如果沒有則嘗試從 urls 轉換
      let urlsWithGroupsData = urlsWithGroups;
      
      // 如果 urlsWithGroups 不存在或不是陣列，嘗試從 urls 轉換
      if (!urlsWithGroupsData || !Array.isArray(urlsWithGroupsData)) {
        if (urls && Array.isArray(urls)) {
          console.log('[content-script] urlsWithGroups 無效，轉換舊格式 urls 為新格式');
          urlsWithGroupsData = urls.map(url => ({
            url: url,
            groupId: null,
            groupName: null,
            groupColor: null
          }));
        } else {
          console.error('[content-script] 數據格式錯誤:', {
            urlsWithGroups,
            urls,
            urlsWithGroupsType: typeof urlsWithGroups,
            urlsType: typeof urls
          });
          window.postMessage(
            {
              type: 'TAB_ORGANIZER_RESPONSE',
              success: false,
              data: { status: 'error', error: '無效的 URL 數據格式' }
            },
            window.location.origin
          );
          return;
        }
      }

      console.log('[content-script] 處理後的 urlsWithGroupsData:', {
        length: urlsWithGroupsData?.length,
        isArray: Array.isArray(urlsWithGroupsData),
        firstItem: urlsWithGroupsData?.[0],
        sampleItems: urlsWithGroupsData?.slice(0, 3)
      });

      // 驗證數據格式
      if (!urlsWithGroupsData || !Array.isArray(urlsWithGroupsData) || urlsWithGroupsData.length === 0) {
        console.error('[content-script] 數據驗證失敗:', {
          urlsWithGroupsData,
          isArray: Array.isArray(urlsWithGroupsData),
          length: urlsWithGroupsData?.length
        });
        window.postMessage(
          {
            type: 'TAB_ORGANIZER_RESPONSE',
            success: false,
            data: { status: 'error', error: '無效的 URL 數據' }
          },
          window.location.origin
        );
        return;
      }

      console.log('[content-script] 轉發消息給 background script，消息內容:', {
        type: 'open-tabs-from-web',
        urlsWithGroupsLength: urlsWithGroupsData.length,
        openInNewWindow: openInNewWindow || false
      });
      
      // 轉發給 background script
      chrome.runtime.sendMessage(
        {
          type: 'open-tabs-from-web',
          urlsWithGroups: urlsWithGroupsData,
          openInNewWindow: openInNewWindow || false
        },
        (response) => {
          console.log('[content-script] 收到 background script 回應:', response);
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

