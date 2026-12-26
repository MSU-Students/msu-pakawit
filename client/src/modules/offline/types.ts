export type SyncAction = 'CREATE' | 'UPDATE' | 'DELETE';
export type SyncStatus =
  | 'PENDING'
  | 'SYNCING'
  | 'SYNCED'
  | 'DUPLICATE_SKIPPED'
  | 'MODIFIED'
  | 'CONFLICT_REJECTED'
  | 'FAILED';

export interface SyncQueueItem {
  id?: number;
  idempotencyKey?: string;
  dropZoneId?: string;
  entityType: 'STORE' | 'PRODUCT' | 'ERRAND_ORDER' | 'SCHEDULE';
  entityId: string;
  clientOrderId?: string;
  serverOrderId?: string;
  action: SyncAction;
  payload: Record<string, any>;
  proposedPayload?: Record<string, any>;
  status: SyncStatus;
  retryCount: number;
  errorMessage?: string;
  reasonCode?: string;
  createdAt: number;
  updatedAt: number;
}

export interface LocalStore {
  id: string;
  hostStudentId: string;
  name: string;
  description?: string;
  vendorOrigin: string; // e.g., 'Commercial Center', 'MSU Main Gate', 'Cafeteria'
  physicalVendorName?: string;
  defaultConvenienceFee: number; // in PHP
  markupPercentage: number;
  inventoryMode?: 'VIRTUAL' | 'TRACKED';
  isActive: boolean;
  isSynced: boolean;
  lastSyncedAt?: number;
  updatedAt: number;
}

export interface LocalProduct {
  id: string;
  storeId: string;
  name: string;
  category: string;
  basePrice: number; // physical vendor price
  markupPrice: number; // calculated listed price
  stock?: number;
  isAvailable: boolean;
  isSynced: boolean;
  lastSyncedAt?: number;
  updatedAt: number;
}

export interface LocalCartItem {
  id: string;
  userId: string;
  storeId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  basePrice: number;
  convenienceFeeSnapshot: number;
  updatedAt: number;
}

export type UserRole = 'STUDENT' | 'EMPLOYEE' | 'COURIER';

export interface LocalUserProfile {
  userId: string;
  role: UserRole;
  displayName?: string;
  lastSyncedAt?: number;
  updatedAt: number;
}

export interface SyncMetadataRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface LocalErrandOrder {
  id: string;
  buyerStudentId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  runnerStudentId?: string;
  storeId: string;
  items: Array<{ productId: string; name: string; quantity: number; unitPrice: number }>;
  totalProductCost: number;
  convenienceFee: number;
  totalAmount: number;
  dropZone: string; // e.g. 'Science Complex Hub', 'Kasadpan Hall', 'CNSM Lobby'
  status: 'PENDING' | 'ACCEPTED' | 'PURCHASED' | 'DELIVERING' | 'COMPLETED' | 'CANCELLED';
  otpCode?: string;
  clientOrderId?: string;
  idempotencyKey?: string;
  dropZoneId?: string;
  serverOrderId?: string;
  syncStatus?: SyncStatus;
  reconciliationStatus?: SyncStatus;
  reconciliationMessage?: string;
  isSynced: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface LocalAcademicSchedule {
  id: string;
  studentId: string;
  dayOfWeek: number; // 0=Sunday, 1=Monday, ..., 6=Saturday
  startTime: string; // '08:30'
  endTime: string;   // '10:00'
  courseCode: string; // 'CS101'
  room: string;
  isLocked: boolean; // active guardrail
  isActive?: boolean;
  termEndsAt?: number;
  updatedAt?: number;
}
