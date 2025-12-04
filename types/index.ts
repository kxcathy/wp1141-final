// 網站項目類型
export interface WebsiteItem {
  title: string;
  url: string;
  note?: string; // 備註（可選）
}

// 群組類型
export interface TabGroup {
  id: string; // 群組 ID
  name: string; // 群組名稱
  color: string; // 群組顏色（Chrome 顏色，如 'grey', 'blue', 'red' 等）
  tabs: WebsiteItem[]; // 群組內的分頁
  pinned?: boolean; // 群組是否釘選
  _insertAfterUngroupedIndex?: number; // 群組在視覺順序中的位置（可選）
}

// 分享清單類型
export interface SharedList {
  _id?: string;
  randomId: string;
  customId?: string;
  url: string;
  name: string;
  expireTime: Date;
  
  // 新結構（優先使用）
  groups?: TabGroup[]; // 群組陣列
  ungroupedTabs?: WebsiteItem[]; // 未分組的分頁
  
  // 舊結構（向後相容）
  websiteList?: WebsiteItem[]; // 扁平化的分頁列表（保留用於遷移）
  
  createdAt?: Date;
  updatedAt?: Date;
}

// API 請求/回應類型
export interface CreateListRequest {
  // 新結構（優先使用）
  groups?: TabGroup[]; // 群組陣列
  ungroupedTabs?: WebsiteItem[]; // 未分組的分頁
  
  // 舊結構（向後相容）
  websiteList?: WebsiteItem[]; // 扁平化的分頁列表
  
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
  // 新結構（優先使用）
  groups?: TabGroup[]; // 群組陣列
  ungroupedTabs?: WebsiteItem[]; // 未分組的分頁
  
  // 舊結構（向後相容）
  websiteList?: WebsiteItem[]; // 扁平化的分頁列表
  
  name?: string;
}

export interface UpdateResponse {
  success: boolean;
  data?: any;
  error?: string;
}

