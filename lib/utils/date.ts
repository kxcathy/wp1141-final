/**
 * 日期工具函數
 * 統一處理時區問題，確保所有日期計算都使用台灣時間 (UTC+8)
 */

const TAIWAN_TIMEZONE = 'Asia/Taipei';

/**
 * 取得台灣時間的今天日期字串 (YYYY-MM-DD)
 * 當 UTC 是 12-20 17:00 (台灣 12-21 01:00) 時，回傳 '2025-12-21'
 */
export function getTodayDateStringUTC(): string {
  const now = new Date();
  // 使用 Intl.DateTimeFormat 取得台灣時間的日期
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAIWAN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * 生成過去 N 天的日期陣列 (YYYY-MM-DD) - 使用台灣時間
 */
export function generateDateRangeUTC(days: number): string[] {
  const dates: string[] = [];
  const today = new Date();
  
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAIWAN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today);
    // 減去 i 天（使用台灣時間計算）
    date.setDate(date.getDate() - i);
    dates.push(formatter.format(date));
  }
  
  return dates;
}

/**
 * 將 Date 物件轉換為 YYYY-MM-DD 字串 - 使用台灣時間
 */
export function dateToUTCString(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAIWAN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * 將 YYYY-MM-DD 字串轉換為 Date 物件（該日期的結束時間，台灣時間）
 * 例如：'2025-12-18' -> 2025-12-18T23:59:59.999+08:00 (轉為 UTC 後)
 */
export function dateStringToUTCEndOfDay(dateString: string): Date {
  const [year, month, day] = dateString.split('-').map(Number);
  // 建立台灣時間的結束時間字串
  const taiwanEndOfDay = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T23:59:59.999+08:00`;
  return new Date(taiwanEndOfDay);
}

/**
 * 將 Date 物件（UTC 時間戳）轉換為台灣時間的 YYYY-MM-DD 字串
 * 這個函數用於將 MongoDB 中的 installedAt (UTC Date) 轉換為台灣時間的日期
 * 例如：2025-12-20T17:15:11.365Z (UTC) -> '2025-12-21' (台灣時間)
 */
export function dateToTaiwanDateString(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAIWAN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * 檢查 Date 物件是否在指定的日期（YYYY-MM-DD）之前或當天
 * 使用台灣時間進行比較
 */
export function isDateOnOrBefore(date: Date, dateString: string): boolean {
  const endOfDay = dateStringToUTCEndOfDay(dateString);
  return date <= endOfDay;
}

/**
 * 格式化日期為台灣時間的字串（用於前端顯示）
 */
export function formatDateTaiwan(date: Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: TAIWAN_TIMEZONE,
    ...options,
  }).format(date);
}
