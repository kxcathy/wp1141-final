import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import SharedListModel from '@/lib/models/SharedList';
import { UpdateCustomIdRequest, UpdateResponse } from '@/types';

/**
 * PUT /api/lists/[id]/custom-id
 * 更新清單的自訂 ID
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // 連接資料庫
    await connectDB();

    const { id } = params;
    const body: UpdateCustomIdRequest = await request.json();
    const { customId } = body;

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          error: '請提供清單 ID',
        } as UpdateResponse,
        { status: 400 }
      );
    }

    if (!customId || customId.trim() === '') {
      return NextResponse.json(
        {
          success: false,
          error: '自訂 ID 不能為空',
        } as UpdateResponse,
        { status: 400 }
      );
    }

    // 驗證自訂 ID 格式（只能包含字母、數字、連字號和底線）
    if (!/^[a-zA-Z0-9_-]+$/.test(customId)) {
      return NextResponse.json(
        {
          success: false,
          error: '自訂 ID 只能包含字母、數字、連字號(-)和底線(_)',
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

    // 檢查自訂 ID 是否已被其他清單使用
    const existingList = await SharedListModel.findOne({
      customId: customId.trim(),
      _id: { $ne: list._id }, // 排除自己
    });

    if (existingList) {
      return NextResponse.json(
        {
          success: false,
          error: '此自訂 ID 已被使用',
        } as UpdateResponse,
        { status: 409 }
      );
    }

    // 更新自訂 ID
    list.customId = customId.trim();
    list.updatedAt = new Date();
    await list.save();

    // 回傳結果
    return NextResponse.json({
      success: true,
      data: {
        customId: list.customId,
        updatedAt: list.updatedAt,
      },
    } as UpdateResponse);
  } catch (error: any) {
    console.error('更新自訂 ID 錯誤:', error);

    // 處理 MongoDB 唯一性錯誤
    if (error.code === 11000) {
      return NextResponse.json(
        {
          success: false,
          error: '此自訂 ID 已被使用',
        } as UpdateResponse,
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: '更新自訂 ID 失敗，請稍後再試',
      } as UpdateResponse,
      { status: 500 }
    );
  }
}

