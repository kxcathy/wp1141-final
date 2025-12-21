/**
 * 生成每日系統快照的工具函數
 */
import SystemDailyStatModel from '@/lib/models/SystemDailyStat';
import UserActivityModel from '@/lib/models/UserActivity';
import { getTodayDateStringUTC } from './date';
import { getValidUserQuery } from './user-validation';

/**
 * 生成當日的系統快照
 * 這個函數應該在背景異步執行，不阻塞主請求
 */
export async function generateDailySnapshot(): Promise<void> {
  try {
    // 使用台灣時間的今天日期
    const today = getTodayDateStringUTC();
    
    // 檢查是否已經有今天的快照
    const existingSnapshot = await SystemDailyStatModel.findOne({ date: today });
    if (existingSnapshot) {
      console.log('[Snapshot] 今天的快照已存在，跳過生成:', today);
      return;
    }

    console.log('[Snapshot] 開始生成今日快照 (台灣時間):', today);

    // 計算總安裝數（只計算有效用戶，過濾幽靈用戶）
    const totalInstalls = await UserActivityModel.countDocuments(getValidUserQuery());
    console.log('[Snapshot] 總安裝數 (已過濾幽靈用戶):', totalInstalls);

    // 計算總清單數和總分頁數（只統計有效用戶）
    const statsResult = await UserActivityModel.aggregate([
      { $match: getValidUserQuery() },
      {
        $group: {
          _id: null,
          totalLists: { $sum: { $ifNull: ['$stats.listCount', 0] } },
          totalTabs: { $sum: { $ifNull: ['$stats.tabCount', 0] } },
        },
      },
    ]);

    const totalLists = statsResult[0]?.totalLists || 0;
    const totalTabs = statsResult[0]?.totalTabs || 0;

    // 計算過去 24 小時活躍用戶數 (DAU)（只計算有效用戶）
    // 注意：這裡的 24 小時是基於 lastActiveAt 的時間戳，不需要時區轉換
    const oneDayAgo = new Date();
    oneDayAgo.setHours(oneDayAgo.getHours() - 24);
    const activeUsers24h = await UserActivityModel.countDocuments({
      ...getValidUserQuery(),
      lastActiveAt: { $gte: oneDayAgo },
    });

    // 創建快照（date 欄位使用台灣時間的 YYYY-MM-DD）
    const snapshot = new SystemDailyStatModel({
      date: today,
      totalInstalls,
      totalLists,
      totalTabs,
      activeUsers24h,
    });

    await snapshot.save();

    console.log('[Snapshot] 快照生成成功 (台灣時間):', {
      date: today,
      totalInstalls,
      totalLists,
      totalTabs,
      activeUsers24h,
    });
  } catch (error: any) {
    console.error('[Snapshot] 生成快照失敗:', error);
    // 不拋出錯誤，避免影響主請求
  }
}

