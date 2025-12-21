/**
 * 用戶驗證工具函數
 * 統一處理「有效用戶」的定義，過濾幽靈用戶 (Ghost Users)
 */

import type { UserActivity } from '@/lib/models/UserActivity';

/**
 * 判斷用戶是否為有效用戶
 * 定義：只有當用戶符合特定活躍條件時，才視為有效用戶
 * 
 * @param user - UserActivity 文檔或物件
 * @returns true 如果用戶是有效的，false 如果是幽靈用戶
 */
export function isValidUser(user: any): boolean {
  // 檢查是否有任何統計數據
  const hasListCount = user.stats?.listCount > 0;
  const hasTabCount = user.stats?.tabCount > 0;
  const hasPublishedCount = user.stats?.publishedCount > 0;

  // 檢查存活時間（超過 10 秒視為有效）
  const installedAt = user.installedAt ? new Date(user.installedAt) : null;
  const lastActiveAt = user.lastActiveAt ? new Date(user.lastActiveAt) : null;
  
  let survivedMoreThan10Seconds = false;
  if (installedAt && lastActiveAt) {
    const survivalTime = lastActiveAt.getTime() - installedAt.getTime();
    survivedMoreThan10Seconds = survivalTime > 10000; // 10 秒 = 10000 毫秒
  }

  // 只要符合任一條件，就視為有效用戶
  return hasListCount || hasTabCount || hasPublishedCount || survivedMoreThan10Seconds;
}

/**
 * 取得 MongoDB 查詢條件，用於過濾有效用戶
 * 這個函數返回的查詢條件可以直接用於 MongoDB 的 find()、countDocuments() 等操作
 * 
 * @returns MongoDB 查詢條件物件
 */
export function getValidUserQuery() {
  return {
    $or: [
      { 'stats.listCount': { $gt: 0 } },
      { 'stats.tabCount': { $gt: 0 } },
      { 'stats.publishedCount': { $gt: 0 } },
      // 存活超過 10 秒的用戶視為有效
      { 
        $expr: { 
          $gt: [
            { $subtract: ['$lastActiveAt', '$installedAt'] }, 
            10000 
          ] 
        } 
      },
    ],
  };
}

