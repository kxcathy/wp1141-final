import mongoose, { Schema, Model, type HydratedDocument } from 'mongoose';

export interface UserActivity {
  uuid: string;
  installedAt: Date;
  lastActiveAt: Date;
  geo: {
    country: string;
    city: string;
    region?: string;
  };
  stats: {
    listCount: number;
    publishedCount: number;
    tabCount: number;
  };
  meta: {
    platform?: string;
    topDomains?: Record<string, number>;
  };
}

export type UserActivityDocument = HydratedDocument<UserActivity>;

const UserActivitySchema = new Schema<UserActivity>(
  {
    uuid: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    installedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    geo: {
      country: {
        type: String,
        default: 'Unknown',
        index: true,
      },
      city: {
        type: String,
        default: 'Unknown',
      },
      region: {
        type: String,
        required: false,
      },
    },
    stats: {
      listCount: {
        type: Number,
        default: 0,
      },
      publishedCount: {
        type: Number,
        default: 0,
      },
      tabCount: {
        type: Number,
        default: 0,
      },
    },
    meta: {
      platform: {
        type: String,
        required: false,
      },
      topDomains: {
        // 使用一般物件儲存網域統計
        // key 允許包含 '.'（例如 youtube.com）
        type: Schema.Types.Mixed,
        required: false,
      },
    },
  },
  {
    timestamps: true,
    collection: 'user_activities',
  }
);

// 建立 Model
const UserActivityModel: Model<UserActivity> =
  (mongoose.models.UserActivity as Model<UserActivity>) ||
  mongoose.model<UserActivity>('UserActivity', UserActivitySchema);

export default UserActivityModel;
