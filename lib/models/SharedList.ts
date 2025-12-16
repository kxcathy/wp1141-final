import mongoose, { Schema, Model, type HydratedDocument } from 'mongoose';
import { SharedList, WebsiteItem, TabGroup, ListItem } from '@/types';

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
  favIconUrl: {
    type: String,
    required: false,
    trim: true,
  },
}, { _id: false });

// 定義 TabGroup Schema
const TabGroupSchema = new Schema<TabGroup>({
  id: {
    type: String,
    required: [true, '群組 ID 為必填'],
    trim: true,
  },
  name: {
    type: String,
    required: [true, '群組名稱為必填'],
    trim: true,
    maxlength: [120, '群組名稱長度不可超過 120 個字元'],
  },
  color: {
    type: String,
    required: [true, '群組顏色為必填'],
    trim: true,
    default: 'grey',
  },
  tabs: {
    type: [WebsiteItemSchema],
    required: [true, '群組分頁列表為必填'],
    default: [],
  },
  pinned: {
    type: Boolean,
    required: false,
    default: false,
  },
  _insertAfterUngroupedIndex: {
    type: Number,
    required: false,
  },
}, { _id: false });

// 定義 ListItem Schema（新結構）
const ListItemSchema = new Schema<ListItem>({
  type: {
    type: String,
    required: [true, '項目類型為必填'],
    enum: ['group', 'ungroup'],
  },
  id: {
    type: String,
    required: [true, '項目 ID 為必填'],
    trim: true,
  },
  color: {
    type: String,
    required: false,
    trim: true,
  },
  name: {
    type: String,
    required: false,
    trim: true,
    maxlength: [120, '群組名稱長度不可超過 120 個字元'],
  },
  pinned: {
    type: Boolean,
    required: [true, '釘選狀態為必填'],
    default: false,
  },
  tabs: {
    type: [WebsiteItemSchema],
    required: [true, '分頁列表為必填'],
    default: [],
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
    // 最新結構（優先使用）- items 陣列的順序即為視覺順序
    items: {
      type: [ListItemSchema],
      required: false,
      default: [],
    },
    // 舊結構（向後相容）
    groups: {
      type: [TabGroupSchema],
      required: false,
      default: [],
    },
    ungroupedTabs: {
      type: [WebsiteItemSchema],
      required: false,
      default: [],
    },
    // 更舊的結構（向後相容）
    websiteList: {
      type: [WebsiteItemSchema],
      required: false,
    },
  },
  {
    timestamps: true, // 自動生成 createdAt 和 updatedAt
    collection: 'shared_lists', // 指定集合名稱
    validateBeforeSave: true,
  }
);

// 添加自定義驗證：確保至少有一種結構存在且不為空
SharedListSchema.pre('validate', function(next) {
  const doc = this as SharedListDocument;
  
  // 計算最新結構（items）的總分頁數
  let itemsTabCount = 0;
  if (doc.items && Array.isArray(doc.items)) {
    doc.items.forEach((item) => {
      if (item.tabs && Array.isArray(item.tabs)) {
        itemsTabCount += item.tabs.length;
      }
    });
  }
  
  // 計算舊結構（groups + ungroupedTabs）的總分頁數
  let oldStructureTabCount = 0;
  if (doc.ungroupedTabs && Array.isArray(doc.ungroupedTabs)) {
    oldStructureTabCount += doc.ungroupedTabs.length;
  }
  if (doc.groups && Array.isArray(doc.groups)) {
    doc.groups.forEach((group) => {
      if (group.tabs && Array.isArray(group.tabs)) {
        oldStructureTabCount += group.tabs.length;
      }
    });
  }
  
  // 計算更舊結構（websiteList）的分頁數
  const legacyTabCount = (doc.websiteList && Array.isArray(doc.websiteList)) 
    ? doc.websiteList.length 
    : 0;
  
  // 至少需要一種結構且不為空
  if (itemsTabCount === 0 && oldStructureTabCount === 0 && legacyTabCount === 0) {
    return next(new Error('清單必須包含至少一個分頁（使用 items、groups + ungroupedTabs 或 websiteList）'));
  }
  
  // 驗證 items 結構的完整性
  if (doc.items && Array.isArray(doc.items)) {
    for (const item of doc.items) {
      if (item.type === 'group') {
        if (!item.id || !item.name || !item.color) {
          return next(new Error('群組項目必須包含 id、name 和 color'));
        }
      } else if (item.type === 'ungroup') {
        if (!item.id) {
          return next(new Error('未分組項目必須包含 id'));
        }
        if (!item.tabs || item.tabs.length !== 1) {
          return next(new Error('未分組項目必須包含且僅包含一個分頁'));
        }
      }
    }
  }
  
  next();
});

// 建立索引（已在欄位定義中設定，這裡是額外說明）
// - randomId: unique index
// - customId: unique sparse index
// - expireTime: index (for cleanup queries)

// 建立 Model
const SharedListModel: Model<SharedList> =
  (mongoose.models.SharedList as Model<SharedList>) ||
  mongoose.model<SharedList>('SharedList', SharedListSchema);

export default SharedListModel;

