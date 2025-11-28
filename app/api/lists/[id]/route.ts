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

    // 回傳清單資料
    return NextResponse.json({
      success: true,
      data: {
        _id: list._id.toString(),
        randomId: list.randomId,
        customId: list.customId,
        url: list.url,
        name: list.name,
        expireTime: list.expireTime,
        websiteList: list.websiteList,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
      },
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

