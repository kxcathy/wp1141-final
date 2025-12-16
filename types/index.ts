// 網站項目類型
export interface WebsiteItem {
  title: string;
  url: string;
  note?: string; // 備註（可選）
  pinned?: boolean; // 分頁是否釘選
  favIconUrl?: string; // 網站圖示 URL（可選）
}

// 統一的清單項目類型（新結構）
export interface ListItem {
  type: 'group' | 'ungroup';
  id: string;
  color?: string; // group 必填
  name?: string; // group 必填
  pinned: boolean;
  tabs: WebsiteItem[]; // group: 可以有多個, ungroup: 只能有一個
  // 注意：不再使用 _insertAfterUngroupedIndex，items 陣列的順序即為視覺順序
}

// 群組類型（保留用於向後兼容和遷移）
export interface TabGroup {
  id: string; // 群組 ID
  name: string; // 群組名稱
  color: string; // 群組顏色（Chrome 顏色，如 'grey', 'blue', 'red' 等）
  tabs: WebsiteItem[]; // 群組內的分頁
  pinned?: boolean; // 群組是否釘選
  _insertAfterUngroupedIndex?: number; // 群組在視覺順序中的位置（可選，舊結構使用）
}

// 分享清單類型
export interface SharedList {
  _id?: string;
  randomId: string;
  customId?: string;
  url: string;
  name: string;
  expireTime: Date;
  
  // 最新結構（優先使用）- items 陣列的順序即為視覺順序
  items?: ListItem[]; // 統一的項目陣列，包含群組和未分組分頁
  
  // 舊結構（向後相容，用於遷移）
  groups?: TabGroup[]; // 群組陣列
  ungroupedTabs?: WebsiteItem[]; // 未分組的分頁
  
  // 更舊的結構（向後相容）
  websiteList?: WebsiteItem[]; // 扁平化的分頁列表（保留用於遷移）
  
  createdAt?: Date;
  updatedAt?: Date;
}

// API 請求/回應類型
export interface CreateListRequest {
  // 最新結構（優先使用）
  items?: ListItem[]; // 統一的項目陣列
  
  // 舊結構（向後相容，用於遷移）
  groups?: TabGroup[]; // 群組陣列
  ungroupedTabs?: WebsiteItem[]; // 未分組的分頁
  
  // 更舊的結構（向後相容）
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
  // 最新結構（優先使用）
  items?: ListItem[]; // 統一的項目陣列
  
  // 舊結構（向後相容，用於遷移）
  groups?: TabGroup[]; // 群組陣列
  ungroupedTabs?: WebsiteItem[]; // 未分組的分頁
  
  // 更舊的結構（向後相容）
  websiteList?: WebsiteItem[]; // 扁平化的分頁列表
  
  name?: string;
}

export interface UpdateResponse {
  success: boolean;
  data?: any;
  error?: string;
}

