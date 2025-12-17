#!/bin/bash

# 驗證統計資料的腳本
# 使用方法: ./scripts/verify-stats.sh [baseUrl]
# 例如: ./scripts/verify-stats.sh https://wp1141-final.vercel.app

BASE_URL="${1:-https://wp1141-final.vercel.app}"

echo "=========================================="
echo "📊 統計資料驗證"
echo "=========================================="
echo "目標: $BASE_URL"
echo ""

# 顏色定義
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 1. 取得 Overview 統計
echo -e "${BLUE}1. Overview 統計${NC}"
OVERVIEW=$(curl -s "${BASE_URL}/api/stats/overview")
echo "$OVERVIEW" | jq '.'
echo ""

# 2. 取得原始資料（用於驗證）
echo -e "${BLUE}2. 原始資料（用於驗證）${NC}"
RAW_STATS=$(curl -s "${BASE_URL}/api/debug/raw-stats")
echo "$RAW_STATS" | jq '.data | {
  totalUsers: .totalUsers,
  weeklyActiveUsers: .weeklyActiveUsers,
  manualCalculations: .manualCalculations
}'
echo ""

# 3. 比較 Overview 和原始資料
echo -e "${BLUE}3. 資料一致性檢查${NC}"
OVERVIEW_TOTAL_LISTS=$(echo "$OVERVIEW" | jq '.data.totalLists')
RAW_TOTAL_LISTS=$(echo "$RAW_STATS" | jq '.data.manualCalculations.totalLists')

OVERVIEW_PUBLISHED=$(echo "$OVERVIEW" | jq '.data.totalPublishedLists')
RAW_PUBLISHED=$(echo "$RAW_STATS" | jq '.data.manualCalculations.publishedLists')

OVERVIEW_TABS=$(echo "$OVERVIEW" | jq '.data.totalTabs')
RAW_TABS=$(echo "$RAW_STATS" | jq '.data.manualCalculations.totalTabs')

OVERVIEW_WEEKLY=$(echo "$OVERVIEW" | jq '.data.weeklyActiveUsers')
RAW_WEEKLY=$(echo "$RAW_STATS" | jq '.data.weeklyActiveUsers')

echo "總清單數:"
echo "  Overview API: $OVERVIEW_TOTAL_LISTS"
echo "  原始資料計算: $RAW_TOTAL_LISTS"
if [ "$OVERVIEW_TOTAL_LISTS" = "$RAW_TOTAL_LISTS" ]; then
  echo -e "  ${GREEN}✅ 一致${NC}"
else
  echo -e "  ${RED}❌ 不一致！${NC}"
fi
echo ""

echo "已發布清單數:"
echo "  Overview API: $OVERVIEW_PUBLISHED"
echo "  原始資料計算: $RAW_PUBLISHED"
if [ "$OVERVIEW_PUBLISHED" = "$RAW_PUBLISHED" ]; then
  echo -e "  ${GREEN}✅ 一致${NC}"
else
  echo -e "  ${RED}❌ 不一致！${NC}"
fi
echo ""

echo "總分頁數:"
echo "  Overview API: $OVERVIEW_TABS"
echo "  原始資料計算: $RAW_TABS"
if [ "$OVERVIEW_TABS" = "$RAW_TABS" ]; then
  echo -e "  ${GREEN}✅ 一致${NC}"
else
  echo -e "  ${RED}❌ 不一致！${NC}"
fi
echo ""

echo "週活躍用戶:"
echo "  Overview API: $OVERVIEW_WEEKLY"
echo "  原始資料計算: $RAW_WEEKLY"
if [ "$OVERVIEW_WEEKLY" = "$RAW_WEEKLY" ]; then
  echo -e "  ${GREEN}✅ 一致${NC}"
else
  echo -e "  ${RED}❌ 不一致！${NC}"
fi
echo ""

# 4. 顯示每個用戶的資料
echo -e "${BLUE}4. 每個用戶的詳細資料${NC}"
echo "$RAW_STATS" | jq '.data.users[] | {
  uuid: .uuid,
  lastActiveAt: .lastActiveAt,
  stats: .stats,
  isWeeklyActive: .isWeeklyActive
}' | head -20
echo ""

# 5. 顯示最近的活動
echo -e "${BLUE}5. 最近的活動（前 5 個用戶）${NC}"
echo "$RAW_STATS" | jq '.data.users[0:5] | .[] | {
  uuid: .uuid,
  lastActiveAt: .lastActiveAt,
  listCount: .stats.listCount,
  publishedCount: .stats.publishedCount,
  tabCount: .stats.tabCount
}'
echo ""

echo "=========================================="
echo "✅ 驗證完成"
echo "=========================================="

