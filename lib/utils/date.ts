/**
 * 日期工具函數
 * 統一處理時區問題，確保所有日期計算都使用 UTC
 */

/**
 * 取得今天的日期字串 (YYYY-MM-DD) - 使用 UTC 時區
 * 這確保無論伺服器在哪個時區，都使用統一的 UTC 日期
 */
export function getTodayDateStringUTC(): string {
  const now = new Date();
  // 使用 UTC 方法確保時區一致
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 生成過去 N 天的日期陣列 (YYYY-MM-DD) - 使用 UTC 時區
 */
export function generateDateRangeUTC(days: number): string[] {
  const dates: string[] = [];
  const today = new Date();
  
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - i);
    // 使用 UTC 方法確保時區一致
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    dates.push(`${year}-${month}-${day}`);
  }
  
  return dates;
}

/**
 * 將 Date 物件轉換為 YYYY-MM-DD 字串 - 使用 UTC 時區
 */
export function dateToUTCString(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 將 YYYY-MM-DD 字串轉換為 Date 物件（該日期的結束時間，UTC）
 * 例如：'2025-12-18' -> 2025-12-18T23:59:59.999Z
 */
export function dateStringToUTCEndOfDay(dateString: string): Date {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
  return date;
}

/**
 * 檢查 Date 物件是否在指定的日期（YYYY-MM-DD）之前或當天
 * 使用 UTC 時區進行比較
 */
export function isDateOnOrBefore(date: Date, dateString: string): boolean {
  const endOfDay = dateStringToUTCEndOfDay(dateString);
  return date <= endOfDay;
}
