import { loadState, persistState, migrateToNewStructure } from './storage.js';

let lists = [];
let currentListId = null;

// 暫存清單的特殊 ID
const STASH_LIST_ID = '__stash__';

// ============================================================================
// 遙測 (Telemetry) 設定
// ============================================================================

// TODO: 部署到正式環境後，將此 URL 換成 Vercel 正式站
const TELEMETRY_API_BASE = 'https://wp1141-final.vercel.app/api';
// const TELEMETRY_API_BASE = 'http://localhost:3000/api';
const TELEMETRY_USER_ID_KEY = 'telemetryUserId';
const TELEMETRY_LAST_PING_KEY = 'telemetryLastPing';
// 心跳間隔：目前設定為 30 秒（評分期間即時觀察用）
// 之後若使用者變多，建議改回 1 小時以上，降低後端負載。
const TELEMETRY_HEARTBEAT_INTERVAL_MS = 30 * 1000;

// ============================================================================
// 父清單追蹤機制 (Parent List Tracking)
// ============================================================================

// 1. 活躍視窗映射 (記憶體) - 快速查詢當前視窗對應的清單 ID
// Key: WindowId (number), Value: ListId (string)
let windowToListMapping = new Map();

async function loadWindowToListMapping() {
  try {
    const result = await chrome.storage.local.get('windowToListMapping');
    if (result.windowToListMapping) {
      // 將 Object 轉換回 Map，並確保 key 是 number
      windowToListMapping = new Map(
        Object.entries(result.windowToListMapping).map(([k, v]) => [Number(k), v])
      );
    }
  } catch (error) {
    console.error('[ParentTracking] 載入活躍視窗映射失敗:', error);
  }
}

// 儲存活躍視窗映射
async function saveWindowToListMapping() {
  try {
    // Map 轉 Object 以便儲存
    const obj = Object.fromEntries(windowToListMapping);
    await chrome.storage.local.set({ windowToListMapping: obj });
  } catch (error) {
    console.error('[ParentTracking] 儲存活躍視窗映射失敗:', error);
  }
}

// 2. 視窗 URL 快取 (記憶體) - 即時保存有父清單視窗的 URL 列表
// Key: WindowId (number), Value: Array<NormalizedUrl(string)>
let windowUrlCache = new Map();

// 3. 視窗指紋映射 (需持久化至 chrome.storage.local)
// Key: Fingerprint(string), Value: ListId(string)
let windowFingerprintMapping = {};

// Debounce 計時器 Map (用於 updateWindowCache)
const windowCacheDebounceTimers = new Map();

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

// 建立暫存清單
function createStashList() {
  return {
    id: STASH_LIST_ID,
    name: '暫存清單',
    createdAt: Date.now(),
    sharedInfo: null,
    isStash: true, // 標記為暫存清單
    items: [], // 使用新的 items 陣列結構
    // 保留舊欄位用於向後兼容
    groups: [],
    ungroupedTabs: []
  };
}

// 確保暫存清單存在
function ensureStashList() {
  const stashList = lists.find((list) => list.id === STASH_LIST_ID);
  if (!stashList) {
    const newStashList = createStashList();
    lists.unshift(newStashList); // 放在最前面
    return newStashList;
  }
  return stashList;
}

// 更新 extension badge 顯示暫存清單項目數量
async function updateStashBadge() {
  const stashList = ensureStashList();
  // 計算 items 陣列中 ungroup 類型的數量（暫存清單不使用 groups）
  let count = 0;
  if (stashList.items && Array.isArray(stashList.items)) {
    count = stashList.items.filter(item => item.type === 'ungroup').length;
  } else if (stashList.ungroupedTabs) {
    // 向後兼容：如果沒有 items，使用 ungroupedTabs
    count = stashList.ungroupedTabs.length;
  }
  
  if (count > 0) {
    // 顯示數量，最多顯示 99+
    const badgeText = count > 99 ? '99+' : count.toString();
    await chrome.action.setBadgeText({ text: badgeText });
    await chrome.action.setBadgeBackgroundColor({ color: '#4CAF50' }); // 綠色背景
  } else {
    // 如果沒有項目，清除 badge
    await chrome.action.setBadgeText({ text: '' });
  }
}

function generateListId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function getCurrentList() {
  if (!currentListId) return null;
  return lists.find((list) => list.id === currentListId);
}

async function saveState() {
  // 清理暫存清單的舊 tabs 屬性，確保只保存 ungroupedTabs
  const cleanedLists = lists.map((list) => {
    const isStash = list.id === STASH_LIST_ID || list.isStash === true;
    if (isStash && list.tabs) {
      // 移除舊的 tabs 屬性，只保留 ungroupedTabs
      const { tabs, ...listWithoutTabs } = list;
      return listWithoutTabs;
    }
    return list;
  });
  
  await persistState({ lists: cleanedLists, currentListId });

  // 狀態變動後嘗試送出一次遙測心跳（內部仍有節流機制）
  sendTelemetryHeartbeat().catch((err) => {
    console.error('[Telemetry] heartbeat after saveState failed:', err);
  });
}

const stateInitialization = loadState().then(async (state) => {
  lists =
    state.lists?.map((list) => {
      // 使用遷移函數將清單遷移到新結構（items 陣列）
      const migratedList = migrateToNewStructure(list);
      
      // 確保 sharedInfo 存在
      return {
        ...migratedList,
        sharedInfo: list.sharedInfo || null
      };
    }) ?? [];
  currentListId = state.currentListId;
  
  // 確保暫存清單存在
  ensureStashList();
  
  // 儲存狀態以確保暫存清單被持久化
  await saveState();
  
  // 更新 badge
  await updateStashBadge();
});

const ensureState = () => stateInitialization;

// ============================================================================
// 遙測 (Telemetry) 輔助函數
// ============================================================================

function getTopDomainsFromLists(targetLists) {
  const domains = {};
  if (!Array.isArray(targetLists)) return domains;

  const addUrl = (url) => {
    if (!url) return;
    try {
      const hostname = new URL(url).hostname;
      if (!hostname) return;
      domains[hostname] = (domains[hostname] || 0) + 1;
    } catch (e) {
      // 忽略無效 URL
    }
  };

  targetLists.forEach((list) => {
    if (!list) return;

    // 優先使用新的 items 結構
    if (list.items && Array.isArray(list.items)) {
      list.items.forEach((item) => {
        if (item.type === 'group' && item.tabs && Array.isArray(item.tabs)) {
          item.tabs.forEach((tab) => addUrl(tab.url));
        } else if (
          item.type === 'ungroup' &&
          item.tabs &&
          Array.isArray(item.tabs) &&
          item.tabs.length > 0
        ) {
          addUrl(item.tabs[0].url);
        }
      });
    } else {
      // 向後相容：舊結構 groups + ungroupedTabs
      if (list.groups && Array.isArray(list.groups)) {
        list.groups.forEach((group) => {
          if (group.tabs && Array.isArray(group.tabs)) {
            group.tabs.forEach((tab) => addUrl(tab.url));
          }
        });
      }
      if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs)) {
        list.ungroupedTabs.forEach((tab) => addUrl(tab.url));
      }
      if (list.websiteList && Array.isArray(list.websiteList)) {
        list.websiteList.forEach((tab) => addUrl(tab.url));
      }
    }
  });

  return domains;
}

function computeTelemetryStats() {
  // 排除暫存清單
  const realLists = lists.filter(
    (list) => list && list.id !== STASH_LIST_ID && list.isStash !== true
  );

  let tabCount = 0;
  let publishedCount = 0;

  realLists.forEach((list) => {
    // 判斷是否已分享（sharedInfo.randomId 存在）
    if (list.sharedInfo && list.sharedInfo.randomId) {
      publishedCount += 1;
    }

    // 統計分頁數量
    if (list.items && Array.isArray(list.items)) {
      list.items.forEach((item) => {
        if (item.tabs && Array.isArray(item.tabs)) {
          tabCount += item.tabs.length;
        }
      });
    } else {
      if (list.groups && Array.isArray(list.groups)) {
        list.groups.forEach((group) => {
          if (group.tabs && Array.isArray(group.tabs)) {
            tabCount += group.tabs.length;
          }
        });
      }
      if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs)) {
        tabCount += list.ungroupedTabs.length;
      }
      if (list.websiteList && Array.isArray(list.websiteList)) {
        tabCount += list.websiteList.length;
      }
    }
  });

  const listCount = realLists.length;
  const topDomains = getTopDomainsFromLists(realLists);

  return {
    stats: {
      listCount,
      publishedCount,
      tabCount,
    },
    topDomains,
  };
}

async function getOrCreateTelemetryUserId() {
  try {
    const stored = await chrome.storage.local.get(TELEMETRY_USER_ID_KEY);
    if (stored && stored[TELEMETRY_USER_ID_KEY]) {
      console.log('[Telemetry] existing user id:', stored[TELEMETRY_USER_ID_KEY]);
      return stored[TELEMETRY_USER_ID_KEY];
    }

    const userId =
      (self.crypto && self.crypto.randomUUID && self.crypto.randomUUID()) ||
      `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

    await chrome.storage.local.set({ [TELEMETRY_USER_ID_KEY]: userId });
    console.log('[Telemetry] created new user id:', userId);

    // 嘗試送出 install 事件（失敗時靜默忽略）
    fetch(`${TELEMETRY_API_BASE}/track/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid: userId }),
    }).catch((err) => {
      console.error('[Telemetry] install ping failed:', err);
    });

    return userId;
  } catch (error) {
    console.error('[Telemetry] getOrCreateTelemetryUserId error:', error);
    return null;
  }
}

