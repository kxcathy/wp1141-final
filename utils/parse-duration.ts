/**
 * 解析時間持續時間字串
 * 支援格式：X天Y小時Z分鐘、X小時Y分鐘、X分鐘、X天等
 * 
 * 範例：
 * - "1天2小時30分鐘" -> { days: 1, hours: 2, minutes: 30 }
 * - "2小時15分鐘" -> { days: 0, hours: 2, minutes: 15 }
 * - "30分鐘" -> { days: 0, hours: 0, minutes: 30 }
 * - "3天" -> { days: 3, hours: 0, minutes: 0 }
 */

export interface ParsedDuration {
  days: number;
  hours: number;
  minutes: number;
  totalMinutes: number; // 總分鐘數
}

/**
 * 解析時間持續時間字串
 * @param durationStr 時間字串，例如 "1天2小時30分鐘"
 * @returns 解析後的時間物件，如果解析失敗返回 null
 */
export function parseDuration(durationStr: string): ParsedDuration | null {
  if (!durationStr || typeof durationStr !== 'string') {
    return null;
  }

  // 移除所有空格
  const cleaned = durationStr.trim().replace(/\s+/g, '');

  // 初始化結果
  let days = 0;
  let hours = 0;
  let minutes = 0;

  // 匹配模式：數字 + 單位（天/小時/分鐘）
  // 支援繁體中文和簡體中文
  const patterns = [
    { regex: /(\d+)[天日]/i, unit: 'days' },
    { regex: /(\d+)[小]?[時]/i, unit: 'hours' },
    { regex: /(\d+)[分]/i, unit: 'minutes' },
  ];

  // 嘗試匹配每個模式
  for (const pattern of patterns) {
    const match = cleaned.match(pattern.regex);
    if (match) {
      const value = parseInt(match[1], 10);
      if (isNaN(value) || value < 0) {
        return null; // 無效的數字
      }

      switch (pattern.unit) {
        case 'days':
          days = value;
          break;
        case 'hours':
          hours = value;
          break;
        case 'minutes':
          minutes = value;
          break;
      }
    }
  }

  // 如果沒有任何匹配，返回 null
  if (days === 0 && hours === 0 && minutes === 0) {
    return null;
  }

  // 計算總分鐘數
  const totalMinutes = days * 24 * 60 + hours * 60 + minutes;

  return {
    days,
    hours,
    minutes,
    totalMinutes,
  };
}

/**
 * 驗證時間持續時間字串是否有效
 */
export function isValidDuration(durationStr: string): boolean {
  return parseDuration(durationStr) !== null;
}

/**
 * 將時間持續時間轉換為 Date（從現在開始計算）
 */
export function durationToDate(duration: ParsedDuration): Date {
  const now = new Date();
  const result = new Date(now);
  result.setDate(result.getDate() + duration.days);
  result.setHours(result.getHours() + duration.hours);
  result.setMinutes(result.getMinutes() + duration.minutes);
  return result;
}

