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

  // 偵測是否為 Chrome 瀏覽器
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const chrome = (window as any).chrome;
      const userAgent = navigator.userAgent;
      setIsChrome(!!chrome || userAgent.includes('Chrome'));
    }
  }, []);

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
  const handleOpenAllTabs = () => {
    if (!list || !isChrome) return;

    // 檢查是否在 Extension 環境中
    if (typeof (window as any).chrome !== 'undefined' && (window as any).chrome.tabs) {
      // 在 Extension 環境中，使用 chrome.tabs.create
      list.websiteList.forEach((item) => {
        (window as any).chrome.tabs.create({ url: item.url });
      });
    } else {
      // 在一般網頁環境中，使用 window.open
      list.websiteList.forEach((item, index) => {
        // 第一個分頁替換當前頁面，其他在新分頁開啟
        if (index === 0) {
          window.open(item.url, '_blank');
        } else {
          // 延遲開啟以避免被瀏覽器阻擋
          setTimeout(() => {
            window.open(item.url, '_blank');
          }, index * 100);
        }
      });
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
            <button onClick={handleOpenAllTabs} className={styles.openAllButton}>
              🚀 一鍵開啟所有分頁
            </button>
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


