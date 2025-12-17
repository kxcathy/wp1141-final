'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import styles from './page.module.css';

export default function SearchPage() {
  // 追蹤頁面瀏覽（使用 useRef 防止 React Strict Mode 重複執行）
  useEffect(() => {
    let hasTracked = false;
    
    const trackPageview = async () => {
      // 防止重複執行（React Strict Mode）
      if (hasTracked) {
        console.log('[Pages] 已追蹤，跳過重複執行');
        return;
      }

      const tracked = sessionStorage.getItem('pages_pageview_tracked');
      if (tracked) return;
      
      hasTracked = true;
      try {
        const response = await fetch('/api/track/pageview', { method: 'POST' });
        const data = await response.json();
        if (data.success) {
          console.log('[Pages] Pageview tracked:', data.data);
          sessionStorage.setItem('pages_pageview_tracked', 'true');
        }
      } catch (error) {
        console.error('[Pages] Pageview tracking error:', error);
        hasTracked = false; // 失敗時重置，允許重試
      }
    };
    trackPageview();
  }, []);
  const [listId, setListId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!listId.trim()) {
      setError('請輸入清單 ID');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // 先嘗試取得清單，驗證是否存在
      const response = await fetch(`/api/lists/${listId.trim()}`);
      const data = await response.json();

      if (data.success) {
        // 清單存在，導向查看頁
        // 使用 randomId 作為路徑（因為這是唯一確定的）
        router.push(`/pages/${data.data.randomId}`);
      } else {
        setError(data.error || '找不到此清單');
      }
    } catch (err) {
      console.error('搜尋錯誤:', err);
      setError('搜尋失敗，請稍後再試');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <h1 className={styles.title}>尋找分享清單</h1>
        <p className={styles.description}>
          輸入隨機 ID 或自訂 ID 來查看分享的清單
        </p>

        <form onSubmit={handleSearch} className={styles.form}>
          <div className={styles.inputGroup}>
            <input
              type="text"
              value={listId}
              onChange={(e) => {
                setListId(e.target.value);
                setError('');
              }}
              placeholder="輸入清單 ID..."
              className={styles.input}
              disabled={loading}
              autoFocus
            />
            <button
              type="submit"
              className={styles.button}
              disabled={loading || !listId.trim()}
            >
              {loading ? '搜尋中...' : '搜尋'}
            </button>
          </div>

          {error && (
            <div className={styles.error}>
              {error}
            </div>
          )}
        </form>

        <div className={styles.info}>
          <h3>使用說明：</h3>
          <ul>
            <li>輸入分享者提供的隨機 ID 或自訂 ID</li>
            <li>ID 區分大小寫</li>
            <li>如果清單已過期，將無法查看</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

