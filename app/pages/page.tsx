'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import styles from './page.module.css';

export default function SearchPage() {
  // 移除 pageview tracking - 只在查看特定清單時追蹤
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
    <div className={styles.pageWrapper}>
      <Navbar />
      <section className={styles.hero}>
        <div className={styles.content}>
          <h1 className={styles.title}>Search Sharing List</h1>
          <p className={styles.subtitle}>
            Enter a random ID or a custom ID to view a shared list.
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
                {loading ? (
                  '搜尋中...'
                ) : (
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M21 21L15 15M17 10C17 13.866 13.866 17 10 17C6.13401 17 3 13.866 3 10C3 6.13401 6.13401 3 10 3C13.866 3 17 6.13401 17 10Z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
            </div>

            {error && (
              <div className={styles.error}>
                {error}
              </div>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}

