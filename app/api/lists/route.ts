import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import SharedListModel from '@/lib/models/SharedList';
import { generateRandomId } from '@/utils/id-generator';
import { parseDuration, durationToDate } from '@/utils/parse-duration';
import { CreateListRequest, CreateListResponse, WebsiteItem, TabGroup, ListItem } from '@/types';

/**
 * 將舊結構（websiteList）轉換為新結構（groups + ungroupedTabs）
 * @param websiteList 舊的扁平化分頁列表
 * @returns 新結構的 groups 和 ungroupedTabs
 */
function migrateOldStructureToNew(websiteList: WebsiteItem[]): { groups: TabGroup[]; ungroupedTabs: WebsiteItem[] } {
  if (!websiteList || websiteList.length === 0) {
    return { groups: [], ungroupedTabs: [] };
  }
  
  // 將所有分頁放入「未分組」群組
  return {
    groups: [{
      id: generateRandomId(),
      name: '未分組',
      color: 'grey',
      tabs: websiteList,
      pinned: false,
    }],
    ungroupedTabs: [],
  };
}

/**
 * 驗證 items 結構的資料（最新結構）
 * @param items 項目陣列
 * @returns 錯誤訊息（如果無效）或 null
 */
function validateItemsStructure(items?: ListItem[]): string | null {
  if (!items || !Array.isArray(items) || items.length === 0) {
    return '清單必須包含至少一個項目';
  }
  
  let totalTabCount = 0;
  
  for (const item of items) {
    if (!item.type || (item.type !== 'group' && item.type !== 'ungroup')) {
      return '每個項目必須包含有效的類型（group 或 ungroup）';
    }
    
    if (!item.id) {
      return '每個項目必須包含 id';
    }
    
    if (item.type === 'group') {
      if (!item.name || !item.color) {
        return '群組項目必須包含 name 和 color';
      }
      if (!item.tabs || !Array.isArray(item.tabs)) {
        return '群組項目必須包含 tabs 陣列';
      }
      totalTabCount += item.tabs.length;
    } else if (item.type === 'ungroup') {
      if (!item.tabs || !Array.isArray(item.tabs) || item.tabs.length !== 1) {
        return '未分組項目必須包含且僅包含一個分頁';
      }
      totalTabCount += 1;
    }
    
    // 驗證分頁
    for (const tab of item.tabs) {
      if (!tab.title || !tab.url) {
        return '每個分頁必須包含標題和網址';
      }
      if (tab.note !== undefined && tab.note !== null && tab.note.length > 500) {
        return '備註長度不可超過 500 個字元';
      }
    }
  }
  
  if (totalTabCount === 0) {
    return '清單必須包含至少一個分頁';
  }
  
  return null;
}

/**
 * 驗證舊結構的資料（groups + ungroupedTabs）
 * @param groups 群組陣列
 * @param ungroupedTabs 未分組分頁陣列
 * @returns 錯誤訊息（如果無效）或 null
 */
function validateOldStructure(groups?: TabGroup[], ungroupedTabs?: WebsiteItem[]): string | null {
  // 計算總分頁數
  let totalTabCount = 0;
  
  if (ungroupedTabs && Array.isArray(ungroupedTabs)) {
    totalTabCount += ungroupedTabs.length;
  }
  
  if (groups && Array.isArray(groups)) {
    groups.forEach((group) => {
      if (group.tabs && Array.isArray(group.tabs)) {
        totalTabCount += group.tabs.length;
      }
    });
  }
  
  if (totalTabCount === 0) {
    return '清單必須包含至少一個分頁';
  }
  
  // 驗證群組結構
  if (groups && Array.isArray(groups)) {
    for (const group of groups) {
      if (!group.id || !group.name || !group.color) {
        return '每個群組必須包含 id、name 和 color';
      }
      if (!group.tabs || !Array.isArray(group.tabs)) {
        return '每個群組必須包含 tabs 陣列';
      }
      // 驗證群組內的分頁
      for (const tab of group.tabs) {
        if (!tab.title || !tab.url) {
          return '每個分頁必須包含標題和網址';
        }
        if (tab.note !== undefined && tab.note !== null && tab.note.length > 500) {
          return '備註長度不可超過 500 個字元';
        }
      }
    }
  }
  
  // 驗證未分組分頁
  if (ungroupedTabs && Array.isArray(ungroupedTabs)) {
    for (const tab of ungroupedTabs) {
      if (!tab.title || !tab.url) {
        return '每個分頁必須包含標題和網址';
      }
      if (tab.note !== undefined && tab.note !== null && tab.note.length > 500) {
        return '備註長度不可超過 500 個字元';
      }
    }
  }
  
  return null;
}

/**
 * POST /api/lists
 * 創建新的分享清單
 */
