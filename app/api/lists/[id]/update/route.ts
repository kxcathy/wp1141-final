import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import SharedListModel from '@/lib/models/SharedList';
import { UpdateListRequest, UpdateResponse } from '@/types';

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
    const { websiteList } = body;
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

    // 驗證網站列表
    if (!websiteList || !Array.isArray(websiteList) || websiteList.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: '網站列表不能為空',
        } as UpdateResponse,
        { status: 400 }
      );
    }

    // 驗證每個網站項目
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
      // note 欄位為可選，但如果提供則驗證長度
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
    list.websiteList = websiteList;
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

    // 回傳結果
    return NextResponse.json({
      success: true,
      data: {
        randomId: list.randomId,
        customId: list.customId,
        name: list.name,
        websiteList: list.websiteList,
        updatedAt: list.updatedAt,
      },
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

