# Git Add 命令

## 快速添加所有變更

```bash
# 添加所有變更（包括修改、新增、刪除）
git add -A

# 或使用
git add .
```

## 分類添加（可選）

如果需要分類添加，可以使用以下命令：

### 1. 添加所有修改和新文件
```bash
git add -u  # 添加所有已追蹤的修改和刪除
git add .   # 添加所有新文件
```

### 2. 手動添加特定文件

```bash
# 核心功能文件
git add app/api/track/pageview/route.ts
git add app/api/stats/trends/route.ts
git add app/api/stats/overview/route.ts
git add app/monitor/page.tsx
git add app/page.tsx
git add app/pages/page.tsx
git add app/pages/[random_id]/page.tsx

# Extension 文件
git add extension/background.js
git add extension/clear-telemetry-storage.js

# 工具和模型
git add lib/utils/date.ts
git add lib/models/WebStat.ts

# 配置文件
git add package.json

# 文檔
git add TROUBLESHOOTING_GUIDE.md
git add EXTENSION_TELEMETRY_FLOW.md
git add TEST_PAGEVIEW_VISITOR.md
git add new-pages-plan.md

# Debug API
git add app/api/debug/diagnose/route.ts
git add app/api/debug/stats/route.ts
git add app/api/debug/test-e2e/route.ts
git add app/api/debug/raw-stats/route.ts

# 測試腳本
git add scripts/check-mongodb-connection.js
git add scripts/cleanup-all-data-force.js
git add scripts/cleanup-all-data.js
git add scripts/cleanup-demo-data.js
git add scripts/diagnose-mongodb-uri.js
git add scripts/test-monitor-update.js
git add scripts/test-pageview-tracking.js
git add scripts/verify-stats.js
git add scripts/verify-stats.sh

# 刪除的文件（需要 staged）
git add CHROME_WEB_STORE_LISTING.md
git add ENV_SETUP.md
git add EXTENSION_INTEGRATION_PLAN.md
git add NEW_PAGES_AND_API.md
git add PLAN.md
git add deploy.md
git add extension/drag-sort-plan.md
git add extension/pin-feature-plan.md
git add extension/stage1-test-plan.md
git add scripts/VERIFY_EXTENSION_DATA.md
git add scripts/check-database.js
git add scripts/test-extension-publish.js
```

## 推薦命令（一鍵添加所有）

```bash
git add -A
```

這會添加所有變更，包括：
- ✅ 所有修改的文件
- ✅ 所有新文件
- ✅ 所有刪除的文件
