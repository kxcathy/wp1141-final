import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import SharedListModel from '@/lib/models/SharedList';
import { generateRandomId } from '@/utils/id-generator';
import { parseDuration, durationToDate } from '@/utils/parse-duration';
import { CreateListRequest, CreateListResponse } from '@/types';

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
    const { websiteList, customId, expireDays, expireMinutes, expireDuration } = body;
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

    // 驗證必填欄位
    if (!websiteList || !Array.isArray(websiteList) || websiteList.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: '網站列表不能為空',
        } as CreateListResponse,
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
          } as CreateListResponse,
          { status: 400 }
        );
      }
      // note 欄位為可選，但如果提供則驗證長度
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

    // 如果提供了自訂 ID，檢查是否已存在
    if (customId) {
      const existingList = await SharedListModel.findOne({
        $or: [{ customId }, { randomId: customId }],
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
    const newList = new SharedListModel({
      randomId: randomId!,
      customId: customId || undefined,
      url: shareUrl,
      name: listName,
      expireTime,
      websiteList,
    });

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
  } catch (error: any) {
    console.error('創建清單錯誤:', error);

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

    return NextResponse.json(
      {
        success: false,
        error: '創建清單失敗，請稍後再試',
      } as CreateListResponse,
      { status: 500 }
    );
  }
}

