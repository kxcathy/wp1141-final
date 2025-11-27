// 網站項目類型
export interface WebsiteItem {
  title: string;
  url: string;
}

// 分享清單類型
export interface SharedList {
  _id?: string;
  randomId: string;
  customId?: string;
  url: string;
  expireTime: Date;
  websiteList: WebsiteItem[];
  createdAt?: Date;
  updatedAt?: Date;
}

// API 請求/回應類型
export interface CreateListRequest {
  websiteList: WebsiteItem[];
  customId?: string;
  expireDays?: number; // 預設 7 天
}

export interface CreateListResponse {
  success: boolean;
  data?: {
    randomId: string;
    customId?: string;
    url: string;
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
}

export interface UpdateResponse {
  success: boolean;
  data?: any;
  error?: string;
}

