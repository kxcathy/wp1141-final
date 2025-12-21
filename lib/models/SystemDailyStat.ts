import mongoose, { Schema, Model, type HydratedDocument } from 'mongoose';

export interface SystemDailyStat {
  date: string; // Format: "YYYY-MM-DD" (UTC), unique index
  totalInstalls: number; // 當日累計總安裝數
  totalLists: number; // 當日累計總清單數
  totalTabs: number; // 當日累計總分頁數
  activeUsers24h: number; // 過去 24 小時活躍用戶數 (DAU)
}

export type SystemDailyStatDocument = HydratedDocument<SystemDailyStat>;

const SystemDailyStatSchema = new Schema<SystemDailyStat>(
  {
    date: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      validate: {
        validator: function(v: string) {
          // 驗證日期格式為 YYYY-MM-DD
          return /^\d{4}-\d{2}-\d{2}$/.test(v);
        },
        message: '日期格式必須為 YYYY-MM-DD',
      },
    },
    totalInstalls: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalLists: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalTabs: {
      type: Number,
      default: 0,
      min: 0,
    },
    activeUsers24h: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    collection: 'system_daily_stats',
  }
);

// 建立 Model
const SystemDailyStatModel: Model<SystemDailyStat> =
  (mongoose.models.SystemDailyStat as Model<SystemDailyStat>) ||
  mongoose.model<SystemDailyStat>('SystemDailyStat', SystemDailyStatSchema);

export default SystemDailyStatModel;

