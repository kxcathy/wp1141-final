import mongoose, { Schema, Model, type HydratedDocument } from 'mongoose';

export interface WebStat {
  date: string; // Format: "YYYY-MM-DD"
  visitors: number;
  pageViews: number;
  visitorKeys?: string[]; // 用於去重的訪客識別（IP + User-Agent 的組合）
}

export type WebStatDocument = HydratedDocument<WebStat>;

const WebStatSchema = new Schema<WebStat>(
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
    visitors: {
      type: Number,
      default: 0,
      min: 0,
    },
    pageViews: {
      type: Number,
      default: 0,
      min: 0,
    },
    visitorKeys: {
      type: [String],
      default: [],
      required: false,
    },
  },
  {
    timestamps: true,
    collection: 'web_stats',
  }
);

// 建立 Model
const WebStatModel: Model<WebStat> =
  (mongoose.models.WebStat as Model<WebStat>) ||
  mongoose.model<WebStat>('WebStat', WebStatSchema);

export default WebStatModel;
