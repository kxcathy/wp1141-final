import { customAlphabet } from 'nanoid';

// 使用 URL-safe 字符集生成隨機 ID
// 長度設為 12，平衡安全性和 URL 長度
const nanoid = customAlphabet(
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  12
);

/**
 * 生成隨機 ID
 * @returns 12 位隨機字串（URL-safe）
 */
export function generateRandomId(): string {
  return nanoid();
}

