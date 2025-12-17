/**
 * 清除 Extension Telemetry 儲存的腳本
 * 
 * 使用方法：
 * 1. 在 Chrome Extension 的 Service Worker Console 中執行此腳本
 * 2. 或將此腳本內容複製到 Console 中執行
 */

(async () => {
  try {
    console.log('🧹 開始清除 Telemetry 儲存...');
    
    // 清除 userId
    await chrome.storage.local.remove('telemetryUserId');
    console.log('✅ 已清除 telemetryUserId');
    
    // 清除 lastPing
    await chrome.storage.local.remove('telemetryLastPing');
    console.log('✅ 已清除 telemetryLastPing');
    
    // 驗證清除結果
    const remaining = await chrome.storage.local.get(['telemetryUserId', 'telemetryLastPing']);
    console.log('📊 剩餘資料:', remaining);
    
    if (!remaining.telemetryUserId && !remaining.telemetryLastPing) {
      console.log('✨ 清除完成！下次調用 getOrCreateTelemetryUserId() 時會創建新的 UUID');
    } else {
      console.log('⚠️  仍有資料未清除:', remaining);
    }
  } catch (error) {
    console.error('❌ 清除失敗:', error);
  }
})();
