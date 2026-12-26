export interface ProductItem {
  id: string;
  storeId: string;
  name: string;
  category: string;
  description?: string;
  basePrice: number;
  markupPrice: number;
  isAvailable: boolean;
}

export interface CartItem {
  product: ProductItem;
  quantity: number;
}

export interface ErrandOrderRequest {
  storeId: string;
  dropZone: string;
  items: Array<{ productId: string; name: string; quantity: number; unitPrice: number }>;
  totalProductCost: number;
  convenienceFee: number;
  totalAmount: number;
}
export interface OrderSubmission {
  storeId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  dropZone: string;
  items: Array<{
    productId: string;
    name: string;
    quantity: number;
    unitPrice: number;
  }>;
  totalProductCost: number;
  convenienceFee: number;
  totalAmount: number;
}

export interface VirtualStore {
  id: string;
  name: string;
  hostName: string;
  hostStudentId: string;
  vendorOrigin: string;
  defaultConvenienceFee: number;
  markupPercentage: number;
  rating: number;
  isOpen: boolean;
}

export interface PricingBreakdown {
  basePrice: number;
  markupPercentage: number;
  markupAmount: number;
  subtotal: number;
  convenienceFee: number;
  grandTotal: number;
}
