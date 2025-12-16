import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import SharedListModel from '@/lib/models/SharedList';
import { GetListResponse, UpdateResponse } from '@/types';

/**
 * GET /api/lists/[id]
 * 根據 randomId 或 customId 取得清單
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // 連接資料庫
    await connectDB();

    const { id } = params;

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          error: '請提供清單 ID',
        } as GetListResponse,
        { status: 400 }
      );
    }

    // 查詢清單（先查 randomId，再查 customId）
    const list = await SharedListModel.findOne({
      $or: [{ randomId: id }, { customId: id }],
    });

    if (!list) {
      return NextResponse.json(
        {
          success: false,
          error: '找不到此清單',
        } as GetListResponse,
        { status: 404 }
      );
    }

    // 檢查是否過期
    const now = new Date();
    if (list.expireTime < now) {
      // 可選：自動刪除過期清單
      // await SharedListModel.deleteOne({ _id: list._id });
      
      return NextResponse.json(
        {
          success: false,
          error: '此清單已過期',
        } as GetListResponse,
        { status: 410 } // 410 Gone
      );
    }

    // 準備回傳資料（優先使用新結構）
    const responseData: any = {
      _id: list._id.toString(),
      randomId: list.randomId,
      customId: list.customId,
      url: list.url,
      name: list.name,
      expireTime: list.expireTime,
      createdAt: list.createdAt,
      updatedAt: list.updatedAt,
    };

    // 優先回傳最新結構（items）
    if (list.items && Array.isArray(list.items) && list.items.length > 0) {
      responseData.items = list.items;
      // 同時回傳舊結構（如果存在），以便前端向後相容或除錯
      if (list.groups && Array.isArray(list.groups) && list.groups.length > 0) {
        responseData.groups = list.groups;
      }
      if (list.ungroupedTabs && Array.isArray(list.ungroupedTabs) && list.ungroupedTabs.length > 0) {
        responseData.ungroupedTabs = list.ungroupedTabs;
      }
      if (list.websiteList && Array.isArray(list.websiteList) && list.websiteList.length > 0) {
        responseData.websiteList = list.websiteList;
      }
    } else if ((list.groups && Array.isArray(list.groups) && list.groups.length > 0) ||
               (list.ungroupedTabs && Array.isArray(list.ungroupedTabs) && list.ungroupedTabs.length > 0)) {
      // 使用舊結構（groups + ungroupedTabs）
      responseData.groups = list.groups || [];
      responseData.ungroupedTabs = list.ungroupedTabs || [];
      // 如果也有更舊結構，也一併回傳（向後相容）
      if (list.websiteList && Array.isArray(list.websiteList) && list.websiteList.length > 0) {
        responseData.websiteList = list.websiteList;
      }
    } else if (list.websiteList && Array.isArray(list.websiteList) && list.websiteList.length > 0) {
      // 只有更舊結構，回傳 websiteList
      responseData.websiteList = list.websiteList;
    }

    // 回傳清單資料
    return NextResponse.json({
      success: true,
      data: responseData,
    } as GetListResponse);
  } catch (error: any) {
    console.error('取得清單錯誤:', error);

    return NextResponse.json(
      {
        success: false,
        error: '取得清單失敗，請稍後再試',
      } as GetListResponse,
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/lists/[id]
 * 根據 randomId 刪除分享清單（刪除所有符合的記錄）
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // 連接資料庫
    await connectDB();

    const { id } = params;

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          error: '請提供清單 ID',
        } as UpdateResponse,
        { status: 400 }
      );
    }

    // 根據 randomId 刪除所有符合的分享清單
    const result = await SharedListModel.deleteMany({ randomId: id });

    if (result.deletedCount === 0) {
      return NextResponse.json(
        {
          success: false,
          error: '找不到此分享清單',
        } as UpdateResponse,
        { status: 404 }
      );
    }

    // 回傳成功結果
    return NextResponse.json({
      success: true,
      data: {
        deletedCount: result.deletedCount,
        randomId: id,
      },
    } as UpdateResponse);
  } catch (error: any) {
    console.error('刪除分享清單錯誤:', error);

    return NextResponse.json(
      {
        success: false,
        error: '刪除分享清單失敗，請稍後再試',
      } as UpdateResponse,
      { status: 500 }
    );
  }
}

