'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { SharedList } from '@/types';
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

  // 偵測是否為 Chrome 瀏覽器
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const chrome = (window as any).chrome;
      const userAgent = navigator.userAgent;
      setIsChrome(!!chrome || userAgent.includes('Chrome'));
    }
  }, []);

  // 檢測 Extension 是否可用
  const checkExtensionAvailable = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false;
    
    const chrome = (window as any).chrome;
    if (!chrome || !chrome.runtime) {
      return false;
    }

    // 檢查 chrome.runtime 是否存在
    // 注意：在網頁中無法直接檢查 Extension 是否已安裝
    // 但我們可以透過嘗試發送訊息來檢測
    // 如果 Extension 不存在或未註冊 externally_connectable，chrome.runtime.lastError 會被設置
    try {
      return new Promise((resolve) => {
        // 發送一個測試訊息來檢測 Extension 是否可用
        // 使用一個不存在的訊息類型，如果 Extension 存在，它會回傳錯誤但不會設置 lastError
        // 如果 Extension 不存在，chrome.runtime.lastError 會被設置
        chrome.runtime.sendMessage(
          { type: '__test_extension_available__' },
          (response: any) => {
            // 如果 Extension 不存在或未註冊 externally_connectable，lastError 會被設置
            if (chrome.runtime.lastError) {
              resolve(false);
            } else {
              // Extension 存在（即使回傳錯誤也代表 Extension 存在且可通訊）
              resolve(true);
            }
          }
        );
      });
    } catch (err) {
      return false;
    }
  }, []);

  // 初始化時檢測 Extension 是否可用
  useEffect(() => {
    if (isChrome) {
      checkExtensionAvailable().then((available) => {
        setExtensionAvailable(available);
      });
    }
  }, [isChrome, checkExtensionAvailable]);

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

  // 一鍵開啟所有分頁（僅 Chrome）
  const handleOpenAllTabs = async () => {
    if (!list || !isChrome || isOpeningTabs) return;

    // 檢查是否有有效的網站列表
    if (!list.websiteList || list.websiteList.length === 0) {
      setOpenTabsMessage('清單中沒有網站');
      setTimeout(() => setOpenTabsMessage(''), 3000);
      return;
    }

    setIsOpeningTabs(true);
    setOpenTabsMessage('');

    // 檢查 Extension 是否可用
    const extensionAvailableNow = extensionAvailable ?? await checkExtensionAvailable();

    if (extensionAvailableNow) {
      // 透過 Extension API 開啟分頁
      try {
        const chrome = (window as any).chrome;
        const urls = list.websiteList
          .map((item) => item.url)
          .filter((url) => url && url.trim());

        if (urls.length === 0) {
          setOpenTabsMessage('沒有有效的 URL');
          setIsOpeningTabs(false);
          setTimeout(() => setOpenTabsMessage(''), 3000);
          return;
        }

        console.log('[handleOpenAllTabs] 準備發送訊息，URL 數量:', urls.length, urls);
        
        chrome.runtime.sendMessage(
          {
            type: 'open-tabs-from-web',
            urls: urls,
            openInNewWindow: false
          },
          (response: any) => {
            console.log('[handleOpenAllTabs] 收到回應:', response);
            console.log('[handleOpenAllTabs] chrome.runtime.lastError:', chrome.runtime.lastError);
            
            setIsOpeningTabs(false);
            
            if (chrome.runtime.lastError) {
              // Extension 通訊失敗
              console.error('[handleOpenAllTabs] Extension 通訊失敗:', chrome.runtime.lastError);
              setOpenTabsMessage(`無法連接到 Extension: ${chrome.runtime.lastError.message}`);
              setTimeout(() => setOpenTabsMessage(''), 5000);
            } else if (response && response.status === 'ok') {
              // 成功開啟
              const count = response.count || urls.length;
              console.log('[handleOpenAllTabs] 成功開啟', count, '個分頁');
              setOpenTabsMessage(`✅ 已開啟 ${count} 個分頁`);
              setTimeout(() => setOpenTabsMessage(''), 3000);
            } else {
              // Extension 回傳錯誤
              const errorMsg = response?.error || '未知錯誤';
              console.error('[handleOpenAllTabs] Extension 回傳錯誤:', errorMsg);
              setOpenTabsMessage(`❌ 開啟失敗: ${errorMsg}`);
              setTimeout(() => setOpenTabsMessage(''), 5000);
            }
          }
        );
      } catch (err: any) {
        setIsOpeningTabs(false);
        setOpenTabsMessage(`❌ 發生錯誤: ${err.message || '未知錯誤'}`);
        setTimeout(() => setOpenTabsMessage(''), 5000);
      }
    } else {
      // Extension 未安裝或不可用
      setIsOpeningTabs(false);
      setOpenTabsMessage('⚠️ 此功能需要安裝 Tab Organizer Extension');
      setTimeout(() => setOpenTabsMessage(''), 5000);
    }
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
        {isChrome && list.websiteList.length > 0 && (
          <div className={styles.actions}>
            <button 
              onClick={handleOpenAllTabs} 
              className={styles.openAllButton}
              disabled={isOpeningTabs || extensionAvailable === false}
            >
              {isOpeningTabs ? '⏳ 正在開啟分頁...' : '🚀 一鍵開啟所有分頁'}
            </button>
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
            網站列表 ({list.websiteList.length} 個)
          </h2>
          <ul className={styles.websiteList}>
            {list.websiteList.map((item, index) => (
              <li key={index} className={styles.websiteItem}>
                <div className={styles.websiteHeader}>
                  <span className={styles.index}>{index + 1}</span>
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
              </li>
            ))}
          </ul>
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


