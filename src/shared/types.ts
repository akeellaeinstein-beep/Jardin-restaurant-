export type DishCategory = string;

export const DEFAULT_DISH_CATEGORIES: string[] = [
  'Petit déjeuner',
  'Entrées',
  'Riz et accompagnements',
  'Plats principaux',
  'Grillades',
  'Boissons',
  'Glaces',
  'Desserts',
];

export interface Dish {
  id: string;
  name: string;
  description: string;
  priceXaf: number;
  category: DishCategory;
  imageUrl: string | null;
  available: boolean;
  stockQuantity: number | null;
  isPopular: boolean;
  prepMinutes: number;
  updatedAt: string;
}

export interface OpeningHour {
  day: string;
  hours: string;
  closed?: boolean;
}

export interface RestaurantSettings {
  name: string;
  tagline: string;
  address: string;
  neighborhood: string;
  city: string;
  timezone: string;
  whatsappDemoNumber: string;
  emailDemo: string;
  deliveryFeeXaf: number;
  dishOfTheDayId: string | null;
  categories: string[];
  openingHours: OpeningHour[];
  legalNotice: string;
  updatedAt: string;
}

export type FulfillmentType = 'pickup' | 'delivery';

export type PaymentStatus =
  | 'awaiting_payment'
  | 'pending_verification'
  | 'payment_confirmed'
  | 'payment_failed'
  | 'payment_cancelled'
  | 'refund_pending';

export type FulfillmentStatus =
  | 'received'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export type OpenPayProvider = 'MTN' | 'AIRTEL';

export type PaymentMode = 'openpay_push' | 'openpay_link' | 'manual_link' | 'simulation';

export interface OrderItemSnapshot {
  dishId: string;
  name: string;
  unitPriceXaf: number;
  quantity: number;
  lineTotalXaf: number;
}

export interface OrderPaymentDetails {
  mode: PaymentMode | null;
  provider: OpenPayProvider | null;
  paymentPhoneNumber: string | null;
  openpayReference: string | null;
  paymentLinkToken: string | null;
  paymentLinkUrl: string | null;
  manualPaymentLinkUrl: string | null;
  manualLinkNote: string | null;
  manualLinkUpdatedAt: string | null;
  idempotencyKey: string | null;
  lastGatewayMessage: string | null;
  lastCheckedAt: string | null;
  verifiedByOpenPay: boolean;
  isSimulation: boolean;
}

export interface Order {
  id: string;
  orderNumber: string;
  accessCode: string;
  clientSubmissionToken: string;
  customerName: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress: string | null;
  notes: string | null;
  items: OrderItemSnapshot[];
  subtotalXaf: number;
  deliveryFeeXaf: number;
  totalXaf: number;
  currency: 'XAF';
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  payment: OrderPaymentDetails;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOrderView {
  orderNumber: string;
  customerName: string;
  customerPhoneMasked: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress: string | null;
  notes: string | null;
  items: OrderItemSnapshot[];
  subtotalXaf: number;
  deliveryFeeXaf: number;
  totalXaf: number;
  currency: 'XAF';
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  payment: Omit<OrderPaymentDetails, 'idempotencyKey'>;
  createdAt: string;
  updatedAt: string;
}

export type ReservationStatus = 'pending' | 'confirmed' | 'refused';

export interface Reservation {
  id: string;
  reservationNumber: string;
  accessCode: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  date: string;
  time: string;
  partySize: number;
  notes: string | null;
  status: ReservationStatus;
  adminNote: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicReservationView {
  reservationNumber: string;
  customerName: string;
  customerPhoneMasked: string;
  date: string;
  time: string;
  partySize: number;
  notes: string | null;
  status: ReservationStatus;
  adminNote: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}