export async function POST(request: NextRequest) {
  try {
    // 連接資料庫
    await connectDB();

    // 解析請求 body
    const body: CreateListRequest = await request.json();
    const { items, groups, ungroupedTabs, websiteList, customId, expireDays, expireMinutes, expireDuration } = body;
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const listName = rawName || '分享清單';

    if (rawName && rawName.length > 120) {
      return NextResponse.json(
        {
          success: false,
          error: '清單名稱長度不可超過 120 個字元',
        } as CreateListResponse,
        { status: 400 }
      );
    }

    // 決定使用哪種結構（優先順序：items > groups + ungroupedTabs > websiteList）
    let finalItems: ListItem[] | undefined;
    let finalGroups: TabGroup[] | undefined;
    let finalUngroupedTabs: WebsiteItem[] | undefined;
    let finalWebsiteList: WebsiteItem[] | undefined;

    // 優先使用最新結構（items）
    if (items && Array.isArray(items) && items.length > 0) {
      const validationError = validateItemsStructure(items);
      if (validationError) {
        return NextResponse.json(
          {
            success: false,
            error: validationError,
          } as CreateListResponse,
          { status: 400 }
        );
      }
      finalItems = items;
    } else if ((groups && Array.isArray(groups)) || (ungroupedTabs && Array.isArray(ungroupedTabs))) {
      // 使用舊結構（groups + ungroupedTabs）
      // 過濾掉空群組（tabs 為空陣列的群組）
      const filteredGroups = (groups || []).filter((group) => 
        group.tabs && Array.isArray(group.tabs) && group.tabs.length > 0
      );
      
      // 使用過濾後的群組進行驗證
      const validationError = validateOldStructure(filteredGroups, ungroupedTabs);
      if (validationError) {
        return NextResponse.json(
          {
            success: false,
            error: validationError,
          } as CreateListResponse,
          { status: 400 }
        );
      }
      finalGroups = filteredGroups;
      finalUngroupedTabs = ungroupedTabs || [];
    } else if (websiteList && Array.isArray(websiteList) && websiteList.length > 0) {
      // 使用更舊的結構（websiteList），自動遷移到新結構
      // 驗證舊結構
      for (const item of websiteList) {
        if (!item.title || !item.url) {
          return NextResponse.json(
            {
              success: false,
              error: '每個網站項目必須包含標題和網址',
            } as CreateListResponse,
            { status: 400 }
          );
        }
        if (item.note !== undefined && item.note !== null && item.note.length > 500) {
          return NextResponse.json(
            {
              success: false,
              error: '備註長度不可超過 500 個字元',
            } as CreateListResponse,
            { status: 400 }
          );
        }
      }
      // 遷移到新結構
      const migrated = migrateOldStructureToNew(websiteList);
      finalGroups = migrated.groups;
      finalUngroupedTabs = migrated.ungroupedTabs;
      // 保留舊結構用於向後相容
      finalWebsiteList = websiteList;
    } else {
      return NextResponse.json(
        {
          success: false,
          error: '清單必須包含至少一個分頁（使用 items、groups + ungroupedTabs 或 websiteList）',
        } as CreateListResponse,
        { status: 400 }
      );
    }

    // 如果提供了自訂 ID，先驗證格式，再檢查是否已存在
    if (customId) {
      const trimmedCustomId = customId.trim();
      // 驗證自訂 ID 格式（只能包含字母、數字、連字號和底線）
      const isValidFormat = /^[a-zA-Z0-9_-]+$/.test(trimmedCustomId);
      if (!isValidFormat) {
        return NextResponse.json(
          {
            success: false,
            error: '自訂 ID 只能包含字母、數字、連字號(-)和底線(_)',
          } as CreateListResponse,
          { status: 400 }
        );
      }
      
      const existingList = await SharedListModel.findOne({
        $or: [{ customId: trimmedCustomId }, { randomId: trimmedCustomId }],
      });

      if (existingList) {
        return NextResponse.json(
          {
            success: false,
            error: '此自訂 ID 已被使用',
          } as CreateListResponse,
          { status: 409 }
        );
      }
    }

    // 生成隨機 ID（確保唯一性）
    let randomId = '';
    let isUnique = false;
    let attempts = 0;
    const maxAttempts = 10;

    while (!isUnique && attempts < maxAttempts) {
      randomId = generateRandomId();
      const existing = await SharedListModel.findOne({ randomId });
      if (!existing) {
        isUnique = true;
      }
      attempts++;
    }

    if (!isUnique) {
      return NextResponse.json(
        {
          success: false,
          error: '無法生成唯一的隨機 ID，請稍後再試',
        } as CreateListResponse,
        { status: 500 }
      );
    }

    // 計算過期時間
    // 優先順序：expireDuration > expireMinutes > expireDays > 預設 7 天
    let expireTime: Date;
    
    if (expireDuration) {
      // 解析時間持續時間字串（例如："1天2小時30分鐘"）
      const parsed = parseDuration(expireDuration);
      if (!parsed) {
        return NextResponse.json(
          {
            success: false,
            error: '無效的時間格式，請使用格式：X天Y小時Z分鐘（例如："1天2小時30分鐘"）',
          } as CreateListResponse,
          { status: 400 }
        );
      }
      expireTime = durationToDate(parsed);
    } else if (expireMinutes !== undefined) {
      // 如果提供了 expireMinutes，使用分鐘級過期時間（用於測試）
      expireTime = new Date();
      expireTime.setMinutes(expireTime.getMinutes() + expireMinutes);
    } else {
      // 否則使用天數（預設 7 天）
      const days = expireDays !== undefined ? expireDays : 7;
      expireTime = new Date();
      expireTime.setDate(expireTime.getDate() + days);
    }

    // 生成分享網址
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const shareUrl = `${appUrl}/pages/${randomId}`;

    // 建立新清單
    // 只有在 customId 存在且不為空時才設置
    const finalCustomId = (customId && typeof customId === 'string' && customId.trim().length > 0) 
      ? customId.trim() 
      : undefined;
    const listData: any = {
      randomId: randomId!,
      url: shareUrl,
      name: listName,
      expireTime,
    };
    
    // 只有在有值時才設置 customId
    if (finalCustomId) {
      listData.customId = finalCustomId;
    }
    
    // 優先設定最新結構（items）
    if (finalItems !== undefined) {
      listData.items = finalItems;
    } else {
      // 使用舊結構
      listData.groups = finalGroups;
      listData.ungroupedTabs = finalUngroupedTabs;
    }
    
    // 只有在使用更舊結構時才設定 websiteList
    if (finalWebsiteList !== undefined) {
      listData.websiteList = finalWebsiteList;
    }
    
    const newList = new SharedListModel(listData);
    const savedList = await newList.save();

    // 回傳結果
    return NextResponse.json({
      success: true,
      data: {
        randomId: savedList.randomId,
        customId: savedList.customId,
        url: savedList.url,
        name: savedList.name,
        expireTime: savedList.expireTime,
      },
    } as CreateListResponse);

    // 回傳結果
    return NextResponse.json({
      success: true,
      data: {
        randomId: savedList.randomId,
        customId: savedList.customId,
        url: savedList.url,
        name: savedList.name,
        expireTime: savedList.expireTime,
      },
    } as CreateListResponse);
  } catch (error: any) {
    console.error('創建清單錯誤:', error);

    // 處理 MongoDB 認證錯誤
    if (error?.message?.includes('authentication failed') || error?.message?.includes('bad auth')) {
      return NextResponse.json(
        {
          success: false,
          error: '資料庫認證失敗，請檢查環境變數設定',
        } as CreateListResponse,
        { status: 500 }
      );
    }

    // 處理 MongoDB 連接錯誤
    if (error?.name === 'MongoServerError' || error?.code === 'ECONNREFUSED') {
      return NextResponse.json(
        {
          success: false,
          error: '無法連接到資料庫，請稍後再試',
        } as CreateListResponse,
        { status: 500 }
      );
    }

    // 處理 MongoDB 唯一性錯誤
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return NextResponse.json(
        {
          success: false,
          error: `${field === 'customId' ? '自訂 ID' : '隨機 ID'} 已存在`,
        } as CreateListResponse,
        { status: 409 }
      );
    }

    // 處理 Mongoose 驗證錯誤
    // 檢查是否是驗證錯誤（無論是 ValidationError 還是包含驗證錯誤訊息）
    const hasValidationFailed = error.message && error.message.includes('validation failed');
    const isValidationError = error.name === 'ValidationError' || hasValidationFailed;
    
    if (isValidationError) {
      // 提取字段驗證訊息
      let errorMessage = '驗證失敗';
      
      // 優先從 error.errors 提取（Mongoose ValidationError 的標準格式）
      if (error.errors && typeof error.errors === 'object') {
        const firstError = Object.values(error.errors)[0] as any;
        if (firstError?.message) {
          errorMessage = firstError.message;
        }
      }
      
      // 如果沒有從 errors 提取到，嘗試從 error.message 提取
      if (errorMessage === '驗證失敗' && error.message) {
        // 使用最簡單直接的方法：找到 "customId: " 後面的所有內容
        // 錯誤訊息格式： "SharedList validation failed: customId: 自訂 ID 只能包含字母、數字、連字號(-)和底線(_)"
        const customIdIndex = error.message.indexOf('customId:');
        
        if (customIdIndex !== -1) {
          // 找到 "customId:" 的位置，提取後面的內容（去掉冒號和空格）
          const afterCustomId = error.message.substring(customIdIndex + 'customId:'.length).trim();
          if (afterCustomId) {
            errorMessage = afterCustomId;
          }
        } else {
          // 如果沒有找到 "customId:"，嘗試提取最後一個 ": " 後面的內容
          const lastColonSpaceIndex = error.message.lastIndexOf(': ');
          if (lastColonSpaceIndex !== -1 && lastColonSpaceIndex < error.message.length - 2) {
            errorMessage = error.message.substring(lastColonSpaceIndex + 2).trim();
          } else {
            errorMessage = error.message;
          }
        }
      }
      
      return NextResponse.json(
        {
          success: false,
          error: errorMessage,
        } as CreateListResponse,
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error?.message || '創建清單失敗，請稍後再試',
      } as CreateListResponse,
      { status: 500 }
    );
  }
}

