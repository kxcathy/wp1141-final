'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { SharedList, TabGroup, WebsiteItem, ListItem } from '@/types';
import styles from './page.module.css';

export default function ListViewPage() {
  const params = useParams();
  const router = useRouter();
  const randomId = params.random_id as string;

  const [list, setList] = useState<SharedList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isChrome, setIsChrome] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date()); // 用於自動更新剩餘時間
  const [isExpired, setIsExpired] = useState(false); // 清單是否已過期
  const [isDeleted, setIsDeleted] = useState(false); // 清單是否已被刪除
  const [isOpeningTabs, setIsOpeningTabs] = useState(false); // 是否正在開啟分頁
  const [openTabsMessage, setOpenTabsMessage] = useState(''); // 開啟分頁的狀態訊息
  const [extensionAvailable, setExtensionAvailable] = useState<boolean | null>(null); // Extension 是否可用（null = 未檢測）
  const [extensionReady, setExtensionReady] = useState(false); // Extension content script 是否已準備好
  const [openMode, setOpenMode] = useState<'current' | 'new'>('current'); // 開啟模式：目前視窗或新視窗
  const [isOptionsOpen, setIsOptionsOpen] = useState(false); // 下拉選單是否開啟

  // 使用 useRef 來保存追蹤狀態（跨渲染保持，防止 React Strict Mode 重複執行）
  const hasTrackedRef = useRef(false);

  // 追蹤頁面瀏覽（使用 useRef 防止 React Strict Mode 重複執行）
  useEffect(() => {
    const trackPageview = async () => {
      // 防止重複執行（React Strict Mode）
      if (hasTrackedRef.current) {
        console.log('[ListView] 已追蹤，跳過重複執行');
        return;
      }

      // 使用 randomId 作為 key，避免同一個清單頁面重複追蹤
      const storageKey = `list_pageview_${randomId}`;
      const tracked = sessionStorage.getItem(storageKey);
      if (tracked) {
        console.log('[ListView] 已在 sessionStorage 中追蹤，跳過');
        hasTrackedRef.current = true; // 同步狀態
        return;
      }
      
      // 在發送請求之前就設置 sessionStorage，防止重複執行
      sessionStorage.setItem(storageKey, 'true');
      hasTrackedRef.current = true;
      
      try {
        const response = await fetch('/api/track/pageview', { method: 'POST' });
        const data = await response.json();
        if (data.success) {
          console.log('[ListView] Pageview tracked:', data.data);
        } else {
          // 如果失敗，清除 sessionStorage 和 ref，允許重試
          sessionStorage.removeItem(storageKey);
          hasTrackedRef.current = false;
          console.error('[ListView] Pageview tracking failed:', data.error);
        }
      } catch (error) {
        // 如果失敗，清除 sessionStorage 和 ref，允許重試
        sessionStorage.removeItem(storageKey);
        hasTrackedRef.current = false;
        console.error('[ListView] Pageview tracking error:', error);
      }
    };
    trackPageview();
  }, [randomId]);

  // 偵測是否為 Chrome 瀏覽器
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const chrome = (window as any).chrome;
      const userAgent = navigator.userAgent;
      setIsChrome(!!chrome || userAgent.includes('Chrome'));
    }
  }, []);

  // 監聽 Extension content script 的消息
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let readyReceived = false;

    const handleMessage = (event: MessageEvent) => {
      // 只處理來自同源的消息
      if (event.origin !== window.location.origin) return;

      if (event.data && event.data.type === 'TAB_ORGANIZER_READY') {
        console.log('[page] Extension content script 已準備好');
        readyReceived = true;
        setExtensionReady(true);
        setExtensionAvailable(true);
      } else if (event.data && event.data.type === 'TAB_ORGANIZER_RESPONSE') {
        console.log('[page] 收到 Extension 回應:', event.data);
        console.log('[page] 回應詳細資訊:', {
          success: event.data.success,
          status: event.data.data?.status,
          error: event.data.data?.error,
          count: event.data.data?.count,
          fullData: event.data.data
        });
        setIsOpeningTabs(false);
        
        if (event.data.success) {
          const count = event.data.data?.count || 0;
          setOpenTabsMessage(`✅ 已開啟 ${count} 個分頁`);
          setTimeout(() => setOpenTabsMessage(''), 3000);
        } else {
          const errorMsg = event.data.data?.error || '未知錯誤';
          console.error('[page] Extension 錯誤:', errorMsg, event.data.data);
          setOpenTabsMessage(`❌ 開啟失敗: ${errorMsg}`);
          setTimeout(() => setOpenTabsMessage(''), 5000);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    
    // 主動請求 Extension 狀態（如果 Extension 已經載入，它會立即回應）
    // 發送一個測試消息來觸發 Extension 回應
    const requestReady = () => {
      window.postMessage(
        { type: 'TAB_ORGANIZER_CHECK_READY' },
        window.location.origin
      );
    };
    
    // 立即請求一次
    requestReady();
    
    // 設置超時，如果 3 秒內沒有收到 READY 消息，視為 Extension 未安裝
    const timeout = setTimeout(() => {
      if (!readyReceived) {
        console.log('[page] Extension 未在 3 秒內回應，視為未安裝');
        setExtensionAvailable(false);
      }
    }, 3000);

    return () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(timeout);
    };
  }, []); // 移除 extensionReady 依賴，只在組件掛載時執行一次

  // 處理點擊外部關閉下拉選單
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest(`.${styles.openListControl}`)) {
        setIsOptionsOpen(false);
      }
    };

    if (isOptionsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOptionsOpen]);

  // 檢查清單狀態的函數
  const checkListStatus = useCallback(async (showLoading = false) => {
    if (!randomId) return;

    if (showLoading) {
      setLoading(true);
    }

    try {
      const response = await fetch(`/api/lists/${randomId}`);
      const data = await response.json();

      if (response.status === 404) {
        // 清單不存在（已被刪除）
        setIsDeleted(true);
        setError('此清單已被刪除');
        setList(null);
        return;
      }

      if (response.status === 410 || (data.error && data.error.includes('過期'))) {
        // 清單已過期
        setIsExpired(true);
        setError('此清單已過期');
        // 保留清單資料但標記為過期
        if (data.data) {
          setList(data.data);
        }
        return;
      }

      if (data.success && data.data) {
        // 清單正常
        setList(data.data);
        setCurrentTime(new Date());
        setIsExpired(false);
        setIsDeleted(false);
        setError('');
      } else {
        setError(data.error || '找不到此清單');
        setIsDeleted(true);
      }
    } catch (err) {
      console.error('檢查清單狀態錯誤:', err);
      // 網路錯誤時不更新狀態，保持現有顯示
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, [randomId]);

  // 取得清單資料（初始載入）
  useEffect(() => {
    const fetchList = async () => {
      if (!randomId) {
        setError('無效的清單 ID');
        setLoading(false);
        return;
      }

      await checkListStatus(true);
    };

    fetchList();
  }, [randomId, checkListStatus]);

  // 自動更新剩餘時間（每秒更新一次）
  useEffect(() => {
    if (!list || isDeleted) return;

    // 立即更新一次
    setCurrentTime(new Date());

    // 設置定時器，每秒更新一次
    const interval = setInterval(() => {
      const now = new Date();
      setCurrentTime(now);

      // 檢查是否已過期
      const expireTime = new Date(list.expireTime);
      if (now >= expireTime && !isExpired) {
        // 清單已過期，立即重新檢查 API 確認狀態
        clearInterval(interval);
        checkListStatus();
      }
    }, 1000); // 每秒更新

    // 清理定時器
    return () => clearInterval(interval);
  }, [list, isDeleted, isExpired, checkListStatus]);

  // 定期檢查清單狀態（每 30 秒檢查一次）
  useEffect(() => {
    if (!randomId || loading || isDeleted) return;

    // 設置定期檢查定時器
    const checkInterval = setInterval(() => {
      checkListStatus(false); // 不顯示載入狀態
    }, 30000); // 每 30 秒檢查一次

    // 清理定時器
    return () => clearInterval(checkInterval);
  }, [randomId, loading, isDeleted, checkListStatus]);

  // 從清單中提取所有 URL（支援新舊結構）
  const getAllUrls = useCallback((list: SharedList): string[] => {
    const urls: string[] = [];
    
    // 優先使用最新結構（items）
    if (list.items && Array.isArray(list.items)) {
      list.items.forEach((item) => {
        if (item.tabs && Array.isArray(item.tabs)) {
          item.tabs.forEach((tab) => {
            if (tab.url && tab.url.trim()) {
              urls.push(tab.url);
            }
          });
        }
      });
      return urls;
    }
    
    // 使用舊結構（groups + ungroupedTabs）
    if (list.groups && Array.isArray(list.groups)) {
      list.groups.forEach((group) => {
        if (group.tabs && Array.isArray(group.tabs)) {
          group.tabs.forEach((tab) => {
            if (tab.url && tab.url.trim()) {
              urls.push(tab.url);
            }
          });
        }
      });
    }
    
    if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs)) {
      list.ungroupedTabs.forEach((tab) => {
        if (tab.url && tab.url.trim()) {
          urls.push(tab.url);
        }
      });
    }
    
    // 向後相容：如果沒有新結構，使用更舊結構
    if (urls.length === 0 && list.websiteList && Array.isArray(list.websiteList)) {
      list.websiteList.forEach((item) => {
        if (item.url && item.url.trim()) {
          urls.push(item.url);
        }
      });
    }
    
    return urls;
  }, []);

  // 計算總分頁數（支援新舊結構）
  const getTotalTabCount = useCallback((list: SharedList): number => {
    // 優先使用最新結構（items）
    if (list.items && Array.isArray(list.items)) {
      let count = 0;
      list.items.forEach((item) => {
        if (item.tabs && Array.isArray(item.tabs)) {
          count += item.tabs.length;
        }
      });
      return count;
    }
    
    // 使用舊結構（groups + ungroupedTabs）
    if ((list.groups && Array.isArray(list.groups)) || 
        (list.ungroupedTabs && Array.isArray(list.ungroupedTabs))) {
      let count = 0;
      if (list.ungroupedTabs) {
        count += list.ungroupedTabs.length;
      }
      if (list.groups) {
        list.groups.forEach((group) => {
          if (group.tabs && Array.isArray(group.tabs)) {
            count += group.tabs.length;
          }
        });
      }
      return count;
    }
    
    // 向後相容：使用更舊結構
    if (list.websiteList && Array.isArray(list.websiteList)) {
      return list.websiteList.length;
    }
    
    return 0;
  }, []);

  // 構建視覺順序（直接從 items 構建，items 陣列的順序即為視覺順序）
  const buildVisualOrder = useCallback((list: SharedList): Array<{ type: 'ungrouped' | 'group'; data: WebsiteItem[] | TabGroup }> => {
    const result: Array<{ type: 'ungrouped' | 'group'; data: WebsiteItem[] | TabGroup }> = [];
    
    // 優先使用最新結構（items）
    if (list.items && Array.isArray(list.items)) {
      list.items.forEach((item) => {
        if (item.type === 'group') {
          // 群組：轉換為 TabGroup 格式
          result.push({
            type: 'group',
            data: {
              id: item.id,
              name: item.name || '未命名群組',
              color: item.color || 'grey',
              tabs: item.tabs || [],
              pinned: item.pinned || false,
            } as TabGroup
          });
        } else if (item.type === 'ungroup') {
          // 未分組分頁：每個 tab 作為一個單獨的項目
          item.tabs.forEach((tab) => {
            result.push({
              type: 'ungrouped',
              data: [tab]
            });
          });
        }
      });
      return result;
    }
    
    // 使用舊結構（groups + ungroupedTabs）- 向後兼容
    if ((list.groups && Array.isArray(list.groups)) || 
        (list.ungroupedTabs && Array.isArray(list.ungroupedTabs))) {
      const ungroupedTabs = list.ungroupedTabs || [];
      const groups = list.groups || [];
      
      // 步驟 1：先對群組按釘選狀態排序（釘選的在前）
      const sortedGroups = [...groups].sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return 0;
      });
      
      // 步驟 2：分離有 _insertAfterUngroupedIndex 和沒有的群組
      const groupsWithInsertPos = sortedGroups.filter(g => g._insertAfterUngroupedIndex !== undefined);
      
      if (groupsWithInsertPos.length > 0) {
        // 步驟 3：建立插入點陣列，按 _insertAfterUngroupedIndex 排序
        const insertPoints = groupsWithInsertPos
          .map((g, idx) => ({
            group: g,
            groupIndex: sortedGroups.indexOf(g),
            pos: g._insertAfterUngroupedIndex!
          }))
          .sort((a, b) => a.pos - b.pos);
        
        let ungroupedIdx = 0;
        const renderedGroupIndices = new Set<number>();
        
        // 步驟 4：依序插入未分組分頁和群組
        for (const insertPoint of insertPoints) {
          // 插入未分組分頁直到達到插入點位置
          while (ungroupedIdx < insertPoint.pos && ungroupedIdx < ungroupedTabs.length) {
            result.push({ type: 'ungrouped', data: [ungroupedTabs[ungroupedIdx]] });
            ungroupedIdx++;
          }
          
          // 插入群組（如果還沒插入過）
          if (!renderedGroupIndices.has(insertPoint.groupIndex)) {
            result.push({ type: 'group', data: insertPoint.group });
            renderedGroupIndices.add(insertPoint.groupIndex);
          }
        }
        
        // 步驟 5：插入剩餘的未分組分頁
        while (ungroupedIdx < ungroupedTabs.length) {
          result.push({ type: 'ungrouped', data: [ungroupedTabs[ungroupedIdx]] });
          ungroupedIdx++;
        }
        
        // 步驟 6：插入沒有 _insertAfterUngroupedIndex 的群組（放在最後）
        sortedGroups.forEach((group, groupIdx) => {
          if (!renderedGroupIndices.has(groupIdx)) {
            result.push({ type: 'group', data: group });
          }
        });
      } else {
        // 如果沒有群組設定 _insertAfterUngroupedIndex，先插入所有未分組分頁，再插入所有群組
        ungroupedTabs.forEach((tab) => {
          result.push({ type: 'ungrouped', data: [tab] });
        });
        sortedGroups.forEach((group) => {
          result.push({ type: 'group', data: group });
        });
      }
      
      return result;
    }
    
    // 向後相容：使用更舊結構
    if (list.websiteList && Array.isArray(list.websiteList)) {
      return list.websiteList.map((item) => ({ type: 'ungrouped' as const, data: [item] }));
    }
    
    return [];
  }, []);

  // 從清單中提取所有 URL 和群組資訊（支援新舊結構）
  // 返回格式：Array<{ url: string; groupId: string | null; groupName: string | null; groupColor: string | null }>
  const getAllUrlsWithGroups = useCallback((list: SharedList): Array<{
    url: string;
    groupId: string | null;
    groupName: string | null;
    groupColor: string | null;
  }> => {
    const result: Array<{
      url: string;
      groupId: string | null;
      groupName: string | null;
      groupColor: string | null;
    }> = [];

    // 使用 buildVisualOrder 來獲取正確的視覺順序
    const visualOrder = buildVisualOrder(list);

    // 按照視覺順序提取 URL 和群組資訊
    visualOrder.forEach((unit) => {
      if (unit.type === 'ungrouped') {
        // 未分組的分頁
        const tabs = unit.data as WebsiteItem[];
        tabs.forEach((tab) => {
          if (tab.url && tab.url.trim()) {
            result.push({
              url: tab.url,
              groupId: null,
              groupName: null,
              groupColor: null,
            });
          }
        });
      } else if (unit.type === 'group') {
        // 群組中的分頁
        const group = unit.data as TabGroup;
        if (group.tabs && Array.isArray(group.tabs)) {
          group.tabs.forEach((tab) => {
            if (tab.url && tab.url.trim()) {
              result.push({
                url: tab.url,
                groupId: group.id,
                groupName: group.name || '未命名群組',
                groupColor: group.color || 'grey',
              });
            }
          });
        }
      }
    });

    return result;
  }, [buildVisualOrder]);

  // 一鍵開啟所有分頁（僅 Chrome）
  const handleOpenAllTabs = async () => {
    if (!list || !isChrome || isOpeningTabs) return;

    const urlsWithGroups = getAllUrlsWithGroups(list);

    if (urlsWithGroups.length === 0) {
      setOpenTabsMessage('清單中沒有網站');
      setTimeout(() => setOpenTabsMessage(''), 3000);
      return;
    }

    setIsOpeningTabs(true);
    setOpenTabsMessage('');

    // 檢查 Extension 是否可用
    if (extensionAvailable === false) {
      setIsOpeningTabs(false);
      setOpenTabsMessage('⚠️ 此功能需要安裝 Tab Organizer Extension');
      setTimeout(() => setOpenTabsMessage(''), 5000);
      return;
    }

    // 透過 window.postMessage 發送訊息給 content script
    try {
      console.log('[handleOpenAllTabs] 準備發送訊息，分頁數量:', urlsWithGroups.length, '開啟模式:', openMode, urlsWithGroups);
      
      window.postMessage(
        {
          type: 'TAB_ORGANIZER_OPEN_TABS',
          urlsWithGroups: urlsWithGroups,
          openInNewWindow: openMode === 'new'
        },
        window.location.origin
      );
    } catch (err: any) {
      setIsOpeningTabs(false);
      setOpenTabsMessage(`❌ 發生錯誤: ${err.message || '未知錯誤'}`);
      setTimeout(() => setOpenTabsMessage(''), 5000);
    }
  };

  // 計算總分頁數和視覺順序
  const totalTabCount = useMemo(() => list ? getTotalTabCount(list) : 0, [list, getTotalTabCount]);
  const visualOrder = useMemo(() => list ? buildVisualOrder(list) : [], [list, buildVisualOrder]);

  // Chrome 顏色映射
  const getChromeColor = (color: string): string => {
    const colorMap: Record<string, string> = {
      grey: '#9ca3af',
      blue: '#3b82f6',
      red: '#ef4444',
      yellow: '#eab308',
      green: '#22c55e',
      pink: '#ec4899',
      purple: '#a855f7',
      cyan: '#06b6d4',
    };
    return colorMap[color] || colorMap.grey;
  };

  // 複製連結
  const handleCopyLink = async () => {
    if (!list) return;

    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      alert('連結已複製到剪貼簿！');
    } catch (err) {
      console.error('複製失敗:', err);
      alert('複製失敗，請手動複製連結');
    }
  };

  // 計算剩餘時間（使用 currentTime 狀態以實現自動更新）
  const getTimeRemaining = (expireTime: Date) => {
    const expire = new Date(expireTime);
    const diff = expire.getTime() - currentTime.getTime();

    if (diff <= 0) {
      return { text: '已過期', className: 'expired' };
    }

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    let text: string;
    let className: string = '';

    // 根據剩餘時間長短顯示不同精度和樣式
    const totalMinutes = Math.floor(diff / (1000 * 60));
    
    if (days > 0) {
      text = `剩餘 ${days} 天 ${hours} 小時`;
    } else if (hours > 0) {
      text = `剩餘 ${hours} 小時 ${minutes} 分鐘`;
    } else if (minutes > 0) {
      text = `剩餘 ${minutes} 分 ${seconds} 秒`;
      // 少於 5 分鐘顯示緊急，否則顯示警告
      className = totalMinutes < 5 ? 'urgent' : 'warning';
    } else {
      text = `剩餘 ${seconds} 秒`;
      // 少於 1 分鐘顯示緊急
      className = 'urgent';
    }

    return { text, className };
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>載入中...</div>
      </div>
    );
  }

  // 如果清單已被刪除或發生錯誤，顯示錯誤訊息
  if (isDeleted || error || !list) {
    return (
      <div className={styles.container}>
        <div className={styles.card}>
          <div className={styles.error}>
            <h2>❌ {error || '找不到此清單'}</h2>
            {isDeleted && (
              <p style={{ marginTop: '1rem', color: '#666' }}>
                此清單可能已被建立者刪除。
              </p>
            )}
            <button onClick={() => router.push('/pages')} className={styles.button}>
              返回搜尋頁
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 如果清單已過期，顯示過期訊息並隱藏內容
  if (isExpired) {
    return (
      <div className={styles.container}>
        <div className={styles.card}>
          <div className={styles.error}>
            <h2>⏰ 此清單已過期</h2>
            <p style={{ marginTop: '1rem', color: '#666' }}>
              此分享清單的有效期限已過，無法再查看內容。
            </p>
            <button onClick={() => router.push('/pages')} className={styles.button}>
              返回搜尋頁
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        {/* 標題區域 */}
        <div className={styles.header}>
          <h1 className={styles.title}>{list.name || '分享清單'}</h1>
          {list.customId && (
            <div className={styles.customId}>
              自訂 ID: <strong>{list.customId}</strong>
            </div>
          )}
          <div className={styles.meta}>
            {(() => {
              const timeInfo = getTimeRemaining(list.expireTime);
              return (
                <span className={`${styles.timeRemaining} ${timeInfo.className ? styles[timeInfo.className] : ''}`}>
                  {timeInfo.text}
                </span>
              );
            })()}
            <button onClick={handleCopyLink} className={styles.copyButton}>
              📋 複製連結
            </button>
          </div>
        </div>

        {/* 操作按鈕 */}
        {isChrome && totalTabCount > 0 && (
          <div className={styles.actions}>
            <div className={styles.openListControl}>
              <button 
                onClick={() => setIsOptionsOpen(!isOptionsOpen)}
                className={styles.openAllButton}
                disabled={isOpeningTabs || extensionAvailable === false}
              >
                {isOpeningTabs ? (
                  '⏳ 正在開啟分頁...'
                ) : (
                  <>
                    🚀 一鍵開啟所有分頁
                    <span className={styles.openModeIndicator}>
                      {openMode === 'current' ? '（目前視窗）' : '（新視窗）'}
                    </span>
                    <span className={styles.dropdownArrow}>▼</span>
                  </>
                )}
              </button>
              {isOptionsOpen && !isOpeningTabs && (
                <div className={styles.openListOptions}>
                  <button
                    className={`${styles.openListOption} ${openMode === 'current' ? styles.active : ''}`}
                    onClick={() => {
                      setOpenMode('current');
                      setIsOptionsOpen(false);
                    }}
                  >
                    目前視窗
                    {openMode === 'current' && ' ✓'}
                  </button>
                  <button
                    className={`${styles.openListOption} ${openMode === 'new' ? styles.active : ''}`}
                    onClick={() => {
                      setOpenMode('new');
                      setIsOptionsOpen(false);
                    }}
                  >
                    新視窗
                    {openMode === 'new' && ' ✓'}
                  </button>
                  <div className={styles.openListDivider} />
                  <button
                    className={styles.openListOption}
                    onClick={() => {
                      setIsOptionsOpen(false);
                      handleOpenAllTabs();
                    }}
                  >
                    立即開啟
                  </button>
                </div>
              )}
            </div>
            {openTabsMessage && (
              <div className={`${styles.openTabsMessage} ${
                openTabsMessage.startsWith('✅') ? styles.success : 
                openTabsMessage.startsWith('❌') ? styles.error : 
                styles.warning
              }`}>
                {openTabsMessage}
              </div>
            )}
            {extensionAvailable === false && !openTabsMessage && (
              <div className={`${styles.openTabsMessage} ${styles.warning}`}>
                ⚠️ 此功能需要安裝 Tab Organizer Extension
              </div>
            )}
          </div>
        )}

        {/* 網站列表 */}
        <div className={styles.listContainer}>
          <h2 className={styles.listTitle}>
            網站列表 ({totalTabCount} 個)
          </h2>
          <div className={styles.contentList}>
            {(() => {
              let currentIndex = 0;
              return visualOrder.map((unit, unitIndex) => {
                if (unit.type === 'ungrouped') {
                  // 未分組分頁
                  const tabs = unit.data as WebsiteItem[];
                  return tabs.map((item, tabIndex) => {
                    currentIndex++;
                    return (
                      <div key={`ungrouped-${unitIndex}-${tabIndex}`} className={styles.websiteItem}>
                        <div className={styles.websiteHeader}>
                          {item.favIconUrl ? (
                            <img 
                              src={item.favIconUrl} 
                              alt="" 
                              className={styles.favicon}
                              onError={(e) => {
                                // 如果 favicon 載入失敗，隱藏圖片並顯示占位符
                                e.currentTarget.style.display = 'none';
                                const placeholder = e.currentTarget.nextElementSibling as HTMLElement;
                                if (placeholder) {
                                  placeholder.style.display = 'inline-block';
                                }
                              }}
                            />
                          ) : null}
                          <span 
                            className={styles.faviconPlaceholder}
                            style={{ display: item.favIconUrl ? 'none' : 'inline-block' }}
                          />
                          <h3 className={styles.websiteTitle}>{item.title}</h3>
                        </div>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.websiteUrl}
                        >
                          {item.url}
                        </a>
                        {item.note && item.note.trim() && (
                          <div className={styles.websiteNote}>
                            {item.note}
                          </div>
                        )}
                      </div>
                    );
                  });
                } else {
                  // 群組
                  const group = unit.data as TabGroup;
                  const groupStartIndex = currentIndex + 1;
                  
                  return (
                    <div key={`group-${group.id}`} className={styles.groupContainer}>
                      <div 
                        className={styles.groupHeader}
                        style={{ borderLeftColor: getChromeColor(group.color) }}
                      >
                        <div className={styles.groupTitleWrapper}>
                          <div 
                            className={styles.groupColorIndicator}
                            style={{ backgroundColor: getChromeColor(group.color) }}
                          />
                          <h3 className={styles.groupTitle}>{group.name}</h3>
                          {group.pinned && <span className={styles.pinnedBadge}>📌</span>}
                        </div>
                        <span className={styles.groupTabCount}>
                          {group.tabs?.length || 0} 個分頁
                        </span>
                      </div>
                      <div className={styles.groupTabs}>
                        {group.tabs?.map((item, tabIndex) => {
                          currentIndex++;
                          return (
                            <div key={`group-${group.id}-tab-${tabIndex}`} className={styles.websiteItem}>
                              <div className={styles.websiteHeader}>
                                {item.favIconUrl ? (
                                  <img 
                                    src={item.favIconUrl} 
                                    alt="" 
                                    className={styles.favicon}
                                    onError={(e) => {
                                      // 如果 favicon 載入失敗，隱藏圖片並顯示占位符
                                      e.currentTarget.style.display = 'none';
                                      const placeholder = e.currentTarget.nextElementSibling as HTMLElement;
                                      if (placeholder) {
                                        placeholder.style.display = 'inline-block';
                                      }
                                    }}
                                  />
                                ) : null}
                                <span 
                                  className={styles.faviconPlaceholder}
                                  style={{ display: item.favIconUrl ? 'none' : 'inline-block' }}
                                />
                                <h3 className={styles.websiteTitle}>{item.title}</h3>
                              </div>
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.websiteUrl}
                              >
                                {item.url}
                              </a>
                              {item.note && item.note.trim() && (
                                <div className={styles.websiteNote}>
                                  {item.note}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                }
              }).flat();
            })()}
          </div>
        </div>

        {/* 返回按鈕 */}
        <div className={styles.footer}>
          <button onClick={() => router.push('/pages')} className={styles.backButton}>
            ← 返回搜尋
          </button>
        </div>
      </div>
    </div>
  );
}


