import mongoose, { Schema, Model, type HydratedDocument } from 'mongoose';
import { SharedList, WebsiteItem } from '@/types';

export type SharedListDocument = HydratedDocument<SharedList>;

// 定義 WebsiteItem Schema
const WebsiteItemSchema = new Schema<WebsiteItem>({
  title: {
    type: String,
    required: [true, '網站標題為必填'],
    trim: true,
  },
  url: {
    type: String,
    required: [true, '網站網址為必填'],
    trim: true,
    validate: {
      validator: function(v: string) {
        // 簡單的 URL 驗證
        try {
          new URL(v);
          return true;
        } catch {
          return false;
        }
      },
      message: '請輸入有效的網址',
    },
  },
  note: {
    type: String,
    required: false,
    trim: true,
    maxlength: [500, '備註長度不可超過 500 個字元'],
    default: '',
  },
}, { _id: false });

// 定義 SharedList Schema
const SharedListSchema = new Schema<SharedList>(
  {
    randomId: {
      type: String,
      required: [true, '隨機 ID 為必填'],
      unique: true,
      index: true,
      trim: true,
    },
    customId: {
      type: String,
      unique: true,
      sparse: true, // 允許 null，但如果有值則必須唯一
      index: true,
      trim: true,
      validate: {
        validator: function(v: string | undefined) {
          // 自訂 ID 只能包含字母、數字、連字號和底線
          if (!v) return true; // 允許空值
          return /^[a-zA-Z0-9_-]+$/.test(v);
        },
        message: '自訂 ID 只能包含字母、數字、連字號(-)和底線(_)',
      },
    },
    url: {
      type: String,
      required: [true, '分享網址為必填'],
      trim: true,
    },
    name: {
      type: String,
      required: [true, '清單名稱為必填'],
      trim: true,
      maxlength: [120, '清單名稱長度不可超過 120 個字元'],
      default: '分享清單',
    },
    expireTime: {
      type: Date,
      required: [true, '過期時間為必填'],
      index: true, // 為過期時間建立索引，方便查詢和清理
    },
    websiteList: {
      type: [WebsiteItemSchema],
      required: [true, '網站列表為必填'],
      validate: {
        validator: function(v: WebsiteItem[]) {
          return Array.isArray(v) && v.length > 0;
        },
        message: '網站列表不能為空',
      },
    },
  },
  {
    timestamps: true, // 自動生成 createdAt 和 updatedAt
    collection: 'shared_lists', // 指定集合名稱
  }
);

// 建立索引（已在欄位定義中設定，這裡是額外說明）
// - randomId: unique index
// - customId: unique sparse index
// - expireTime: index (for cleanup queries)

// 建立 Model
const SharedListModel: Model<SharedList> =
  (mongoose.models.SharedList as Model<SharedList>) ||
  mongoose.model<SharedList>('SharedList', SharedListSchema);

export default SharedListModel;

