import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import SharedListModel from '@/lib/models/SharedList';
import { generateRandomId } from '@/utils/id-generator';
import { UpdateListRequest, UpdateResponse, WebsiteItem, TabGroup } from '@/types';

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
 * 驗證新結構的資料
 * @param groups 群組陣列
 * @param ungroupedTabs 未分組分頁陣列
 * @returns 錯誤訊息（如果無效）或 null
 */
function validateNewStructure(groups?: TabGroup[], ungroupedTabs?: WebsiteItem[]): string | null {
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
 * PUT /api/lists/[id]/update
 * 更新清單內容（websiteList）
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // 連接資料庫
    await connectDB();

    const { id } = params;
    const body: UpdateListRequest = await request.json();
    const { groups, ungroupedTabs, websiteList } = body;
    const rawName = typeof body.name === 'string' ? body.name.trim() : undefined;

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          error: '請提供清單 ID',
        } as UpdateResponse,
        { status: 400 }
      );
    }

    // 決定使用新結構還是舊結構
    let finalGroups: TabGroup[] | undefined;
    let finalUngroupedTabs: WebsiteItem[] | undefined;
    let finalWebsiteList: WebsiteItem[] | undefined;

    // 優先使用新結構
    if ((groups && Array.isArray(groups)) || (ungroupedTabs && Array.isArray(ungroupedTabs))) {
      // 過濾掉空群組（tabs 為空陣列的群組）
      const filteredGroups = (groups || []).filter((group) => 
        group.tabs && Array.isArray(group.tabs) && group.tabs.length > 0
      );
      
      // 使用過濾後的群組進行驗證
      const validationError = validateNewStructure(filteredGroups, ungroupedTabs);
      if (validationError) {
        return NextResponse.json(
          {
            success: false,
            error: validationError,
          } as UpdateResponse,
          { status: 400 }
        );
      }
      finalGroups = filteredGroups;
      finalUngroupedTabs = ungroupedTabs || [];
    } else if (websiteList && Array.isArray(websiteList) && websiteList.length > 0) {
      // 使用舊結構，自動遷移到新結構
      // 驗證舊結構
      for (const item of websiteList) {
        if (!item.title || !item.url) {
          return NextResponse.json(
            {
              success: false,
              error: '每個網站項目必須包含標題和網址',
            } as UpdateResponse,
            { status: 400 }
          );
        }
        if (item.note !== undefined && item.note !== null && item.note.length > 500) {
          return NextResponse.json(
            {
              success: false,
              error: '備註長度不可超過 500 個字元',
            } as UpdateResponse,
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
          error: '清單必須包含至少一個分頁（使用 groups + ungroupedTabs 或 websiteList）',
        } as UpdateResponse,
        { status: 400 }
      );
    }

    // 查找清單
    const list = await SharedListModel.findOne({
      $or: [{ randomId: id }, { customId: id }],
    });

    if (!list) {
      return NextResponse.json(
        {
          success: false,
          error: '找不到此清單',
        } as UpdateResponse,
        { status: 404 }
      );
    }

    // 檢查是否過期
    const now = new Date();
    if (list.expireTime < now) {
      return NextResponse.json(
        {
          success: false,
          error: '此清單已過期，無法更新',
        } as UpdateResponse,
        { status: 410 } // 410 Gone
      );
    }

    // 更新清單內容
    if (finalGroups !== undefined) {
      list.groups = finalGroups;
    }
    if (finalUngroupedTabs !== undefined) {
      list.ungroupedTabs = finalUngroupedTabs;
    }
    if (finalWebsiteList !== undefined) {
      list.websiteList = finalWebsiteList;
    }
    
    if (rawName) {
      if (rawName.length > 120) {
        return NextResponse.json(
          {
            success: false,
            error: '清單名稱長度不可超過 120 個字元',
          } as UpdateResponse,
          { status: 400 }
        );
      }
      list.name = rawName;
    }
    list.updatedAt = new Date();
    await list.save();

    // 準備回傳資料（優先使用新結構）
    const responseData: any = {
      randomId: list.randomId,
      customId: list.customId,
      name: list.name,
      updatedAt: list.updatedAt,
    };

    // 優先回傳新結構
    if ((list.groups && Array.isArray(list.groups) && list.groups.length > 0) ||
        (list.ungroupedTabs && Array.isArray(list.ungroupedTabs) && list.ungroupedTabs.length > 0)) {
      responseData.groups = list.groups || [];
      responseData.ungroupedTabs = list.ungroupedTabs || [];
      // 如果也有舊結構，也一併回傳（向後相容）
      if (list.websiteList && Array.isArray(list.websiteList) && list.websiteList.length > 0) {
        responseData.websiteList = list.websiteList;
      }
    } else if (list.websiteList && Array.isArray(list.websiteList) && list.websiteList.length > 0) {
      // 只有舊結構，回傳舊結構
      responseData.websiteList = list.websiteList;
    }

    // 回傳結果
    return NextResponse.json({
      success: true,
      data: responseData,
    } as UpdateResponse);
  } catch (error: any) {
    console.error('更新清單錯誤:', error);

    return NextResponse.json(
      {
        success: false,
        error: '更新清單失敗，請稍後再試',
      } as UpdateResponse,
      { status: 500 }
    );
  }
}