async function sendTelemetryHeartbeat() {
  try {
    const userId = await getOrCreateTelemetryUserId();
    if (!userId) return;

    const now = Date.now();
    const stored = await chrome.storage.local.get(TELEMETRY_LAST_PING_KEY);
    const last = stored[TELEMETRY_LAST_PING_KEY];

    // 開發用節流（目前設為 1 分鐘）
    if (last && now - last < TELEMETRY_HEARTBEAT_INTERVAL_MS) {
      console.log('[Telemetry] skip heartbeat due to throttle');
      return;
    }

    const platformInfo = await chrome.runtime.getPlatformInfo();
    const { stats, topDomains } = computeTelemetryStats();
    console.log('[Telemetry] sending heartbeat with stats:', stats, 'domains:', Object.keys(topDomains).length);
    console.log('[Telemetry] API URL:', `${TELEMETRY_API_BASE}/track/active`);
    console.log('[Telemetry] User ID:', userId);

    try {
      const response = await fetch(`${TELEMETRY_API_BASE}/track/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uuid: userId,
          stats,
          meta: {
            platform: platformInfo.os || 'unknown',
            topDomains,
          },
        }),
      });

      console.log('[Telemetry] Response status:', response.status, response.statusText);
      console.log('[Telemetry] Response ok:', response.ok);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '無法讀取錯誤訊息');
        console.error('[Telemetry] Non-200 response:', response.status, errorText);
        
        // 如果是 404（找不到用戶），可能是資料庫被清空或用戶不存在
        // 清除本地的 userId 並重新觸發 install
        if (response.status === 404) {
          console.log('[Telemetry] 收到 404，清除本地 userId 並重新觸發 install');
          await chrome.storage.local.remove(TELEMETRY_USER_ID_KEY);
          await chrome.storage.local.remove(TELEMETRY_LAST_PING_KEY);
          
          // 重新獲取 userId（會觸發 install 追蹤）
          const newUserId = await getOrCreateTelemetryUserId();
          if (newUserId) {
            console.log('[Telemetry] 已重新創建 userId:', newUserId);
            // 不更新 lastPing，讓下次可以立即重試 heartbeat
            return;
          }
        }
        // 其他錯誤不更新 lastPing，讓下次可以重試
        return;
      } else {
        const responseData = await response.json().catch(() => null);
        console.log('[Telemetry] ✅ Heartbeat 成功:', responseData?.message || 'OK');
        
        // 只有成功時才更新 lastPing
        await chrome.storage.local.set({ [TELEMETRY_LAST_PING_KEY]: now });
        console.log('[Telemetry] ✅ Heartbeat 完成，lastPing 已更新:', new Date(now).toISOString());
      }
    } catch (err) {
      console.error('[Telemetry] ❌ Network/Fetch 錯誤:', err?.name || 'Unknown', err?.message || String(err));
      console.error('[Telemetry] 錯誤詳情:', err);
      // 失敗時不更新 lastPing，讓下次可以重試
    }
  } catch (error) {
    console.error('[Telemetry] sendTelemetryHeartbeat error:', error);
  }
}

// ============================================================================
// 父清單追蹤機制 - 輔助函式
// ============================================================================

/**
 * 產生視窗指紋（基於 tab URLs）
 * @param {Array<string>} urls - 已標準化的 URL 陣列
 * @returns {string} - 指紋字串
 */
function generateWindowFingerprint(urls) {
  if (!urls || urls.length === 0) return '';
  
  // 過濾系統頁面
  const filteredUrls = urls.filter(url => {
    if (!url) return false;
    const lowerUrl = url.toLowerCase();
    return !lowerUrl.startsWith('chrome://') &&
           !lowerUrl.startsWith('edge://') &&
           !lowerUrl.startsWith('about:blank') &&
           !lowerUrl.startsWith('chrome-extension://') &&
           !lowerUrl.startsWith('moz-extension://');
  });
  
  // 排序以確保順序無關性
  const sortedUrls = [...filteredUrls].sort();
  
  // 組合為字串（使用 | 分隔符）
  return sortedUrls.join('|');
}

/**
 * 更新視窗 URL 快取（含 debounce）
 * @param {number} windowId - 視窗 ID
 */
function updateWindowCache(windowId) {
  // 清除現有的 debounce 計時器
  const existingTimer = windowCacheDebounceTimers.get(windowId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }
  
  // 設定新的 debounce 計時器（500ms）
  const timer = setTimeout(async () => {
    try {
      const tabs = await chrome.tabs.query({ windowId });
      
      // 處理 URL (Filter + Normalize)
      const urls = tabs
        .map(tab => tab.url)
        .filter(url => url) // 過濾空值
        .map(url => normalizeUrl(url));
      
      // 存入快取
      windowUrlCache.set(windowId, urls);
      
      // 清除計時器
      windowCacheDebounceTimers.delete(windowId);
    } catch (error) {
      console.error('更新視窗 URL 快取失敗:', error);
      windowCacheDebounceTimers.delete(windowId);
    }
  }, 500);
  
  windowCacheDebounceTimers.set(windowId, timer);
}

/**
 * 載入視窗指紋映射
 */
async function loadWindowMapping() {
  try {
    const result = await chrome.storage.local.get('windowFingerprintMapping');
    if (result.windowFingerprintMapping) {
      windowFingerprintMapping = result.windowFingerprintMapping;
    }
  } catch (error) {
    console.error('載入視窗指紋映射失敗:', error);
    windowFingerprintMapping = {};
  }
}

/**
 * 儲存視窗指紋映射
 */
async function saveWindowMapping() {
  try {
    await chrome.storage.local.set({ windowFingerprintMapping });
  } catch (error) {
    console.error('儲存視窗指紋映射失敗:', error);
  }
}

/**
 * 恢復視窗對應關係（從指紋）
 * @param {number} windowId - 視窗 ID
 * @returns {Promise<string|null>} - 回傳 listId 或 null
 */
async function restoreWindowMapping(windowId) {
  try {
    // 確保指紋映射已載入
    if (Object.keys(windowFingerprintMapping).length === 0) {
      await loadWindowMapping();
    }
    
    // 取得當前視窗的所有 tab
    const tabs = await chrome.tabs.query({ windowId });
    
    // 處理 URL (Filter + Normalize)
    const urls = tabs
      .map(tab => tab.url)
      .filter(url => url)
      .map(url => normalizeUrl(url));
    
    // 產生指紋
    const fingerprint = generateWindowFingerprint(urls);
    
    if (!fingerprint) {
      return null;
    }
    
    // 從 windowFingerprintMapping 查詢
    const listId = windowFingerprintMapping[fingerprint];
    
    if (listId) {
      // 恢復對應關係
      windowToListMapping.set(windowId, listId);
      await saveWindowToListMapping(); // 持久化恢復的對應關係
      // 重建快取
      windowUrlCache.set(windowId, urls);
      return listId;
    }
    
    return null;
  } catch (error) {
    console.error('[ParentTracking] 恢復視窗對應關係失敗:', error);
    return null;
  }
}

stateInitialization.then(async () => {
  await Promise.all([
    loadWindowMapping(),       // 載入指紋 (死掉的視窗)
    loadWindowToListMapping()  // 載入 ID 映射 (活著的視窗)
  ]);

  // 在狀態初始化完成後送出一次遙測心跳（內部仍有 24 小時節流）
  sendTelemetryHeartbeat().catch((err) => {
    console.error('[Telemetry] initial heartbeat failed:', err);
  });
});

// 註冊右鍵選單
function setupContextMenu() {
  // 先清除可能存在的舊選單（避免重複註冊）
  chrome.contextMenus.removeAll(() => {
    // 建立「存入暫存清單」選單項目
    chrome.contextMenus.create({
      id: 'add-to-stash',
      title: '存入暫存清單',
      contexts: ['link'] // 只在連結上顯示
    });
  });
}

// Extension 安裝或啟動時註冊右鍵選單
chrome.runtime.onInstalled.addListener(() => {
  setupContextMenu();
});

// 如果 extension 已經安裝，直接註冊選單
setupContextMenu();

// 處理右鍵選單點擊事件（必須在頂層，不能放在 onMessage 內部）
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'add-to-stash') {
    try {
      // 確保狀態已初始化
      await ensureState();
      
      const linkUrl = info.linkUrl;
      
      if (!linkUrl) {
        console.error('無法取得連結 URL');
        return;
      }

      // 優先順序：linkText（連結文字） > selectionText（選中文字） > 從 URL 提取標題 > '未命名連結'
      // 注意：不應該使用 tab.title（當前頁面標題），因為那會是搜尋頁面的標題，而不是連結本身的標題
      let title = info.linkText;
      
      if (!title || title.trim() === '') {
        // 如果連結文字為空，先嘗試使用選中的文字
        if (info.selectionText && info.selectionText.trim() !== '') {
          title = info.selectionText;
        } else {
          // 如果選中文字也沒有，嘗試從 URL 中提取有意義的標題
          try {
            const urlObj = new URL(linkUrl);
            // 嘗試使用路徑的最後一部分作為標題
            const pathParts = urlObj.pathname.split('/').filter(p => p);
            if (pathParts.length > 0) {
              // 使用最後一個路徑段，並解碼 URL 編碼
              const lastPart = decodeURIComponent(pathParts[pathParts.length - 1]);
              // 移除常見的檔案擴展名
              title = lastPart.replace(/\.(html|htm|php|asp|aspx|jsp)$/i, '');
              // 如果標題太長，截斷
              if (title.length > 50) {
                title = title.substring(0, 50) + '...';
              }
            } else {
              // 如果沒有路徑，使用域名
              title = urlObj.hostname.replace(/^www\./, '');
            }
          } catch (e) {
            // URL 解析失敗，使用預設值
            title = '未命名連結';
          }
        }
      }

      // 使用現有的 add-to-stash 訊息處理邏輯
      const stashList = ensureStashList();
      
      // 確保 items 陣列存在
      if (!stashList.items || !Array.isArray(stashList.items)) {
        stashList.items = [];
      }
      
      // 嘗試獲取連結的 favicon
      // 方法1：嘗試查找是否有打開該 URL 的 tab
      let favIconUrl = undefined;
      try {
        const tabs = await chrome.tabs.query({ url: linkUrl });
        if (tabs && tabs.length > 0 && tabs[0].favIconUrl) {
          favIconUrl = tabs[0].favIconUrl;
        } else if (tab && tab.id) {
          // 方法2：如果沒有找到該 URL 的 tab，嘗試使用當前頁面的 favicon
          const currentTab = await chrome.tabs.get(tab.id);
          if (currentTab && currentTab.favIconUrl) {
            favIconUrl = currentTab.favIconUrl;
          }
        }
      } catch (e) {
        // 如果無法獲取 favicon，忽略錯誤
        console.log('無法獲取 favicon:', e);
      }

      // 檢查是否已存在相同 URL（在 items 陣列中查找 ungroup 類型的 item）
      const existingItemIndex = stashList.items.findIndex(
        (item) => item.type === 'ungroup' && item.tabs && item.tabs.length > 0 && item.tabs[0].url === linkUrl
      );
      
      if (existingItemIndex !== -1) {
        // 如果已存在，更新標題和 favIconUrl（使用新的標題邏輯）
        const existingItem = stashList.items[existingItemIndex];
        if (existingItem.tabs && existingItem.tabs.length > 0) {
          existingItem.tabs[0].title = title || existingItem.tabs[0].title;
          existingItem.tabs[0].favIconUrl = favIconUrl || existingItem.tabs[0].favIconUrl || undefined;
        }
        await saveState();
        await updateStashBadge();
        console.log('已更新暫存清單中的項目:', title);
        return;
      }

      // 新增新項目：創建 ungroup item
      const newItem = {
        type: 'ungroup',
        id: Date.now().toString(36) + Math.random().toString(36).slice(2), // 使用與 storage.js 相同的 ID 生成邏輯
        pinned: false,
        tabs: [{
          title: title,
          url: linkUrl,
          pinned: false,
          note: '',
          favIconUrl: favIconUrl
        }]
      };

      stashList.items.push(newItem);
      await saveState();
      await updateStashBadge();
      console.log('已加入暫存清單:', title);
    } catch (error) {
      console.error('處理右鍵選單點擊失敗:', error);
    }
  }
});

function findTabInList(list, url, groupId = null, tabIndex = null) {
  // 如果提供了 groupId 和 tabIndex，直接使用索引定位（最精確）
  if (groupId !== null && groupId !== undefined && groupId !== 'ungrouped' && tabIndex !== null && tabIndex !== undefined) {
    const group = findGroupInList(list, groupId);
    if (group && group.tabs && tabIndex >= 0 && tabIndex < group.tabs.length) {
      const tab = group.tabs[tabIndex];
      if (tab && tab.url === url) {
        return { group, tabIndex, tab, isUngrouped: false };
      }
    }
  }
  
  // 如果 groupId 是 null 或 'ungrouped' 且提供了 tabIndex，在未分組分頁中查找
  if ((groupId === null || groupId === undefined || groupId === 'ungrouped') && tabIndex !== null && tabIndex !== undefined) {
    if (list.ungroupedTabs && tabIndex >= 0 && tabIndex < list.ungroupedTabs.length) {
      const tab = list.ungroupedTabs[tabIndex];
      if (tab && tab.url === url) {
        return { group: null, tabIndex, tab, isUngrouped: true };
      }
    }
  }
  
  // 如果只提供了 groupId（沒有 tabIndex），在指定群組中按 URL 查找（向後兼容）
  if (groupId !== null && groupId !== undefined && groupId !== 'ungrouped' && (tabIndex === null || tabIndex === undefined)) {
    const group = findGroupInList(list, groupId);
    if (group) {
      const foundIndex = group.tabs.findIndex((tab) => tab.url === url);
      if (foundIndex !== -1) {
        return { group, tabIndex: foundIndex, tab: group.tabs[foundIndex], isUngrouped: false };
      }
    }
  }
  
  // 如果 groupId 是 null 或 'ungrouped' 且沒有 tabIndex，在未分組分頁中按 URL 查找（向後兼容）
  if ((groupId === null || groupId === undefined || groupId === 'ungrouped') && (tabIndex === null || tabIndex === undefined)) {
    if (list.ungroupedTabs) {
      const foundIndex = list.ungroupedTabs.findIndex((tab) => tab.url === url);
      if (foundIndex !== -1) {
        return { group: null, tabIndex: foundIndex, tab: list.ungroupedTabs[foundIndex], isUngrouped: true };
      }
    }
  }
  
  // 如果沒有提供 groupId 和 tabIndex，則按原邏輯查找（向後兼容）
  if (groupId === null || groupId === undefined) {
  // Check groups first
  for (const group of list.groups || []) {
      const foundIndex = group.tabs.findIndex((tab) => tab.url === url);
      if (foundIndex !== -1) {
        return { group, tabIndex: foundIndex, tab: group.tabs[foundIndex], isUngrouped: false };
    }
  }
  // Check ungrouped tabs
  if (list.ungroupedTabs) {
      const foundIndex = list.ungroupedTabs.findIndex((tab) => tab.url === url);
      if (foundIndex !== -1) {
        return { group: null, tabIndex: foundIndex, tab: list.ungroupedTabs[foundIndex], isUngrouped: true };
    }
  }
  }
  
  return null;
}

function findGroupInList(list, groupId) {
  // 優先使用最新結構（items）
  if (list.items && Array.isArray(list.items)) {
    const item = list.items.find(item => item.type === 'group' && item.id === groupId);
    if (item) {
      // 轉換為 TabGroup 格式以保持向後兼容
      return {
        id: item.id,
        name: item.name || '未命名群組',
        color: item.color || 'grey',
        tabs: item.tabs || [],
        pinned: item.pinned || false,
      };
    }
  }
  // 向後兼容：使用舊結構
  return list.groups?.find((g) => g.id === groupId) || null;
}

// 根據位置資訊獲取分頁
function getTabByLocation(list, location) {
  if (!list || !location) return null;
  
  // 優先使用最新結構（items）
  if (list.items && Array.isArray(list.items)) {
    let currentVisualIndex = 0;
    
    for (const item of list.items) {
      if (item.type === 'group') {
        // 群組：檢查是否在目標群組內
        if (location.locationType === 'group' && item.id === location.groupId) {
          // 優先使用 tabUrl 匹配（更可靠）
          if (location.tabUrl) {
            const tabIndex = item.tabs.findIndex(tab => tab.url === location.tabUrl);
            if (tabIndex !== -1) {
              return {
                group: {
                  id: item.id,
                  name: item.name || '未命名群組',
                  color: item.color || 'grey',
                  tabs: item.tabs || [],
                  pinned: item.pinned || false,
                },
                tabIndex: tabIndex,
                tab: item.tabs[tabIndex],
                isUngrouped: false
              };
            }
          } else if (location.tabIndex >= 0 && location.tabIndex < item.tabs.length) {
            // 向後兼容：使用 tabIndex
            return {
              group: {
                id: item.id,
                name: item.name || '未命名群組',
                color: item.color || 'grey',
                tabs: item.tabs || [],
                pinned: item.pinned || false,
              },
              tabIndex: location.tabIndex,
              tab: item.tabs[location.tabIndex],
              isUngrouped: false
            };
          }
        }
        currentVisualIndex++; // 群組佔用一個視覺位置
      } else if (item.type === 'ungroup') {
        // 未分組分頁：使用 tabUrl 或 itemId 匹配（更可靠）
        if (location.locationType === 'ungrouped' && item.tabs.length > 0) {
          const tab = item.tabs[0];
          let shouldMatch = false;
          
          // 優先使用 itemId 匹配（最可靠）
          if (location.itemId && item.id === location.itemId) {
            shouldMatch = true;
          }
          // 其次使用 tabUrl 匹配
          else if (location.tabUrl && tab.url === location.tabUrl) {
            shouldMatch = true;
          }
          // 向後兼容：使用視覺索引匹配
          else if (location.tabIndex !== undefined && currentVisualIndex === location.tabIndex) {
            shouldMatch = true;
          }
          
          if (shouldMatch) {
            return {
              group: null,
              tabIndex: location.tabIndex !== undefined ? location.tabIndex : currentVisualIndex,
              tab: tab,
              isUngrouped: true
            };
          }
          currentVisualIndex++;
        }
      }
    }
    
    return null;
  }
  
  // 向後兼容：使用舊結構
  if (location.locationType === 'ungrouped') {
    // 從 ungroupedTabs 獲取
    if (!list.ungroupedTabs || location.tabIndex < 0 || location.tabIndex >= list.ungroupedTabs.length) {
      return null;
    }
    return {
      group: null,
      tabIndex: location.tabIndex,
      tab: list.ungroupedTabs[location.tabIndex],
      isUngrouped: true
    };
  } else if (location.locationType === 'group') {
    // 從群組中獲取
    let group = null;
    
    // 優先使用 groupIndex（如果提供）
    if (location.groupIndex !== null && location.groupIndex !== undefined) {
      if (!list.groups || location.groupIndex < 0 || location.groupIndex >= list.groups.length) {
        return null;
      }
      group = list.groups[location.groupIndex];
    } else if (location.groupId) {
      // 如果沒有 groupIndex，使用 groupId 查找
      group = findGroupInList(list, location.groupId);
    }
    
    if (!group || !group.tabs || location.tabIndex < 0 || location.tabIndex >= group.tabs.length) {
      return null;
    }
    
    return {
      group,
      tabIndex: location.tabIndex,
      tab: group.tabs[location.tabIndex],
      isUngrouped: false
    };
  }
  
  return null;
}

// 根據位置資訊移除分頁
function removeTabByLocation(list, location) {
  if (!list || !location) return { removed: false, groupWillBeEmpty: false };
  
  // 優先使用最新結構（items）
  if (list.items && Array.isArray(list.items)) {
    for (let i = 0; i < list.items.length; i++) {
      const item = list.items[i];
      
      if (item.type === 'group') {
        // 群組：檢查是否在目標群組內
        if (location.locationType === 'group' && item.id === location.groupId) {
          // 檢查刪除後群組是否會變空
          const willBeEmpty = item.tabs.length === 1;
          
          // 優先使用 tabUrl 匹配（更可靠）
          if (location.tabUrl) {
            const tabIndex = item.tabs.findIndex(tab => tab.url === location.tabUrl);
            if (tabIndex !== -1) {
              item.tabs.splice(tabIndex, 1);
              return { removed: true, groupWillBeEmpty: willBeEmpty, groupId: item.id };
            }
          } else if (location.tabIndex >= 0 && location.tabIndex < item.tabs.length) {
            // 向後兼容：使用 tabIndex
            item.tabs.splice(location.tabIndex, 1);
            return { removed: true, groupWillBeEmpty: willBeEmpty, groupId: item.id };
          }
        }
      } else if (item.type === 'ungroup') {
        // 未分組分頁：使用 tabUrl 或 itemId 匹配
        if (location.locationType === 'ungrouped' && item.tabs.length > 0) {
          let shouldRemove = false;
          
          // 優先使用 itemId 匹配（最可靠）
          if (location.itemId && item.id === location.itemId) {
            shouldRemove = true;
          } 
          // 其次使用 tabUrl 匹配
          else if (location.tabUrl && item.tabs[0].url === location.tabUrl) {
            shouldRemove = true;
          }
          
          if (shouldRemove) {
            // 移除整個 ungroup item
            list.items.splice(i, 1);
            return { removed: true, groupWillBeEmpty: false };
          }
        }
      }
    }
    
    return { removed: false, groupWillBeEmpty: false };
  }
  
  // 向後兼容：使用舊結構
  if (location.locationType === 'ungrouped') {
    // 從 ungroupedTabs 移除
    if (!list.ungroupedTabs || location.tabIndex < 0 || location.tabIndex >= list.ungroupedTabs.length) {
      return { removed: false, groupWillBeEmpty: false };
    }
    list.ungroupedTabs.splice(location.tabIndex, 1);
    return { removed: true, groupWillBeEmpty: false };
  } else if (location.locationType === 'group') {
    // 從群組中移除
    let group = null;
    
    // 優先使用 groupIndex（如果提供）
    if (location.groupIndex !== null && location.groupIndex !== undefined) {
      if (!list.groups || location.groupIndex < 0 || location.groupIndex >= list.groups.length) {
        return { removed: false, groupWillBeEmpty: false };
      }
      group = list.groups[location.groupIndex];
    } else if (location.groupId) {
      // 如果沒有 groupIndex，使用 groupId 查找
      group = findGroupInList(list, location.groupId);
    }
    
    if (!group || !group.tabs || location.tabIndex < 0 || location.tabIndex >= group.tabs.length) {
      return { removed: false, groupWillBeEmpty: false };
    }
    
    // 檢查刪除後群組是否會變空
    const willBeEmpty = group.tabs.length === 1;
    
    group.tabs.splice(location.tabIndex, 1);
    // 注意：不移除空群組，保留空群組結構
    return { removed: true, groupWillBeEmpty: willBeEmpty, groupId: group.id };
  }
  
  return { removed: false, groupWillBeEmpty: false };
}

// ========== 合併清單輔助函數 ==========

/**
 * 收集清單中所有分頁的 URL（用於去重）
 * @param {Object} list - 清單物件
 * @returns {Set<string>} - 標準化後的 URL 集合
 */
function collectAllTabsFromList(list) {
  const urlSet = new Set();
  
  if (!list) return urlSet;
  
  // 優先使用新的 items 結構
  if (list.items && Array.isArray(list.items)) {
    list.items.forEach((item) => {
      if (item.type === 'group' && item.tabs && Array.isArray(item.tabs)) {
        item.tabs.forEach((tab) => {
          if (tab.url) {
            urlSet.add(normalizeUrl(tab.url));
          }
        });
      } else if (item.type === 'ungroup' && item.tabs && Array.isArray(item.tabs) && item.tabs.length > 0) {
        // ungroup 類型只有一個 tab
        const tab = item.tabs[0];
        if (tab.url) {
          urlSet.add(normalizeUrl(tab.url));
        }
      }
    });
  } else {
    // 向後兼容：使用舊結構
    // 遍歷所有群組中的分頁
    if (list.groups && Array.isArray(list.groups)) {
      list.groups.forEach((group) => {
        if (group.tabs && Array.isArray(group.tabs)) {
          group.tabs.forEach((tab) => {
            if (tab.url) {
              urlSet.add(normalizeUrl(tab.url));
            }
          });
        }
      });
    }
    
    // 遍歷未分組的分頁
    if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs)) {
      list.ungroupedTabs.forEach((tab) => {
        if (tab.url) {
          urlSet.add(normalizeUrl(tab.url));
        }
      });
    }
  }
  
  return urlSet;
}

/**
 * 根據名稱查找群組（不區分大小寫）
 * @param {Object} list - 清單物件
 * @param {string} groupName - 群組名稱
 * @returns {Object|null} - 找到的群組物件（ListItem 或舊結構），或 null
 */
function findGroupByName(list, groupName) {
  if (!list || !groupName || typeof groupName !== 'string') {
    return null;
  }
  
  const normalizedName = groupName.trim().toLowerCase();
  
  // 優先使用新的 items 結構
  if (list.items && Array.isArray(list.items)) {
    const groupItem = list.items.find((item) => {
      if (item.type !== 'group') return false;
      const itemNameStr = (item.name || '').trim().toLowerCase();
      return itemNameStr === normalizedName;
    });
    return groupItem || null;
  }
  
  // 向後兼容：使用舊結構
  if (!list.groups || !Array.isArray(list.groups)) {
    return null;
  }
  
  return list.groups.find((group) => {
    const groupNameStr = (group.name || '').trim().toLowerCase();
    return groupNameStr === normalizedName;
  }) || null;
}

/**
 * 將分頁合併到群組（去重）
 * @param {Object} group - 目標群組物件
 * @param {Array} tabsToAdd - 要加入的分頁陣列
 * @param {Set<string>} existingUrls - 已存在的 URL 集合（用於去重，會被更新）
 * @returns {number} - 實際新增的分頁數量
 */
function mergeTabsIntoGroup(group, tabsToAdd, existingUrls) {
  if (!group) {
    throw new Error('Group is required');
  }
  
  if (!group.tabs) {
    group.tabs = [];
  }
  
  if (!Array.isArray(tabsToAdd)) {
    return 0;
  }
  
  if (!existingUrls || !(existingUrls instanceof Set)) {
    throw new Error('existingUrls must be a Set');
  }
  
  let addedCount = 0;
  
  tabsToAdd.forEach((tab) => {
    if (!tab) return;
    
    if (!tab.url) {
      // 沒有 URL 的分頁直接加入（不進行去重檢查）
      group.tabs.push({
        ...tab,
        note: tab.note || '',
        pinned: Boolean(tab.pinned)
      });
      addedCount++;
    } else {
      const normalizedUrl = normalizeUrl(tab.url);
      if (!existingUrls.has(normalizedUrl)) {
        // 不重複的分頁，加入群組
        group.tabs.push({
          ...tab,
          note: tab.note || '',
          pinned: Boolean(tab.pinned)
        });
        // 更新 URL 集合
        existingUrls.add(normalizedUrl);
        addedCount++;
      }
      // 如果 URL 已存在，跳過（去重）
    }
  });
  
  return addedCount;
}

/**
 * 對群組內的分頁進行排序（釘選的分頁在最前面）
 * @param {Object} group - 群組物件（會被修改）
 */
function sortTabsInGroup(group) {
  if (!group || !group.tabs || !Array.isArray(group.tabs) || group.tabs.length === 0) {
    return;
  }
  
  const pinned = [];
  const unpinned = [];
  
  group.tabs.forEach((tab) => {
    if (tab.pinned) {
      pinned.push(tab);
    } else {
      unpinned.push(tab);
    }
  });
  
  // 重新組合：釘選的分頁在前，未釘選的分頁在後
  group.tabs = [...pinned, ...unpinned];
}

/**
 * 對清單的未分組分頁進行排序（釘選的分頁在最前面）
 * @param {Object} list - 清單物件（會被修改）
 */
function sortUngroupedTabs(list) {
  if (!list || !list.ungroupedTabs || !Array.isArray(list.ungroupedTabs) || list.ungroupedTabs.length === 0) {
    return;
  }
  
  const pinned = [];
  const unpinned = [];
  
  list.ungroupedTabs.forEach((tab) => {
    if (tab.pinned) {
      pinned.push(tab);
    } else {
      unpinned.push(tab);
    }
  });
  
  // 重新組合：釘選的分頁在前，未釘選的分頁在後
  list.ungroupedTabs = [...pinned, ...unpinned];
}

/**
 * 對清單的群組進行排序（釘選的群組在最前面）
 * @param {Object} list - 清單物件（會被修改）
 */
function sortGroupsInList(list) {
  if (!list || !list.groups || !Array.isArray(list.groups) || list.groups.length === 0) {
    return;
  }
  
  const pinned = [];
  const unpinned = [];
  
  list.groups.forEach((group) => {
    if (group.pinned) {
      pinned.push(group);
    } else {
      unpinned.push(group);
    }
  });
  
  // 重新組合：釘選的群組在前，未釘選的群組在後
  list.groups = [...pinned, ...unpinned];
}

/**
 * 對整個清單進行完整排序（包括群組、群組內分頁、未分組分頁）
 * @param {Object} list - 清單物件（會被修改）
 */
function sortEntireList(list) {
  if (!list) return;
  
  // 1. 對每個群組內的分頁排序
  if (list.groups && Array.isArray(list.groups)) {
    list.groups.forEach((group) => {
      sortTabsInGroup(group);
    });
  }
  
  // 2. 對未分組分頁排序
  sortUngroupedTabs(list);
  
  // 3. 對群組排序
  sortGroupsInList(list);
}

/**
 * 檢查清單是否為空（所有 items、groups 和 ungroupedTabs 都為空）
 * @param {Object} list - 清單物件
 * @returns {boolean} - true 表示清單為空
 */
function isListEmpty(list) {
  if (!list) return true;
  
  // 優先檢查最新結構（items）
  if (list.items && Array.isArray(list.items)) {
    for (const item of list.items) {
      if (item.tabs && Array.isArray(item.tabs) && item.tabs.length > 0) {
        return false;
      }
    }
    return true;
  }
  
  // 檢查舊結構：ungroupedTabs
  if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs) && list.ungroupedTabs.length > 0) {
    return false;
  }
  
  // 檢查舊結構：所有群組中的分頁
  if (list.groups && Array.isArray(list.groups)) {
    for (const group of list.groups) {
      if (group.tabs && Array.isArray(group.tabs) && group.tabs.length > 0) {
        return false;
      }
    }
  }
  
  // 向後相容：檢查更舊結構 list.tabs（以防有未遷移的資料）
  if (list.tabs && Array.isArray(list.tabs) && list.tabs.length > 0) {
    return false;
  }
  
  return true;
}

/**
 * 創建新群組（用於合併時新增群組）
 * @param {Object} sourceGroup - 來源群組（用於複製屬性）
 * @param {Array} filteredTabs - 已過濾的分頁陣列
 * @returns {Object} - 新群組物件
 */
function createNewGroup(sourceGroup, filteredTabs) {
  // 返回新的 ListItem 結構（group 類型）
  return {
    type: 'group',
    id: generateListId(),
    name: sourceGroup.name || '未命名群組',
    color: sourceGroup.color || 'grey',
    pinned: Boolean(sourceGroup.pinned),
    tabs: filteredTabs.map((tab) => ({
      ...tab,
      note: tab.note || '',
      pinned: Boolean(tab.pinned)
    }))
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'create-new-list') {
    ensureState().then(async () => {
      try {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        const tabGroups = await chrome.tabGroups.query({ windowId: tabs[0]?.windowId });

        // Create a map of groupId -> group info
        const groupMap = new Map();
        tabGroups.forEach((group) => {
          groupMap.set(group.id, {
            id: group.id,
            name: group.title || '未命名群組',
            color: group.color || 'grey'
          });
        });

        // 按照分頁在視窗中的順序排序（確保順序正確）
        const sortedTabs = [...tabs].sort((a, b) => (a.index || 0) - (b.index || 0));

        // 按照視覺順序遍歷分頁，建立 items 陣列（最新結構）
        const items = [];
        
        sortedTabs.forEach((tab) => {
          const tabData = {
            id: tab.id,
            title: tab.title,
            url: tab.url,
            pinned: Boolean(tab.pinned),
            note: '',
            favIconUrl: tab.favIconUrl || null // 添加 favicon URL
          };

          if (tab.groupId !== chrome.tabs.TAB_GROUP_ID_NONE && groupMap.has(tab.groupId)) {
            const groupId = tab.groupId.toString();
            const groupInfo = groupMap.get(tab.groupId);
            
            // 檢查是否已經創建了這個群組的 item
            let groupItem = items.find(item => 
              item.type === 'group' && item.chromeGroupId === groupId
            );
            
            if (!groupItem) {
              // 創建新的群組 item
              groupItem = {
                type: 'group',
                id: generateListId(),
                chromeGroupId: groupId,
                name: groupInfo.name,
                color: groupInfo.color,
                pinned: false,
                tabs: []
              };
              items.push(groupItem);
            }
            
            groupItem.tabs.push(tabData);
          } else {
            // 未分組分頁：創建 ungroup item
            items.push({
              type: 'ungroup',
              id: generateListId(),
              pinned: Boolean(tab.pinned),
              tabs: [tabData]
            });
          }
        });
        
        const newList = {
          id: generateListId(),
          name: `新清單 ${new Date().toLocaleString('zh-TW', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          })}`,
          createdAt: Date.now(),
          sharedInfo: null,
          items: items
        };

        lists.unshift(newList);
        currentListId = newList.id;

        await saveState();
        sendResponse({ status: 'ok', list: newList, allLists: lists });
      } catch (error) {
        console.error('Failed to create new list:', error);
        sendResponse({ status: 'error', message: '無法建立清單' });
      }
    });
    return true;
  }

  if (message?.type === 'get-all-lists') {
    ensureState().then(() => {
      sendResponse({ status: 'ok', lists, currentListId });
    });
    return true;
  }

  if (message?.type === 'delete-tab') {
    ensureState().then(() => {
      const { location, listId } = message;
      const targetList = listId ? lists.find((l) => l.id === listId) : getCurrentList();

      if (!targetList) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const isStashList = targetList.id === STASH_LIST_ID || targetList.isStash === true;

      // 使用統一的 removeTabByLocation 函數（已支援新舊結構）
      const result = removeTabByLocation(targetList, location);
      if (!result.removed) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      // 注意：使用新結構（items）時，不需要更新 _insertAfterUngroupedIndex
      // 因為 items 陣列的順序即為視覺順序

      saveState()
        .then(async () => {
          // 如果刪除的是暫存清單的項目，更新 badge
          if (isStashList) {
            await updateStashBadge();
          }
          sendResponse({ 
            status: 'ok', 
            list: targetList, 
            allLists: lists,
            groupWillBeEmpty: result.groupWillBeEmpty || false,
            groupId: result.groupId || null
          });
        })
        .catch((error) => {
          console.error('Failed to persist delete:', error);
          sendResponse({ status: 'error', message: '無法更新資料' });
        });
    });
    return true;
  }

  if (message?.type === 'update-list-name') {
    ensureState().then(() => {
      const { listId, newName } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      list.name = newName.trim() || list.name;

      saveState()
        .then(() => sendResponse({ status: 'ok', list, allLists: lists }))
        .catch((error) => {
          console.error('Failed to persist rename:', error);
          sendResponse({ status: 'error', message: '無法更新資料' });
        });
    });
    return true;
  }

  if (message?.type === 'delete-list') {
    ensureState().then(() => {
      const { listId } = message;
      
      // 防止刪除暫存清單
      if (listId === STASH_LIST_ID) {
        sendResponse({ status: 'error', message: '無法刪除暫存清單' });
        return;
      }
      
      const index = lists.findIndex((l) => l.id === listId);

      if (index === -1) {
        sendResponse({ status: 'error', message: '找不到清單' });
        return;
      }

      lists.splice(index, 1);
      if (currentListId === listId) {
        currentListId = lists[0]?.id ?? null;
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            lists,
            currentListId
          })
        )
        .catch((error) => {
          console.error('Failed to persist delete list:', error);
          sendResponse({ status: 'error', message: '無法刪除清單' });
        });
    });
    return true;
  }

  if (message?.type === 'merge-lists') {
    ensureState().then(async () => {
      try {
        const { sourceListId, targetListId, mergeDirection } = message;
        
        // 防止合併暫存清單
        if (sourceListId === STASH_LIST_ID || targetListId === STASH_LIST_ID) {
          sendResponse({ status: 'error', message: '無法合併暫存清單' });
          return;
        }
        
        // 取得兩個清單
        const sourceList = lists.find((l) => l.id === sourceListId);
        const targetList = lists.find((l) => l.id === targetListId);
        
        if (!sourceList) {
          sendResponse({ status: 'error', message: '找不到來源清單' });
          return;
        }
        
        if (!targetList) {
          sendResponse({ status: 'error', message: '找不到目標清單' });
          return;
        }
        
        // 檢查來源清單是否為空
        if (isListEmpty(sourceList)) {
          sendResponse({ status: 'error', message: '來源清單為空，無法合併' });
          return;
        }
        
        // 確保目標清單的結構存在
        // 優先使用新的 items 結構
        if (!targetList.items) {
          targetList.items = [];
        }
        // 向後兼容：確保舊結構存在
        if (!targetList.groups) {
          targetList.groups = [];
        }
        if (!targetList.ungroupedTabs) {
          targetList.ungroupedTabs = [];
        }
        
        // 根據合併方向決定合併邏輯
        let listToDelete = null;
        let totalMergedCount = 0;
        
        if (mergeDirection === 'merge-to-target') {
          // 合併過去：將來源清單合併到目標清單
          // 建立目標清單的 URL 集合（用於去重）
          const existingUrls = collectAllTabsFromList(targetList);
          
          // 優先使用新的 items 結構
          if (sourceList.items && Array.isArray(sourceList.items)) {
            sourceList.items.forEach((sourceItem) => {
              if (sourceItem.type === 'group') {
                // 處理群組
                if (!sourceItem.tabs || sourceItem.tabs.length === 0) {
                  return; // 跳過空群組
                }
                
                // 檢查目標清單是否有同名群組
                const existingGroup = findGroupByName(targetList, sourceItem.name);
                
                if (existingGroup) {
                  // 找到同名群組，合併分頁到該群組
                  const addedCount = mergeTabsIntoGroup(existingGroup, sourceItem.tabs, existingUrls);
                  totalMergedCount += addedCount;
                } else {
                  // 沒找到同名群組，創建新群組
                  // 先過濾分頁（只保留不重複的）
                  const filteredTabs = [];
                  sourceItem.tabs.forEach((tab) => {
                    if (!tab.url) {
                      // 沒有 URL 的分頁直接加入
                      filteredTabs.push(tab);
                      totalMergedCount++;
                    } else {
                      const normalizedUrl = normalizeUrl(tab.url);
                      if (!existingUrls.has(normalizedUrl)) {
                        filteredTabs.push(tab);
                        existingUrls.add(normalizedUrl);
                        totalMergedCount++;
                      }
                    }
                  });
                  
                  // 如果有不重複的分頁，創建新群組並添加到 items
                  if (filteredTabs.length > 0) {
                    const newGroup = createNewGroup(sourceItem, filteredTabs);
                    if (targetList.items) {
                      targetList.items.push(newGroup);
                    }
                    // 向後兼容：也添加到 groups
                    if (targetList.groups) {
                      targetList.groups.push(newGroup);
                    }
                  }
                }
              } else if (sourceItem.type === 'ungroup' && sourceItem.tabs && sourceItem.tabs.length > 0) {
                // 處理未分組分頁
                const tab = sourceItem.tabs[0];
                if (!tab.url) {
                  // 沒有 URL 的分頁直接加入
                  const newUngroupItem = {
                    type: 'ungroup',
                    id: generateListId(),
                    pinned: Boolean(tab.pinned),
                    tabs: [{
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    }]
                  };
                  if (targetList.items) {
                    targetList.items.push(newUngroupItem);
                  }
                  // 向後兼容：也添加到 ungroupedTabs
                  if (targetList.ungroupedTabs) {
                    targetList.ungroupedTabs.push({
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    });
                  }
                  totalMergedCount++;
                } else {
                  const normalizedUrl = normalizeUrl(tab.url);
                  if (!existingUrls.has(normalizedUrl)) {
                    const newUngroupItem = {
                      type: 'ungroup',
                      id: generateListId(),
                      pinned: Boolean(tab.pinned),
                      tabs: [{
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      }]
                    };
                    if (targetList.items) {
                      targetList.items.push(newUngroupItem);
                    }
                    // 向後兼容：也添加到 ungroupedTabs
                    if (targetList.ungroupedTabs) {
                      targetList.ungroupedTabs.push({
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      });
                    }
                    existingUrls.add(normalizedUrl);
                    totalMergedCount++;
                  }
                }
              }
            });
          } else {
            // 向後兼容：使用舊結構
            // 處理來源清單的群組
            if (sourceList.groups && Array.isArray(sourceList.groups)) {
              sourceList.groups.forEach((sourceGroup) => {
                if (!sourceGroup.tabs || sourceGroup.tabs.length === 0) {
                  return; // 跳過空群組
                }
                
                // 檢查目標清單是否有同名群組
                const existingGroup = findGroupByName(targetList, sourceGroup.name);
                
                if (existingGroup) {
                  // 找到同名群組，合併分頁到該群組
                  const addedCount = mergeTabsIntoGroup(existingGroup, sourceGroup.tabs, existingUrls);
                  totalMergedCount += addedCount;
                } else {
                  // 沒找到同名群組，創建新群組
                  // 先過濾分頁（只保留不重複的）
                  const filteredTabs = [];
                  sourceGroup.tabs.forEach((tab) => {
                    if (!tab.url) {
                      // 沒有 URL 的分頁直接加入
                      filteredTabs.push(tab);
                      totalMergedCount++;
                    } else {
                      const normalizedUrl = normalizeUrl(tab.url);
                      if (!existingUrls.has(normalizedUrl)) {
                        filteredTabs.push(tab);
                        existingUrls.add(normalizedUrl);
                        totalMergedCount++;
                      }
                    }
                  });
                  
                  // 如果有不重複的分頁，創建新群組
                  if (filteredTabs.length > 0) {
                    const newGroup = createNewGroup(sourceGroup, filteredTabs);
                    if (targetList.items) {
                      targetList.items.push(newGroup);
                    }
                    if (targetList.groups) {
                      targetList.groups.push(newGroup);
                    }
                  }
                }
              });
            }
            
            // 處理來源清單的 ungroupedTabs
            if (sourceList.ungroupedTabs && Array.isArray(sourceList.ungroupedTabs)) {
              sourceList.ungroupedTabs.forEach((tab) => {
                if (!tab.url) {
                  // 沒有 URL 的分頁直接加入
                  const newUngroupItem = {
                    type: 'ungroup',
                    id: generateListId(),
                    pinned: Boolean(tab.pinned),
                    tabs: [{
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    }]
                  };
                  if (targetList.items) {
                    targetList.items.push(newUngroupItem);
                  }
                  if (targetList.ungroupedTabs) {
                    targetList.ungroupedTabs.push({
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    });
                  }
                  totalMergedCount++;
                } else {
                  const normalizedUrl = normalizeUrl(tab.url);
                  if (!existingUrls.has(normalizedUrl)) {
                    const newUngroupItem = {
                      type: 'ungroup',
                      id: generateListId(),
                      pinned: Boolean(tab.pinned),
                      tabs: [{
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      }]
                    };
                    if (targetList.items) {
                      targetList.items.push(newUngroupItem);
                    }
                    if (targetList.ungroupedTabs) {
                      targetList.ungroupedTabs.push({
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      });
                    }
                    existingUrls.add(normalizedUrl);
                    totalMergedCount++;
                  }
                }
              });
            }
          }
          
          // 排序目標清單
          sortEntireList(targetList);
          
          listToDelete = sourceListId;
        } else if (mergeDirection === 'merge-to-source') {
          // 合併回來：將目標清單合併到來源清單
          // 確保來源清單的結構存在
          // 優先使用新的 items 結構
          if (!sourceList.items) {
            sourceList.items = [];
          }
          // 向後兼容：確保舊結構存在
          if (!sourceList.groups) {
            sourceList.groups = [];
          }
          if (!sourceList.ungroupedTabs) {
            sourceList.ungroupedTabs = [];
          }
          
          // 建立來源清單的 URL 集合（用於去重）
          const existingUrls = collectAllTabsFromList(sourceList);
          
          // 優先使用新的 items 結構
          if (targetList.items && Array.isArray(targetList.items)) {
            targetList.items.forEach((targetItem) => {
              if (targetItem.type === 'group') {
                // 處理群組
                if (!targetItem.tabs || targetItem.tabs.length === 0) {
                  return; // 跳過空群組
                }
                
                // 檢查來源清單是否有同名群組
                const existingGroup = findGroupByName(sourceList, targetItem.name);
                
                if (existingGroup) {
                  // 找到同名群組，合併分頁到該群組
                  const addedCount = mergeTabsIntoGroup(existingGroup, targetItem.tabs, existingUrls);
                  totalMergedCount += addedCount;
                } else {
                  // 沒找到同名群組，創建新群組
                  // 先過濾分頁（只保留不重複的）
                  const filteredTabs = [];
                  targetItem.tabs.forEach((tab) => {
                    if (!tab.url) {
                      // 沒有 URL 的分頁直接加入
                      filteredTabs.push(tab);
                      totalMergedCount++;
                    } else {
                      const normalizedUrl = normalizeUrl(tab.url);
                      if (!existingUrls.has(normalizedUrl)) {
                        filteredTabs.push(tab);
                        existingUrls.add(normalizedUrl);
                        totalMergedCount++;
                      }
                    }
                  });
                  
                  // 如果有不重複的分頁，創建新群組並添加到 items
                  if (filteredTabs.length > 0) {
                    const newGroup = createNewGroup(targetItem, filteredTabs);
                    if (sourceList.items) {
                      sourceList.items.push(newGroup);
                    }
                    // 向後兼容：也添加到 groups
                    if (sourceList.groups) {
                      sourceList.groups.push(newGroup);
                    }
                  }
                }
              } else if (targetItem.type === 'ungroup' && targetItem.tabs && targetItem.tabs.length > 0) {
                // 處理未分組分頁
                const tab = targetItem.tabs[0];
                if (!tab.url) {
                  // 沒有 URL 的分頁直接加入
                  const newUngroupItem = {
                    type: 'ungroup',
                    id: generateListId(),
                    pinned: Boolean(tab.pinned),
                    tabs: [{
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    }]
                  };
                  if (sourceList.items) {
                    sourceList.items.push(newUngroupItem);
                  }
                  // 向後兼容：也添加到 ungroupedTabs
                  if (sourceList.ungroupedTabs) {
                    sourceList.ungroupedTabs.push({
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    });
                  }
                  totalMergedCount++;
                } else {
                  const normalizedUrl = normalizeUrl(tab.url);
                  if (!existingUrls.has(normalizedUrl)) {
                    const newUngroupItem = {
                      type: 'ungroup',
                      id: generateListId(),
                      pinned: Boolean(tab.pinned),
                      tabs: [{
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      }]
                    };
                    if (sourceList.items) {
                      sourceList.items.push(newUngroupItem);
                    }
                    // 向後兼容：也添加到 ungroupedTabs
                    if (sourceList.ungroupedTabs) {
                      sourceList.ungroupedTabs.push({
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      });
                    }
                    existingUrls.add(normalizedUrl);
                    totalMergedCount++;
                  }
                }
              }
            });
          } else {
            // 向後兼容：使用舊結構
            // 處理目標清單的群組
            if (targetList.groups && Array.isArray(targetList.groups)) {
              targetList.groups.forEach((targetGroup) => {
                if (!targetGroup.tabs || targetGroup.tabs.length === 0) {
                  return; // 跳過空群組
                }
                
                // 檢查來源清單是否有同名群組
                const existingGroup = findGroupByName(sourceList, targetGroup.name);
                
                if (existingGroup) {
                  // 找到同名群組，合併分頁到該群組
                  const addedCount = mergeTabsIntoGroup(existingGroup, targetGroup.tabs, existingUrls);
                  totalMergedCount += addedCount;
                } else {
                  // 沒找到同名群組，創建新群組
                  // 先過濾分頁（只保留不重複的）
                  const filteredTabs = [];
                  targetGroup.tabs.forEach((tab) => {
                    if (!tab.url) {
                      // 沒有 URL 的分頁直接加入
                      filteredTabs.push(tab);
                      totalMergedCount++;
                    } else {
                      const normalizedUrl = normalizeUrl(tab.url);
                      if (!existingUrls.has(normalizedUrl)) {
                        filteredTabs.push(tab);
                        existingUrls.add(normalizedUrl);
                        totalMergedCount++;
                      }
                    }
                  });
                  
                  // 如果有不重複的分頁，創建新群組
                  if (filteredTabs.length > 0) {
                    const newGroup = createNewGroup(targetGroup, filteredTabs);
                    if (sourceList.items) {
                      sourceList.items.push(newGroup);
                    }
                    if (sourceList.groups) {
                      sourceList.groups.push(newGroup);
                    }
                  }
                }
              });
            }
            
            // 處理目標清單的 ungroupedTabs
            if (targetList.ungroupedTabs && Array.isArray(targetList.ungroupedTabs)) {
              targetList.ungroupedTabs.forEach((tab) => {
                if (!tab.url) {
                  // 沒有 URL 的分頁直接加入
                  const newUngroupItem = {
                    type: 'ungroup',
                    id: generateListId(),
                    pinned: Boolean(tab.pinned),
                    tabs: [{
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    }]
                  };
                  if (sourceList.items) {
                    sourceList.items.push(newUngroupItem);
                  }
                  if (sourceList.ungroupedTabs) {
                    sourceList.ungroupedTabs.push({
                      ...tab,
                      note: tab.note || '',
                      pinned: Boolean(tab.pinned)
                    });
                  }
                  totalMergedCount++;
                } else {
                  const normalizedUrl = normalizeUrl(tab.url);
                  if (!existingUrls.has(normalizedUrl)) {
                    const newUngroupItem = {
                      type: 'ungroup',
                      id: generateListId(),
                      pinned: Boolean(tab.pinned),
                      tabs: [{
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      }]
                    };
                    if (sourceList.items) {
                      sourceList.items.push(newUngroupItem);
                    }
                    if (sourceList.ungroupedTabs) {
                      sourceList.ungroupedTabs.push({
                        ...tab,
                        note: tab.note || '',
                        pinned: Boolean(tab.pinned)
                      });
                    }
                    existingUrls.add(normalizedUrl);
                    totalMergedCount++;
                  }
                }
              });
            }
          }
          
          // 排序來源清單
          sortEntireList(sourceList);
          
          listToDelete = targetListId;
        } else {
          sendResponse({ status: 'error', message: '無效的合併方向' });
          return;
        }
        
        // 刪除對應的清單
        if (listToDelete) {
          const deleteIndex = lists.findIndex((l) => l.id === listToDelete);
          if (deleteIndex !== -1) {
            lists.splice(deleteIndex, 1);
            // 如果刪除的是當前清單，更新 currentListId
            if (currentListId === listToDelete) {
              currentListId = lists[0]?.id ?? null;
            }
          }
        }
        
        // 儲存狀態
        await saveState();
        
        sendResponse({
          status: 'ok',
          lists,
          currentListId,
          mergedCount: totalMergedCount,
          deletedListId: listToDelete
        });
      } catch (error) {
        console.error('Failed to merge lists:', error);
        sendResponse({ status: 'error', message: '合併清單失敗' });
      }
    });
    return true;
  }

  if (message?.type === 'reorder-list-tabs') {
    ensureState().then(async () => {
      const {
        listId,
        items: reorderedItems,
        tabs: reorderedTabs,
        groups: reorderedGroups,
        ungroupedTabs: reorderedUngroupedTabs,
      } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const isStashList = listId === STASH_LIST_ID || list.isStash === true;

      // 優先使用新結構（items）
      if (Array.isArray(reorderedItems)) {
        list.items = reorderedItems.map((item) => {
          if (item.type === 'group') {
            return {
              ...item,
              pinned: Boolean(item.pinned),
              tabs: (item.tabs || []).map((tab) => ({
                ...tab,
                note: tab.note || '',
                pinned: Boolean(tab.pinned),
              }))
            };
          } else if (item.type === 'ungroup') {
            return {
              ...item,
              pinned: Boolean(item.pinned),
              tabs: (item.tabs || []).map((tab) => ({
                ...tab,
                note: tab.note || '',
                pinned: Boolean(tab.pinned),
              }))
            };
          }
          return item;
        });
      } else if (isStashList) {
        // 暫存清單：向後兼容舊結構
        if (Array.isArray(reorderedUngroupedTabs)) {
          list.ungroupedTabs = reorderedUngroupedTabs.map((tab) => ({
            ...tab,
            note: tab.note || '',
            pinned: Boolean(tab.pinned),
          }));
        } else if (Array.isArray(reorderedTabs)) {
          list.ungroupedTabs = reorderedTabs.map((tab) => ({
            ...tab,
            note: tab.note || '',
            pinned: Boolean(tab.pinned),
          }));
        }
        list.groups = [];
      } else {
        // 一般清單：向後兼容舊結構
        if (Array.isArray(reorderedGroups)) {
          list.groups = reorderedGroups.map((group) => ({
            ...group,
            pinned: Boolean(group.pinned),
            tabs: (group.tabs || []).map((tab) => ({
              ...tab,
              note: tab.note || '',
              pinned: Boolean(tab.pinned),
            })),
          }));
        }

        if (Array.isArray(reorderedUngroupedTabs)) {
          list.ungroupedTabs = reorderedUngroupedTabs.map((tab) => ({
            ...tab,
            note: tab.note || '',
            pinned: Boolean(tab.pinned),
          }));
        }
      }

      await saveState();
      
      // 如果更新的是暫存清單，更新 badge
      if (isStashList) {
        await updateStashBadge();
      }
      
      sendResponse({
        status: 'ok',
        lists,
        currentListId
      });
    }).catch((error) => {
      console.error('Failed to persist tabs order:', error);
      sendResponse({ status: 'error', message: '無法儲存排序' });
    });
    return true;
  }

  if (message?.type === 'add-tab-entry') {
    ensureState().then(() => {
      const { listId, tab, groupId } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const newTab = {
        id: generateListId(),
        title: tab.title || '未命名分頁',
        url: tab.url,
        pinned: Boolean(tab.pinned),
        note: tab.note || ''
      };

      // 確保 list.items 存在
      if (!list.items) {
        list.items = [];
      }

      // 優先使用最新結構（items）
      if (list.items && Array.isArray(list.items)) {
        if (groupId) {
          // 添加到群組
          const groupItemIndex = list.items.findIndex(item => item.type === 'group' && item.id === groupId);
          if (groupItemIndex === -1) {
            sendResponse({ status: 'error', message: 'Group not found' });
            return;
          }
          const groupItem = list.items[groupItemIndex];
          groupItem.tabs.push(newTab);
        } else {
          // 添加到未分組分頁（創建新的 ungroup item）
          const ungroupItem = {
            type: 'ungroup',
            id: generateListId(),
            pinned: Boolean(newTab.pinned),
            tabs: [newTab]
          };
          list.items.push(ungroupItem);
        }
      } else {
        // 向後兼容：使用舊結構
        if (groupId) {
          const targetGroup = findGroupInList(list, groupId);
          if (!targetGroup) {
            sendResponse({ status: 'error', message: 'Group not found' });
            return;
          }
          targetGroup.tabs.push(newTab);
        } else {
          // Add to ungrouped tabs
          if (!list.ungroupedTabs) {
            list.ungroupedTabs = [];
          }
          list.ungroupedTabs.push(newTab);
        }
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            lists,
            currentListId,
          })
        )
        .catch((error) => {
          console.error('Failed to persist new tab:', error);
          sendResponse({ status: 'error', message: '無法新增分頁' });
        });
    });
    return true;
  }

  if (message?.type === 'update-tab-note') {
    ensureState().then(() => {
      const { listId, location, note } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const found = getTabByLocation(list, location);
      if (!found) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      found.tab.note = note || '';

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist tab note:', error);
          sendResponse({ status: 'error', message: '無法更新備註' });
        });
    });
    return true;
  }

  if (message?.type === 'update-tab-title') {
    ensureState().then(() => {
      const { listId, location, title } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const found = getTabByLocation(list, location);
      if (!found) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      // 如果提供了 title，使用它（允許空字串）；否則保持原值
      if (title !== undefined && title !== null) {
        found.tab.title = title.trim();
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist tab title:', error);
          sendResponse({ status: 'error', message: '無法更新分頁名稱' });
        });
    });
    return true;
  }

  if (message?.type === 'toggle-group-pin') {
    ensureState().then(() => {
      const { listId, groupId, pinned } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      // 優先使用最新結構（items）
      if (list.items && Array.isArray(list.items)) {
        const groupItemIndex = list.items.findIndex(item => item.type === 'group' && item.id === groupId);
        if (groupItemIndex === -1) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        
        const groupItem = list.items[groupItemIndex];
        const shouldPin = pinned !== undefined ? pinned : !groupItem.pinned;
        
        // 更新釘選狀態
        groupItem.pinned = shouldPin;
        
        // 從 items 中移除
        list.items.splice(groupItemIndex, 1);
        
        // 重新插入到正確位置
        if (shouldPin) {
          // 釘選：移動到最前面
          list.items.unshift(groupItem);
        } else {
          // 取消釘選：移動到最後一個已釘選 item 之後
          let insertIndex = 0;
          while (insertIndex < list.items.length) {
            const currentItem = list.items[insertIndex];
            if (currentItem.pinned) {
              insertIndex++;
            } else {
              break;
            }
          }
          list.items.splice(insertIndex, 0, groupItem);
        }
      } else {
        // 向後兼容：使用舊結構
        const group = findGroupInList(list, groupId);
        if (!group) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        group.pinned = pinned !== undefined ? pinned : !group.pinned;
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group pin:', error);
          sendResponse({ status: 'error', message: '無法更新群組釘選' });
        });
    });
    return true;
  }

  if (message?.type === 'delete-group') {
    ensureState().then(() => {
      const { listId, groupId } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      // 優先使用最新結構（items）
      if (list.items && Array.isArray(list.items)) {
        const itemIndex = list.items.findIndex(item => item.type === 'group' && item.id === groupId);
        if (itemIndex === -1) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        list.items.splice(itemIndex, 1);
      } else {
        // 向後兼容：使用舊結構
        const groupIndex = list.groups?.findIndex((g) => g.id === groupId) ?? -1;
        if (groupIndex === -1) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        list.groups.splice(groupIndex, 1);
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group delete:', error);
          sendResponse({ status: 'error', message: '無法刪除群組' });
        });
    });
    return true;
  }

  if (message?.type === 'update-group-name') {
    ensureState().then(() => {
      const { listId, groupId, newName } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      // 優先使用最新結構（items）
      if (list.items && Array.isArray(list.items)) {
        const groupItem = list.items.find(item => item.type === 'group' && item.id === groupId);
        if (!groupItem) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        groupItem.name = newName.trim() || groupItem.name;
      } else {
        // 向後兼容：使用舊結構
        const group = findGroupInList(list, groupId);
        if (!group) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        group.name = newName.trim() || group.name;
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group name:', error);
          sendResponse({ status: 'error', message: '無法更新群組名稱' });
        });
    });
    return true;
  }

  if (message?.type === 'update-group-color') {
    ensureState().then(() => {
      const { listId, groupId, color } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      // 優先使用最新結構（items）
      if (list.items && Array.isArray(list.items)) {
        const groupItem = list.items.find(item => item.type === 'group' && item.id === groupId);
        if (!groupItem) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        groupItem.color = color || groupItem.color;
      } else {
        // 向後兼容：使用舊結構
        const group = findGroupInList(list, groupId);
        if (!group) {
          sendResponse({ status: 'error', message: 'Group not found' });
          return;
        }
        group.color = color || group.color;
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist group color:', error);
          sendResponse({ status: 'error', message: '無法更新群組顏色' });
        });
    });
    return true;
  }

  if (message?.type === 'create-group') {
    ensureState().then(() => {
      const { listId, name, color } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      // 確保 list.items 存在
      if (!list.items) {
        list.items = [];
      }

      // 優先使用最新結構（items）
      if (list.items && Array.isArray(list.items)) {
        // 創建新的群組 item
        const newGroupItem = {
          type: 'group',
          id: generateListId(),
          name: name || '未命名',
          color: color || 'grey',
          pinned: false,
          tabs: []
        };

        // 將新群組放在最前面（陣列最前面）
        list.items.unshift(newGroupItem);

        saveState()
          .then(() =>
            sendResponse({
              status: 'ok',
              list,
              allLists: lists,
              group: {
                id: newGroupItem.id,
                name: newGroupItem.name,
                color: newGroupItem.color,
                tabs: [],
                pinned: false
              }
            })
          )
          .catch((error) => {
            console.error('Failed to create group:', error);
            sendResponse({ status: 'error', message: '無法建立群組' });
          });
      } else {
        // 向後兼容：使用舊結構
        if (!list.groups) {
          list.groups = [];
        }
        if (!list.ungroupedTabs) {
          list.ungroupedTabs = [];
        }

        // 創建新群組
        const newGroup = {
          id: generateListId(),
          chromeGroupId: null,
          name: name || '未命名',
          color: color || 'grey',
          tabs: [],
          pinned: false,
          _insertAfterUngroupedIndex: 0  // 設置為 0，讓群組顯示在最上方（第一個未分組分頁之前）
        };

        // 將新群組放在最上方（陣列最前面）
        list.groups.unshift(newGroup);

        saveState()
          .then(() =>
            sendResponse({
              status: 'ok',
              list,
              allLists: lists,
              group: newGroup
            })
          )
          .catch((error) => {
            console.error('Failed to create group:', error);
            sendResponse({ status: 'error', message: '無法建立群組' });
          });
      }
    });
    return true;
  }

  if (message?.type === 'move-tab-to-group') {
    ensureState().then(() => {
      const { listId, tabUrl, targetGroupId } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      const found = findTabInList(list, tabUrl);
      if (!found) {
        sendResponse({ status: 'error', message: 'Tab not found' });
        return;
      }

      // Remove from old location
      if (found.isUngrouped) {
        list.ungroupedTabs.splice(found.tabIndex, 1);
      } else {
        found.group.tabs.splice(found.tabIndex, 1);
      }

      // Add to new location
      if (targetGroupId === null || targetGroupId === undefined) {
        // Move to ungrouped
        if (!list.ungroupedTabs) {
          list.ungroupedTabs = [];
        }
        list.ungroupedTabs.push(found.tab);
      } else {
        // Move to group
        const targetGroup = findGroupInList(list, targetGroupId);
        if (!targetGroup) {
          sendResponse({ status: 'error', message: 'Target group not found' });
          return;
        }
        targetGroup.tabs.push(found.tab);
      }

      saveState()
        .then(() =>
          sendResponse({
            status: 'ok',
            list,
            allLists: lists
          })
        )
        .catch((error) => {
          console.error('Failed to persist tab move:', error);
          sendResponse({ status: 'error', message: '無法移動分頁' });
        });
    });
    return true;
  }

  if (message?.type === 'move-item-to-list') {
    ensureState().then(async () => {
      try {
        const { sourceListId, targetListId, itemType, location, groupId, group } = message;
        
        const sourceList = lists.find((l) => l.id === sourceListId);
        const targetList = lists.find((l) => l.id === targetListId);
        
        if (!sourceList || !targetList) {
          sendResponse({ status: 'error', message: '找不到清單' });
          return;
        }
        
        // 確保來源清單有 items 陣列（如果沒有，進行遷移）
        if (!sourceList.items || !Array.isArray(sourceList.items)) {
          const migratedSourceList = migrateToNewStructure(sourceList);
          sourceList.items = migratedSourceList.items || [];
        }
        
        // 確保目標清單有 items 陣列
        if (!targetList.items || !Array.isArray(targetList.items)) {
          const migratedTargetList = migrateToNewStructure(targetList);
          targetList.items = migratedTargetList.items || [];
        }
        
        if (itemType === 'tab') {
          // 移動分頁
          if (!location) {
            sendResponse({ status: 'error', message: '缺少位置資訊' });
            return;
          }
          
          // 從來源清單獲取分頁
          const tabResult = getTabByLocation(sourceList, location);
          if (!tabResult || !tabResult.tab) {
            sendResponse({ status: 'error', message: '找不到分頁' });
            return;
          }
          
          const tab = tabResult.tab;
          
          // 從來源清單移除分頁
          const removeResult = removeTabByLocation(sourceList, location);
          if (!removeResult.removed) {
            sendResponse({ status: 'error', message: '無法從來源清單移除分頁' });
            return;
          }
          
          // 在目標清單的 items 最後，建立新的 ungroup item，並放入分頁
          const newUngroupItem = {
            type: 'ungroup',
            id: generateListId(),
            pinned: false,
            tabs: [tab]
          };
          targetList.items.push(newUngroupItem);
          
        } else if (itemType === 'group') {
          // 移動群組
          if (!groupId) {
            sendResponse({ status: 'error', message: '缺少群組 ID' });
            return;
          }
          
          // 從來源清單找到群組 item
          let groupItem = null;
          let groupItemIndex = -1;
          
          // 確保 sourceList.items 存在（已經在上面確保了）
          for (let i = 0; i < sourceList.items.length; i++) {
            if (sourceList.items[i].type === 'group' && sourceList.items[i].id === groupId) {
              groupItem = sourceList.items[i];
              groupItemIndex = i;
              break;
            }
          }
          
          if (!groupItem) {
            sendResponse({ status: 'error', message: '找不到群組' });
            return;
          }
          
          // 從來源清單移除群組 item
          sourceList.items.splice(groupItemIndex, 1);
          
          // 直接加入目標清單 items 最後
          targetList.items.push(groupItem);
        } else {
          sendResponse({ status: 'error', message: '無效的項目類型' });
          return;
        }
        
        // 保存狀態
        await saveState();
        
        sendResponse({
          status: 'ok',
          lists: lists,
          currentListId: currentListId
        });
      } catch (error) {
        console.error('移動項目失敗:', error);
        sendResponse({ status: 'error', message: error.message || '無法移動項目' });
      }
    });
    return true;
  }

  if (message?.type === 'mark-shared-info') {
    ensureState().then(() => {
      const { listId, sharedInfo } = message;
      const list = lists.find((l) => l.id === listId);

      if (!list) {
        sendResponse({ status: 'error', message: 'List not found' });
        return;
      }

      list.sharedInfo = sharedInfo || null;

      saveState()
        .then(() => sendResponse({ status: 'ok', list, allLists: lists }))
        .catch((error) => {
          console.error('Failed to persist shared info:', error);
          sendResponse({ status: 'error', message: '無法更新分享狀態' });
        });
    });
    return true;
  }

  // 取得暫存清單 ID
  if (message?.type === 'get-stash-list-id') {
    ensureState().then(() => {
      const stashList = ensureStashList();
      saveState().then(() => {
        sendResponse({ status: 'ok', stashListId: stashList.id, stashList });
      });
    });
    return true;
  }

  // 新增項目到暫存清單
  if (message?.type === 'add-to-stash') {
    ensureState().then(() => {
      const { tab } = message;
      
      if (!tab || !tab.url) {
        sendResponse({ status: 'error', message: '缺少必要的分頁資訊' });
        return;
      }

      const stashList = ensureStashList();
      
      // 確保 items 陣列存在
      if (!stashList.items || !Array.isArray(stashList.items)) {
        stashList.items = [];
      }
      
      // 檢查是否已存在相同 URL（在 items 陣列中查找 ungroup 類型的 item）
      const existingItemIndex = stashList.items.findIndex(
        (item) => item.type === 'ungroup' && item.tabs && item.tabs.length > 0 && item.tabs[0].url === tab.url
      );
      
      if (existingItemIndex !== -1) {
        // 如果已存在，更新標題和 favIconUrl（可能標題或 favicon 有變化）
        const existingItem = stashList.items[existingItemIndex];
        if (existingItem.tabs && existingItem.tabs.length > 0) {
          existingItem.tabs[0].title = tab.title || existingItem.tabs[0].title;
          existingItem.tabs[0].favIconUrl = tab.favIconUrl || existingItem.tabs[0].favIconUrl || undefined;
        }
        saveState()
          .then(async () => {
            await updateStashBadge();
            sendResponse({
              status: 'ok',
              message: '已更新暫存清單中的項目',
              list: stashList,
              lists,
              currentListId
            });
          })
          .catch((error) => {
            console.error('Failed to persist update stash:', error);
            sendResponse({ status: 'error', message: '無法更新暫存清單' });
          });
        return;
      }

      // 新增新項目：創建 ungroup item
      const newItem = {
        type: 'ungroup',
        id: Date.now().toString(36) + Math.random().toString(36).slice(2), // 使用與 storage.js 相同的 ID 生成邏輯
        pinned: false,
        tabs: [{
          title: tab.title || '未命名分頁',
          url: tab.url,
          pinned: false,
          note: '',
          favIconUrl: tab.favIconUrl || undefined
        }]
      };

      stashList.items.push(newItem);

      saveState()
        .then(async () => {
          await updateStashBadge();
          sendResponse({
            status: 'ok',
            message: '已加入暫存清單',
            list: stashList,
            lists,
            currentListId
          });
        })
        .catch((error) => {
          console.error('Failed to persist add to stash:', error);
          sendResponse({ status: 'error', message: '無法加入暫存清單' });
        });
    });
    return true;
  }

  // 取得書籤樹結構
  if (message?.type === 'get-bookmarks-tree') {
    ensureState().then(async () => {
      try {
        const bookmarksTree = await chrome.bookmarks.getTree();
        sendResponse({ status: 'ok', bookmarksTree });
      } catch (error) {
        console.error('Failed to get bookmarks tree:', error);
        sendResponse({ status: 'error', message: '無法取得書籤資料' });
      }
    });
    return true;
  }

  // 取得特定書籤節點的子項目
  if (message?.type === 'get-bookmark-children') {
    ensureState().then(async () => {
      try {
        const { bookmarkId } = message;
        if (!bookmarkId) {
          sendResponse({ status: 'error', message: '缺少書籤 ID' });
          return;
        }
        
        const children = await chrome.bookmarks.getChildren(bookmarkId);
        sendResponse({ status: 'ok', children });
      } catch (error) {
        console.error('Failed to get bookmark children:', error);
        sendResponse({ status: 'error', message: '無法取得書籤子項目' });
      }
    });
    return true;
  }

  // 取得特定書籤節點
  if (message?.type === 'get-bookmark') {
    ensureState().then(async () => {
      try {
        const { bookmarkIds } = message;
        if (!bookmarkIds || !Array.isArray(bookmarkIds)) {
          sendResponse({ status: 'error', message: '缺少書籤 ID 陣列' });
          return;
        }
        
        const bookmarks = await chrome.bookmarks.get(bookmarkIds);
        sendResponse({ status: 'ok', bookmarks });
      } catch (error) {
        console.error('Failed to get bookmarks:', error);
        sendResponse({ status: 'error', message: '無法取得書籤資料' });
      }
    });
    return true;
  }

  // 移除重複項目
  if (message?.type === 'remove-duplicate-tabs') {
    ensureState().then(async () => {
      try {
        const { targetListId, action, duplicates } = message;
        
        if (!targetListId || !action || !Array.isArray(duplicates)) {
          sendResponse({ status: 'error', message: '缺少必要的參數' });
          return;
        }

        const targetList = lists.find((l) => l.id === targetListId);
        if (!targetList) {
          sendResponse({ status: 'error', message: '找不到目標清單' });
          return;
        }

        let removedCount = 0;
        const affectedLists = new Set([targetListId]);

        if (action === 'remove-from-target') {
          // 從目標清單移除重複項目
          // 優先使用新的 items 結構，使用 itemId 和 tabUrl 進行匹配
          
          if (targetList.items && Array.isArray(targetList.items)) {
            // 使用新的 items 結構
            // 從後往前遍歷，避免索引變化問題
            for (let i = targetList.items.length - 1; i >= 0; i--) {
              const item = targetList.items[i];
              
              if (item.type === 'ungroup' && item.tabs.length > 0) {
                // 未分組分頁：檢查是否在 duplicates 列表中
                const tab = item.tabs[0];
                const shouldRemove = duplicates.some(dup => {
                  const loc = dup.targetLocation;
                  if (loc.locationType !== 'ungrouped') return false;
                  
                  // 優先使用 itemId 匹配（最可靠）
                  if (loc.itemId && item.id === loc.itemId) {
                    return true;
                  }
                  // 其次使用 tabUrl 匹配
                  if (tab.url && dup.tab.url === tab.url) {
                    return true;
                  }
                  return false;
                });
                
                if (shouldRemove) {
                  targetList.items.splice(i, 1);
                  removedCount++;
                }
              } else if (item.type === 'group') {
                // 群組內分頁：先收集需要移除的 tab URLs，然後從後往前移除
                const tabsToRemove = new Set();
                duplicates.forEach(dup => {
                  const loc = dup.targetLocation;
                  if (loc.locationType === 'group' && loc.groupId === item.id && dup.tab.url) {
                    tabsToRemove.add(dup.tab.url);
                  }
                });
                
                // 從後往前移除匹配的 tab
                if (tabsToRemove.size > 0) {
                  for (let j = item.tabs.length - 1; j >= 0; j--) {
                    if (tabsToRemove.has(item.tabs[j].url)) {
                      item.tabs.splice(j, 1);
                      removedCount++;
                    }
                  }
                }
              }
            }
          } else {
            // 向後兼容：使用舊結構
            // 按 locationType 分組，然後從後往前移除
            
            // 收集 ungroupedTabs 的索引
            const ungroupedIndices = [];
            // 收集群組中的索引：Map<groupIndex, Set<tabIndex>>
            const groupIndicesMap = new Map();
            
            duplicates.forEach(dup => {
              const loc = dup.targetLocation;
              if (loc.locationType === 'ungrouped') {
                ungroupedIndices.push(loc.tabIndex);
              } else if (loc.locationType === 'group' && loc.groupIndex !== null) {
                const groupIndex = loc.groupIndex;
                if (!groupIndicesMap.has(groupIndex)) {
                  groupIndicesMap.set(groupIndex, []);
                }
                groupIndicesMap.get(groupIndex).push(loc.tabIndex);
              }
            });
            
            // 從後往前移除 ungroupedTabs
            if (targetList.ungroupedTabs && ungroupedIndices.length > 0) {
              ungroupedIndices.sort((a, b) => b - a).forEach(index => {
                if (index >= 0 && index < targetList.ungroupedTabs.length) {
                  targetList.ungroupedTabs.splice(index, 1);
                  removedCount++;
                }
              });
            }
            
            // 從後往前移除各群組中的分頁
            groupIndicesMap.forEach((tabIndices, groupIndex) => {
              const group = targetList.groups?.[groupIndex];
              if (group && group.tabs) {
                tabIndices.sort((a, b) => b - a).forEach(tabIndex => {
                  if (tabIndex >= 0 && tabIndex < group.tabs.length) {
                    group.tabs.splice(tabIndex, 1);
                    removedCount++;
                  }
                });
              }
            });
          }
        } else if (action === 'remove-from-others') {
          // 從其他清單移除重複項目
          // 先收集每個清單要移除的位置資訊
          const listLocationsToRemove = new Map(); // Map<listId, Array<{location, tab}>>
          
          duplicates.forEach(dup => {
            dup.otherLists.forEach(otherListInfo => {
              const listId = otherListInfo.listId;
              if (!listLocationsToRemove.has(listId)) {
                listLocationsToRemove.set(listId, []);
              }
              listLocationsToRemove.get(listId).push({
                location: otherListInfo.location,
                tab: otherListInfo.tab
              });
            });
          });
          
          // 對每個清單，使用 itemId 和 tabUrl 進行匹配移除
          listLocationsToRemove.forEach((locationTabs, listId) => {
            const otherList = lists.find((l) => l.id === listId);
            if (!otherList) return;
            
            let hasRemoved = false;
            
            if (otherList.items && Array.isArray(otherList.items)) {
              // 使用新的 items 結構
              // 從後往前遍歷，避免索引變化問題
              for (let i = otherList.items.length - 1; i >= 0; i--) {
                const item = otherList.items[i];
                
                if (item.type === 'ungroup' && item.tabs.length > 0) {
                  // 未分組分頁：檢查是否在 locationTabs 列表中
                  const tab = item.tabs[0];
                  const shouldRemove = locationTabs.some(({ location: loc, tab: dupTab }) => {
                    if (loc.locationType !== 'ungrouped') return false;
                    
                    // 優先使用 itemId 匹配（最可靠）
                    if (loc.itemId && item.id === loc.itemId) {
                      return true;
                    }
                    // 其次使用 tabUrl 匹配
                    if (tab.url && dupTab.url === tab.url) {
                      return true;
                    }
                    return false;
                  });
                  
                  if (shouldRemove) {
                    otherList.items.splice(i, 1);
                    removedCount++;
                    hasRemoved = true;
                  }
                } else if (item.type === 'group') {
                  // 群組內分頁：先收集需要移除的 tab URLs，然後從後往前移除
                  const tabsToRemove = new Set();
                  locationTabs.forEach(({ location: loc, tab: dupTab }) => {
                    if (loc.locationType === 'group' && loc.groupId === item.id && dupTab.url) {
                      tabsToRemove.add(dupTab.url);
                    }
                  });
                  
                  // 從後往前移除匹配的 tab
                  if (tabsToRemove.size > 0) {
                    for (let j = item.tabs.length - 1; j >= 0; j--) {
                      if (tabsToRemove.has(item.tabs[j].url)) {
                        item.tabs.splice(j, 1);
                        removedCount++;
                        hasRemoved = true;
                      }
                    }
                  }
                }
              }
            } else {
              // 向後兼容：使用舊結構
              // 收集 ungroupedTabs 的索引
              const ungroupedIndices = [];
              // 收集群組中的索引：Map<groupIndex, Set<tabIndex>>
              const groupIndicesMap = new Map();
              
              locationTabs.forEach(({ location: loc }) => {
                if (loc.locationType === 'ungrouped') {
                  ungroupedIndices.push(loc.tabIndex);
                } else if (loc.locationType === 'group' && loc.groupIndex !== null) {
                  const groupIndex = loc.groupIndex;
                  if (!groupIndicesMap.has(groupIndex)) {
                    groupIndicesMap.set(groupIndex, []);
                  }
                  groupIndicesMap.get(groupIndex).push(loc.tabIndex);
                }
              });
              
              // 從後往前移除 ungroupedTabs
              if (otherList.ungroupedTabs && ungroupedIndices.length > 0) {
                ungroupedIndices.sort((a, b) => b - a).forEach(index => {
                  if (index >= 0 && index < otherList.ungroupedTabs.length) {
                    otherList.ungroupedTabs.splice(index, 1);
                    removedCount++;
                    hasRemoved = true;
                  }
                });
              }
              
              // 從後往前移除各群組中的分頁
              groupIndicesMap.forEach((tabIndices, groupIndex) => {
                const group = otherList.groups?.[groupIndex];
                if (group && group.tabs) {
                  tabIndices.sort((a, b) => b - a).forEach(tabIndex => {
                    if (tabIndex >= 0 && tabIndex < group.tabs.length) {
                      group.tabs.splice(tabIndex, 1);
                      removedCount++;
                      hasRemoved = true;
                    }
                  });
                }
              });
            }
            
            if (hasRemoved) {
              affectedLists.add(listId);
            }
          });
        } else {
          sendResponse({ status: 'error', message: '無效的操作類型' });
          return;
        }

        // 更新所有受影響的清單的狀態（確保資料格式正確）
        const affectedListIds = Array.from(affectedLists);
        for (const listId of affectedListIds) {
          const list = lists.find((l) => l.id === listId);
          if (list) {
            // 確保 ungroupedTabs 格式正確
            if (list.ungroupedTabs) {
              list.ungroupedTabs = list.ungroupedTabs.map((tab) => ({
                ...tab,
                note: tab.note || '',
                pinned: Boolean(tab.pinned)
              }));
            }
            
            // 確保 groups 格式正確
            if (list.groups) {
              list.groups = list.groups.map((group) => ({
                ...group,
                pinned: Boolean(group.pinned),
                tabs: (group.tabs || []).map((tab) => ({
                  ...tab,
                  note: tab.note || '',
                  pinned: Boolean(tab.pinned)
                }))
              }));
            }
          }
        }

        // 如果受影響的清單中包含暫存清單，更新 badge
        if (affectedListIds.includes(STASH_LIST_ID)) {
          await updateStashBadge();
        }

        await saveState();

        sendResponse({
          status: 'ok',
          removedCount,
          affectedLists: affectedListIds,
          lists,
          currentListId
        });
      } catch (error) {
        console.error('Failed to remove duplicate tabs:', error);
        sendResponse({ status: 'error', message: '無法移除重複項目' });
      }
    });
    return true;
  }

  // 從網頁開啟多個分頁
  if (message?.type === 'open-tabs-from-web') {
    // 使用 Promise 包裝整個處理流程，確保 sendResponse 能正確傳遞
    (async () => {
      let responseSent = false;
      const safeSendResponse = (response) => {
        if (!responseSent) {
          responseSent = true;
          sendResponse(response);
        }
      };

      try {
        await ensureState();
        
        const { urls, urlsWithGroups, openInNewWindow } = message;
        
        console.log('[open-tabs-from-web] 收到消息:', {
          hasUrls: !!urls,
          hasUrlsWithGroups: !!urlsWithGroups,
          urlsLength: urls?.length,
          urlsWithGroupsLength: urlsWithGroups?.length,
          openInNewWindow,
          messageKeys: Object.keys(message)
        });
        
        // 向後兼容：如果收到舊格式（只有 urls），轉換為新格式
        let urlsWithGroupsData = urlsWithGroups;
        if (!urlsWithGroupsData && urls && Array.isArray(urls)) {
          console.log('[open-tabs-from-web] 轉換舊格式 urls 為新格式');
          urlsWithGroupsData = urls.map(url => ({
            url: url,
            groupId: null,
            groupName: null,
            groupColor: null
          }));
        }
        
        console.log('[open-tabs-from-web] 處理後的數據:', { 
          urlsWithGroupsCount: urlsWithGroupsData?.length,
          isArray: Array.isArray(urlsWithGroupsData),
          firstItem: urlsWithGroupsData?.[0],
          openInNewWindow 
        });
        
        // 驗證 urlsWithGroups 參數
        if (!Array.isArray(urlsWithGroupsData) || urlsWithGroupsData.length === 0) {
          console.error('[open-tabs-from-web] 數據驗證失敗:', {
            urlsWithGroupsData,
            isArray: Array.isArray(urlsWithGroupsData),
            length: urlsWithGroupsData?.length
          });
          safeSendResponse({ status: 'error', error: '無效的 URL 數據' });
          return;
        }

        // 驗證 URL 格式（基本檢查）
        const validUrlsWithGroups = urlsWithGroupsData.filter(item => {
          if (!item || typeof item.url !== 'string' || !item.url.trim()) {
            return false;
          }
          // 基本 URL 格式檢查
          try {
            new URL(item.url);
            return true;
          } catch {
            return false;
          }
        });

        console.log('[open-tabs-from-web] 有效 URL 數量:', validUrlsWithGroups.length);

        if (validUrlsWithGroups.length === 0) {
          safeSendResponse({ status: 'error', error: '沒有有效的 URL' });
          return;
        }

        let openedCount = 0;

        if (openInNewWindow) {
          // 在新視窗開啟所有分頁（支援群組結構）
          try {
            const urlList = validUrlsWithGroups.map(item => item.url);
            const firstUrl = urlList[0];
            const restUrls = urlList.slice(1);

            // 建立新視窗，使用第一個 URL
            const win = await new Promise((resolve, reject) => {
              chrome.windows.create({ 
                url: firstUrl,
                focused: true,
                type: 'normal'
              }, (w) => {
                const err = chrome.runtime.lastError;
                if (err) {
                  reject(new Error(`無法建立新視窗: ${err.message}`));
                  return;
                }
                resolve(w);
              });
            });

            // 取得第一個分頁
            const firstTab = await new Promise((resolve) => {
              chrome.tabs.query({ windowId: win.id, active: true }, (tabs) => {
                resolve(tabs[0]);
              });
            });

            const createdTabsWithInfo = [];
            if (firstTab) {
              createdTabsWithInfo.push({
                tab: firstTab,
                groupId: validUrlsWithGroups[0]?.groupId || null,
                groupName: validUrlsWithGroups[0]?.groupName || null,
                groupColor: validUrlsWithGroups[0]?.groupColor || null
              });
              openedCount++;
            }

            // 建立其餘分頁
            for (let i = 0; i < restUrls.length; i++) {
              const url = restUrls[i];
              const urlInfo = validUrlsWithGroups[i + 1];
              
              const tab = await new Promise((resolve, reject) => {
                chrome.tabs.create({ 
                  windowId: win.id, 
                  url: url, 
                  active: false 
                }, (t) => {
                  const err = chrome.runtime.lastError;
                  if (err) {
                    reject(new Error(`無法建立分頁: ${err.message}`));
                    return;
                  }
                  resolve(t);
                });
              });
              
              createdTabsWithInfo.push({
                tab: tab,
                groupId: urlInfo?.groupId || null,
                groupName: urlInfo?.groupName || null,
                groupColor: urlInfo?.groupColor || null
              });
              openedCount++;

              // 添加小延遲以避免 API 競態條件
              await new Promise((resolve) => setTimeout(resolve, 50));
            }

            // 等待所有分頁建立完成
            await new Promise((resolve) => setTimeout(resolve, 1000));

            // 建立群組映射
            const groupMap = new Map();
            for (const item of createdTabsWithInfo) {
              const currentTab = await new Promise((resolve) => {
                chrome.tabs.get(item.tab.id, resolve);
              });
              
              if (!currentTab || currentTab.windowId !== win.id) {
                continue;
              }
              
              if (item.groupId) {
                if (!groupMap.has(item.groupId)) {
                  groupMap.set(item.groupId, {
                    name: item.groupName,
                    color: item.groupColor || 'grey',
                    tabIds: []
                  });
                }
                groupMap.get(item.groupId).tabIds.push(currentTab.id);
              }
            }

            // 確保視窗處於焦點狀態
            await new Promise((resolve) => {
              chrome.windows.update(win.id, { focused: true }, resolve);
            });
            await new Promise((resolve) => setTimeout(resolve, 500));

            // 建立群組
            const groupEntries = Array.from(groupMap.entries());
            for (let i = 0; i < groupEntries.length; i++) {
              const [groupId, groupInfo] = groupEntries[i];
              if (groupInfo.tabIds.length === 0) continue;
              
              try {
                // 確認所有分頁都在新視窗中
                const tabDetails = await Promise.all(
                  groupInfo.tabIds.map(id => 
                    new Promise((resolve) => chrome.tabs.get(id, resolve))
                  )
                );
                
                const allInNewWindow = tabDetails.every(t => t && t.windowId === win.id);
                if (!allInNewWindow) {
                  // 如果有分頁不在新視窗，移動它們
                  for (const tab of tabDetails) {
                    if (tab.windowId !== win.id) {
                      await new Promise((resolve) => {
                        chrome.tabs.move(tab.id, { windowId: win.id, index: -1 }, resolve);
                      });
                    }
                  }
                  await new Promise((resolve) => setTimeout(resolve, 300));
                }
                
                const tabIdsToGroup = tabDetails.map(t => t.id);
                
                const chromeGroupId = await new Promise((resolve, reject) => {
                  chrome.tabs.group({ tabIds: tabIdsToGroup }, (id) => {
                    const err = chrome.runtime.lastError;
                    if (err) {
                      reject(err);
                      return;
                    }
                    resolve(id);
                  });
                });
                
                // 等待群組創建完成後再更新
                await new Promise((resolve) => setTimeout(resolve, 300));
                
                await new Promise((resolve) => {
                  chrome.tabGroups.update(chromeGroupId, {
                    title: groupInfo.name,
                    color: groupInfo.color
                  }, resolve);
                });

                // 如果不是最後一個群組，添加額外延遲
                if (i < groupEntries.length - 1) {
                  await new Promise((resolve) => setTimeout(resolve, 200));
                }
              } catch (error) {
                console.error(`[open-tabs-from-web] 建立群組失敗 (groupId: ${groupId}):`, error);
                // 繼續處理其他群組
              }
            }
            
            console.log('[open-tabs-from-web] 在新視窗開啟了', openedCount, '個分頁，群組數量:', groupEntries.length);
            safeSendResponse({ status: 'ok', count: openedCount });
          } catch (newWindowError) {
            console.error('[open-tabs-from-web] 在新視窗開啟分頁時發生錯誤:', newWindowError);
            safeSendResponse({ 
              status: 'error', 
              error: `在新視窗開啟分頁時發生錯誤: ${newWindowError.message}`,
              count: openedCount
            });
          }
        } else {
          // 在目前視窗開啟分頁（支援群組結構）
          try {
            const win = await new Promise((resolve, reject) => {
              chrome.windows.getCurrent({ populate: false }, (win) => {
                const err = chrome.runtime.lastError;
                if (err) {
                  reject(new Error(`無法取得目前視窗: ${err.message}`));
                  return;
                }
                resolve(win);
              });
            });

            console.log('[open-tabs-from-web] 開始建立分頁（支援群組），目標視窗 ID:', win.id);

            // 步驟 1：建立所有分頁
            const createdTabs = [];
            for (const item of validUrlsWithGroups) {
              const tab = await new Promise((tabResolve, tabReject) => {
                chrome.tabs.create({ windowId: win.id, url: item.url, active: false }, (t) => {
                  const tabErr = chrome.runtime.lastError;
                  if (tabErr) {
                    console.error(`[open-tabs-from-web] 建立分頁失敗:`, tabErr);
                    tabReject(new Error(`無法建立分頁: ${tabErr.message}`));
                    return;
                  }
                  tabResolve(t);
                });
              });
              createdTabs.push({
                tab,
                groupId: item.groupId,
                groupName: item.groupName,
                groupColor: item.groupColor,
              });
              openedCount++;
            }

            // 等待所有分頁建立完成
            await new Promise((resolve) => setTimeout(resolve, 500));

            // 步驟 2：建立群組映射
            const groupMap = new Map();
            createdTabs.forEach((item) => {
              if (item.groupId) {
                if (!groupMap.has(item.groupId)) {
                  groupMap.set(item.groupId, {
                    name: item.groupName,
                    color: item.groupColor || 'grey',
                    tabIds: []
                  });
                }
                groupMap.get(item.groupId).tabIds.push(item.tab.id);
              }
            });

            // 步驟 3：建立群組
            const groupEntries = Array.from(groupMap.entries());
            for (let i = 0; i < groupEntries.length; i++) {
              const [groupId, groupInfo] = groupEntries[i];
              if (groupInfo.tabIds.length > 0) {
                try {
                  const chromeGroupId = await new Promise((groupResolve, groupReject) => {
                    chrome.tabs.group({ tabIds: groupInfo.tabIds }, (id) => {
                      const err = chrome.runtime.lastError;
                      if (err) {
                        groupReject(err);
                        return;
                      }
                      groupResolve(id);
                    });
                  });

                  // 等待群組創建完成後再更新（避免競態條件）
                  await new Promise((resolve) => setTimeout(resolve, 300));

                  await new Promise((updateResolve) => {
                    chrome.tabGroups.update(chromeGroupId, {
                      title: groupInfo.name,
                      color: groupInfo.color
                    }, updateResolve);
                  });

                  // 如果不是最後一個群組，添加額外延遲以確保 Chrome API 完全處理完成
                  if (i < groupEntries.length - 1) {
                    await new Promise((resolve) => setTimeout(resolve, 200));
                  }
                } catch (error) {
                  console.error(`[open-tabs-from-web] 建立群組失敗 (groupId: ${groupId}):`, error);
                  // 繼續處理其他群組，不中斷整個流程
                }
              }
            }
            
            console.log('[open-tabs-from-web] 所有分頁建立完成，共', openedCount, '個，群組數量:', groupEntries.length);
            safeSendResponse({ status: 'ok', count: openedCount });
          } catch (tabError) {
            console.error('[open-tabs-from-web] 發生錯誤:', tabError);
            safeSendResponse({ 
              status: 'error', 
              error: `開啟分頁時發生錯誤: ${tabError.message}`,
              count: openedCount // 回傳已成功開啟的數量
            });
          }
        }
      } catch (error) {
        console.error('[open-tabs-from-web] 處理請求時發生錯誤:', error);
        safeSendResponse({ status: 'error', error: `處理請求時發生錯誤: ${error.message}` });
      }
    })();
    
    return true; // 保持訊息通道開啟以支援非同步回應
  }

  // ============================================================================
  // 父清單追蹤機制 - 訊息處理
  // ============================================================================

  // 註冊父清單
  if (message?.type === 'register-parent-list') {
    ensureState().then(async () => {
      try {
        const { windowId, listId } = message;
        
        if (!windowId || !listId) {
          sendResponse({ status: 'error', message: '缺少必要參數' });
          return;
        }

        // First-wins 原則
        if (windowToListMapping.has(windowId)) {
          sendResponse({ status: 'ok' });
          return;
        }

        // 寫入 Mapping 並儲存
        windowToListMapping.set(windowId, listId);
        await saveWindowToListMapping(); // <--- 關鍵新增：持久化
        
        // 立即執行 updateWindowCache
        updateWindowCache(windowId);

        sendResponse({ status: 'ok' });
      } catch (error) {
        console.error('註冊父清單失敗:', error);
        sendResponse({ status: 'error', message: '註冊父清單失敗' });
      }
    });
    return true;
  }

  // 查詢父清單
  if (message?.type === 'get-parent-list') {
    ensureState().then(async () => {
      try {
        let windowId = message.windowId;
        
        // 如果沒有提供 windowId，取得當前視窗
        if (!windowId) {
          try {
            const win = await chrome.windows.getCurrent({ populate: false });
            windowId = win?.id;
          } catch (error) {
            console.error('取得當前視窗失敗:', error);
            sendResponse({ status: 'ok', listId: null, listName: null });
        return;
          }
        }

        if (!windowId) {
          sendResponse({ status: 'ok', listId: null, listName: null });
          return;
        }

        // 確保 Mapping 已載入 (防止 SW 重啟後 Mapping 為空)
        if (windowToListMapping.size === 0) {
            await loadWindowToListMapping();
        }

        // Step 1: 查 windowToListMapping
        let listId = windowToListMapping.get(windowId);
        
        // Step 2: 如果沒找到，嘗試從指紋恢復
        if (!listId) {
          // 確保指紋映射已載入
          if (Object.keys(windowFingerprintMapping).length === 0) {
            await loadWindowMapping();
          }
          listId = await restoreWindowMapping(windowId);
        }

        // 如果有找到，取得清單名稱
        let listName = null;
        if (listId) {
          const list = lists.find((l) => l.id === listId);
          if (list) {
            listName = list.name || '未命名清單';
          } else {
            console.log('[ParentTracking] 查無此清單 ID (可能已被刪除)');
            // 清單已被刪除，清理對應關係
            windowToListMapping.delete(windowId);
            await saveWindowToListMapping(); // <--- 關鍵新增
            windowUrlCache.delete(windowId);
            listId = null;
          }
        }

        sendResponse({ status: 'ok', listId, listName });
      } catch (error) {
        console.error('查詢父清單失敗:', error);
        sendResponse({ status: 'ok', listId: null, listName: null });
      }
    });
    return true;
  }

  // 清除父清單映射
  if (message?.type === 'clear-parent-list') {
    ensureState().then(async () => {
      try {
        let windowId = message.windowId;
        
        // 如果沒有提供 windowId，取得當前視窗
        if (!windowId) {
          try {
            const win = await chrome.windows.getCurrent({ populate: false });
            windowId = win?.id;
          } catch (error) {
            console.error('取得當前視窗失敗:', error);
            sendResponse({ status: 'error', message: '無法取得當前視窗' });
            return;
          }
        }

        if (!windowId) {
          sendResponse({ status: 'error', message: '缺少 windowId' });
          return;
        }

        // 確保 Mapping 已載入
        if (windowToListMapping.size === 0) {
          await loadWindowToListMapping();
        }

        // 清除映射和快取
        if (windowToListMapping.has(windowId)) {
          windowToListMapping.delete(windowId);
          await saveWindowToListMapping();
        }
        windowUrlCache.delete(windowId);

        sendResponse({ status: 'ok' });
      } catch (error) {
        console.error('清除父清單映射失敗:', error);
        sendResponse({ status: 'error', message: '清除父清單映射失敗' });
      }
    });
    return true;
  }

  // 覆蓋父清單
  if (message?.type === 'update-parent-list') {
    ensureState().then(async () => {
      try {
        let windowId = message.windowId;
        const { listId } = message;

        if (!listId) {
          sendResponse({ status: 'error', message: '缺少必要參數' });
        return;
      }

        // 如果沒有提供 windowId，取得當前視窗
        if (!windowId) {
          try {
            const win = await chrome.windows.getCurrent({ populate: false });
            windowId = win?.id;
          } catch (error) {
            console.error('取得當前視窗失敗:', error);
            sendResponse({ status: 'error', message: '無法取得當前視窗' });
            return;
          }
        }

        // 找到要覆蓋的清單
        const listIndex = lists.findIndex((l) => l.id === listId);
        if (listIndex === -1) {
          sendResponse({ status: 'error', message: '找不到該清單' });
          return;
        }

        // 取得當前視窗的所有分頁（類似 create-new-list 的邏輯）
        const tabs = await chrome.tabs.query({ windowId });
        const tabGroups = await chrome.tabGroups.query({ windowId: tabs[0]?.windowId });

        // Create a map of groupId -> group info
        const groupMap = new Map();
        tabGroups.forEach((group) => {
          groupMap.set(group.id, {
            id: group.id,
            name: group.title || '未命名群組',
            color: group.color || 'grey'
          });
        });

        // 按照分頁在視窗中的順序排序
        const sortedTabs = [...tabs].sort((a, b) => (a.index || 0) - (b.index || 0));

        // Organize tabs into groups
        const groupsMap = new Map();
        const ungroupedTabs = [];
        
        // 記錄每個群組第一次出現的位置
        const groupFirstAppearance = new Map();
        let ungroupedCount = 0;

        sortedTabs.forEach((tab) => {
          if (!tab.url) return;

          const normalizedUrl = normalizeUrl(tab.url);
          const tabData = {
            title: tab.title || '未命名分頁',
            url: normalizedUrl,
            note: '',
            pinned: Boolean(tab.pinned),
            favIconUrl: tab.favIconUrl || null // 添加 favicon URL
          };

          if (tab.groupId !== chrome.tabs.TAB_GROUP_ID_NONE && groupMap.has(tab.groupId)) {
            const groupInfo = groupMap.get(tab.groupId);
            if (!groupsMap.has(tab.groupId)) {
              groupsMap.set(tab.groupId, {
        id: generateListId(),
                chromeGroupId: tab.groupId,
                name: groupInfo.name,
                color: groupInfo.color,
                tabs: [],
        pinned: false,
                _insertAfterUngroupedIndex: ungroupedCount
              });
              groupFirstAppearance.set(tab.groupId, ungroupedCount);
            }
            groupsMap.get(tab.groupId).tabs.push(tabData);
          } else {
            ungroupedTabs.push(tabData);
            ungroupedCount++;
          }
        });

        // 轉換為陣列並設置 _insertAfterUngroupedIndex
        const groups = Array.from(groupsMap.values()).map((group) => ({
          ...group,
          _insertAfterUngroupedIndex: groupFirstAppearance.get(group.chromeGroupId)
        }));

        // 用新的分頁資料覆蓋該清單（保留原 ID、名稱、createdAt、sharedInfo 等屬性）
        const originalList = lists[listIndex];
        lists[listIndex] = {
          ...originalList,
          groups,
          ungroupedTabs
        };

        await saveState();

        sendResponse({ status: 'ok', list: lists[listIndex] });
      } catch (error) {
        console.error('覆蓋父清單失敗:', error);
        sendResponse({ status: 'error', message: '覆蓋父清單失敗' });
      }
    });
    return true;
  }
});

// ============================================================================
// 父清單追蹤機制 - 事件監聽
// ============================================================================

// 監聽 tabs 變更（僅針對有父清單的視窗）
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.windowId && windowToListMapping.has(tab.windowId)) {
    updateWindowCache(tab.windowId);
  }
  
  // 備用機制：當 tab 載入完成時，檢查該視窗是否需要恢復父清單
  // 這可以處理從歷史記錄重新開啟視窗的情況（windows.onCreated 可能不會觸發）
  if (changeInfo.status === 'complete' && tab.windowId) {
    // 只處理 normal 類型的視窗，且記憶體中沒有對應關係
    chrome.windows.get(tab.windowId, (win) => {
      if (win && win.type === 'normal' && !windowToListMapping.has(tab.windowId)) {
        // 延遲執行，避免頻繁觸發
        const timerKey = `restore_${tab.windowId}`;
        if (windowCacheDebounceTimers.has(timerKey)) {
          return; // 已經有恢復任務在排隊
        }
        
        const timer = setTimeout(async () => {
          windowCacheDebounceTimers.delete(timerKey);
          // 檢查是否所有 tab 都已載入完成
          try {
            const tabs = await chrome.tabs.query({ windowId: tab.windowId });
            const allLoaded = tabs.every(t => t.status === 'complete');
            if (allLoaded && tabs.length > 0) {
              await restoreWindowMapping(tab.windowId);
            }
          } catch (error) {
            console.error('[ParentTracking] 備用恢復機制失敗:', error);
          }
        }, 2000); // 等待 2 秒，確保所有 tab 都有機會載入
        
        windowCacheDebounceTimers.set(timerKey, timer);
      }
    });
  }
});

chrome.tabs.onCreated.addListener((tab) => {
  if (tab.windowId && windowToListMapping.has(tab.windowId)) {
    updateWindowCache(tab.windowId);
  }
});

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  if (removeInfo.windowId && windowToListMapping.has(removeInfo.windowId)) {
    updateWindowCache(removeInfo.windowId);
  }
});

chrome.tabs.onDetached.addListener((tabId, detachInfo) => {
  if (detachInfo.oldWindowId && windowToListMapping.has(detachInfo.oldWindowId)) {
    updateWindowCache(detachInfo.oldWindowId);
  }
});

chrome.tabs.onAttached.addListener((tabId, attachInfo) => {
  if (attachInfo.newWindowId && windowToListMapping.has(attachInfo.newWindowId)) {
    updateWindowCache(attachInfo.newWindowId);
  }
});

// 視窗關閉處理
chrome.windows.onRemoved.addListener(async (windowId) => {
  // 檢查 windowId 是否在 Mapping 中
  // 注意：這裡如果 SW 重啟，windowToListMapping 又是空的，可能導致無法存指紋
  // 所以這裡也要確保載入
  if (windowToListMapping.size === 0) await loadWindowToListMapping();

  if (!windowToListMapping.has(windowId)) {
    return;
  }

  const listId = windowToListMapping.get(windowId);
  
  // Critical: 不呼叫 tabs.query (會失敗)。直接讀取 windowUrlCache
  const cachedUrls = windowUrlCache.get(windowId);
  
  if (cachedUrls && cachedUrls.length > 0) {
    const fingerprint = generateWindowFingerprint(cachedUrls);
    if (fingerprint) {
      windowFingerprintMapping[fingerprint] = listId;
      await saveWindowMapping();
    }
  }

  // 清理記憶體
  windowToListMapping.delete(windowId);
  await saveWindowToListMapping(); // <--- 關鍵新增：同步刪除狀態
  windowUrlCache.delete(windowId);
  
  // 清理 debounce 計時器
  const timer = windowCacheDebounceTimers.get(windowId);
  if (timer) {
    clearTimeout(timer);
    windowCacheDebounceTimers.delete(windowId);
  }
});

// 視窗建立時自動恢復父清單（主要機制）
chrome.windows.onCreated.addListener(async (win) => {
  // 只處理 normal 類型的視窗（排除 popup、devtools 等）
  if (win.type && win.type !== 'normal') {
    return;
  }
  
  // 等待 tab 載入完成（使用 tabs.onUpdated 監聽）
  const windowId = win.id;
  let tabsLoaded = false;
  let loadedTabCount = 0;
  let totalTabCount = 0;

  // 先取得初始 tab 數量
  try {
    const initialTabs = await chrome.tabs.query({ windowId });
    totalTabCount = initialTabs.length;
    
    if (totalTabCount === 0) {
      return; // 沒有 tab，不需要恢復
    }

    // 檢查已載入的 tab
    const loadedTabs = initialTabs.filter(tab => tab.status === 'complete');
    loadedTabCount = loadedTabs.length;

    if (loadedTabCount === totalTabCount && totalTabCount > 0) {
      tabsLoaded = true;
    }
  } catch (error) {
    console.error('取得視窗 tab 失敗:', error);
    return;
  }

  // 如果已經全部載入完成，立即嘗試恢復
  if (tabsLoaded) {
    await restoreWindowMapping(windowId);
    return;
  }

  // 監聽 tab 載入完成
  const checkTabLoaded = async (tabId, changeInfo, tab) => {
    if (!tab || tab.windowId !== windowId) return;
    
    // 只處理 status 變更為 complete 的情況
    if (changeInfo.status === 'complete') {
      // 檢查是否所有 tab 都已載入完成
      try {
        const currentTabs = await chrome.tabs.query({ windowId });
        const currentLoadedTabs = currentTabs.filter(t => t.status === 'complete');
        
        if (currentLoadedTabs.length === currentTabs.length && currentTabs.length > 0) {
          // 所有 tab 都已載入完成，移除監聽器並嘗試恢復
          chrome.tabs.onUpdated.removeListener(checkTabLoaded);
          clearInterval(checkInterval);
          clearTimeout(timeoutTimer);
          await restoreWindowMapping(windowId);
        }
      } catch (error) {
        console.error('[ParentTracking] 檢查 tab 載入狀態失敗:', error);
        chrome.tabs.onUpdated.removeListener(checkTabLoaded);
      }
    }
  };

  // 設定超時（5 秒後停止監聽，因為指紋匹配不需要所有 tab 都載入完成）
  const timeoutTimer = setTimeout(() => {
    chrome.tabs.onUpdated.removeListener(checkTabLoaded);
    clearInterval(checkInterval);
    // 即使超時，也嘗試恢復一次（指紋匹配不需要所有 tab 都載入完成）
    restoreWindowMapping(windowId);
  }, 5000);

  // 開始監聽
  chrome.tabs.onUpdated.addListener(checkTabLoaded);
  
  // 額外檢查：定期檢查 tab 載入狀態（作為備用機制）
  let lastLoadedCount = loadedTabCount;
  let stableCount = 0; // 進度停滯的次數
  
  const checkInterval = setInterval(async () => {
    try {
      const currentTabs = await chrome.tabs.query({ windowId });
      const currentLoadedTabs = currentTabs.filter(t => t.status === 'complete');
      const currentLoadedCount = currentLoadedTabs.length;
      
      // 檢查進度是否有變化
      if (currentLoadedCount === lastLoadedCount) {
        stableCount++;
        
        // 如果進度停滯 3 次（3秒），且至少有一些 tab 已載入，就嘗試恢復
        // 因為某些 tab（如 chrome:// 頁面、PDF）可能永遠不會變成 complete
        if (stableCount >= 3 && currentLoadedCount > 0) {
          clearInterval(checkInterval);
          clearTimeout(timeoutTimer);
          chrome.tabs.onUpdated.removeListener(checkTabLoaded);
          await restoreWindowMapping(windowId);
          return;
        }
      } else {
        stableCount = 0; // 進度有變化，重置計數
        lastLoadedCount = currentLoadedCount;
      }
      
      if (currentLoadedTabs.length === currentTabs.length && currentTabs.length > 0) {
        // 所有 tab 都已載入完成
        clearInterval(checkInterval);
        clearTimeout(timeoutTimer);
        chrome.tabs.onUpdated.removeListener(checkTabLoaded);
        await restoreWindowMapping(windowId);
      }
    } catch (error) {
      console.error('[ParentTracking] 定期檢查失敗:', error);
      clearInterval(checkInterval);
    }
  }, 1000); // 每秒檢查一次
  
  // 5 秒後清除定期檢查（縮短超時時間，因為指紋匹配不需要所有 tab 都載入完成）
  setTimeout(() => {
    clearInterval(checkInterval);
  }, 5000);
});
