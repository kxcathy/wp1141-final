# 部署注意事項

## Extension 分享 API 設定

- `extension/share-config.js` 內的 `SHARE_DEFAULT_API_URL` 用於設定 Extension 預設連線的分享 API。
- 開發環境預設為 `http://localhost:3000/api/lists`，部署到正式環境 (例如 Vercel) 後，記得手動改成正式網址，例如：
  ```js
  if (!window.SHARE_DEFAULT_API_URL) {
    window.SHARE_DEFAULT_API_URL = 'https://your-app.vercel.app/api/lists';
  }
  ```
- 修改後需重新打包或重新載入 Extension，才能生效。
- 若 Extension 已載入，也可透過 `chrome://extensions` → 你的 Extension →「擴充功能選項」來設定 API URL，但請確認已輸入正確的正式網址。



