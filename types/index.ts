// 網站項目類型
export interface WebsiteItem {
  title: string;
  url: string;
  note?: string; // 備註（可選）
}

// 分享清單類型
export interface SharedList {
  _id?: string;
  randomId: string;
  customId?: string;
  url: string;
  name: string;
  expireTime: Date;
  websiteList: WebsiteItem[];
  createdAt?: Date;
  updatedAt?: Date;
}

// API 請求/回應類型
export interface CreateListRequest {
  websiteList: WebsiteItem[];
  name?: string;
  customId?: string;
  expireDays?: number; // 預設 7 天（向後兼容）
  expireMinutes?: number; // 可選：分鐘級過期時間（向後兼容，用於測試）
  expireDuration?: string; // 可選：時間持續時間字串，格式：X天Y小時Z分鐘（例如："1天2小時30分鐘"）
}

export interface CreateListResponse {
  success: boolean;
  data?: {
    randomId: string;
    customId?: string;
    url: string;
    name: string;
    expireTime: Date;
  };
  error?: string;
}

export interface GetListResponse {
  success: boolean;
  data?: SharedList;
  error?: string;
}

export interface UpdateCustomIdRequest {
  customId: string;
}

export interface UpdateListRequest {
  websiteList: WebsiteItem[];
  name?: string;
}

export interface UpdateResponse {
  success: boolean;
  data?: any;
  error?: string;
}

