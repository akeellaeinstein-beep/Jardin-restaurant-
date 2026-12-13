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

export type PaymentProviderCode = 'MTN_MOMO' | 'AIRTEL_MONEY' | 'CASH_ON_SITE' | 'OTHER_LINK';

export interface PaymentMethodConfig {
  id: string;
  label: string;
  providerCode: PaymentProviderCode;
  enabled: boolean;
  requiresPaymentLink: boolean;
  defaultPaymentLinkUrl: string | null;
  instructions: string;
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
  hotelEnabled: boolean;
  hotelCheckInTime: string;
  hotelCheckOutTime: string;
  paymentMethods: PaymentMethodConfig[];
  legalNotice: string;
  updatedAt: string;
}

export type FulfillmentType = 'pickup' | 'delivery';

export type PaymentStatus =
  | 'awaiting_payment'
  | 'payment_confirmed'
  | 'payment_failed'
  | 'payment_cancelled'
  | 'refunded';

export type FulfillmentStatus =
  | 'received'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export interface OrderItemSnapshot {
  dishId: string;
  name: string;
  unitPriceXaf: number;
  quantity: number;
  lineTotalXaf: number;
}

export interface TransactionPaymentDetails {
  chosenMethodId: string | null;
  chosenMethodLabel: string | null;
  paymentLinkUrl: string | null;
  paymentLinkNote: string | null;
  paymentLinkUpdatedAt: string | null;
  externalTransactionRef: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  verifierNote: string | null;
  isSimulation: boolean;
  lastStatusMessage: string | null;
}

export interface Order {
  id: string;
  orderNumber: string;
  accessCode: string;
  receiptNumber: string;
  verificationToken: string;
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
  payment: TransactionPaymentDetails;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOrderView {
  orderNumber: string;
  receiptNumber: string;
  verificationToken: string;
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
  payment: TransactionPaymentDetails;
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

export interface HotelRoom {
  id: string;
  name: string;
  description: string;
  pricePerNightXaf: number;
  maxGuests: number;
  totalUnits: number;
  amenities: string[];
  imageUrl: string | null;
  available: boolean;
  updatedAt: string;
}

export type HotelBookingStatus = 'pending' | 'confirmed' | 'refused' | 'cancelled';

export interface HotelBooking {
  id: string;
  bookingNumber: string;
  accessCode: string;
  receiptNumber: string;
  verificationToken: string;
  clientSubmissionToken: string;
  roomId: string;
  roomName: string;
  pricePerNightXaf: number;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  notes: string | null;
  totalXaf: number;
  currency: 'XAF';
  status: HotelBookingStatus;
  adminNote: string | null;
  paymentStatus: PaymentStatus;
  payment: TransactionPaymentDetails;
  createdAt: string;
  updatedAt: string;
}

export interface PublicHotelBookingView {
  bookingNumber: string;
  receiptNumber: string;
  verificationToken: string;
  roomId: string;
  roomName: string;
  pricePerNightXaf: number;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  customerName: string;
  customerPhoneMasked: string;
  notes: string | null;
  totalXaf: number;
  currency: 'XAF';
  status: HotelBookingStatus;
  adminNote: string | null;
  paymentStatus: PaymentStatus;
  payment: TransactionPaymentDetails;
  createdAt: string;
  updatedAt: string;
}

export type TransactionKind = 'order' | 'hotel_booking';

export interface ReceiptVerificationView {
  receiptNumber: string;
  reference: string;
  kind: TransactionKind;
  issuedAt: string;
  merchantName: string;
  merchantAddress: string;
  merchantCity: string;
  merchantContactLabel: string;
  currency: 'XAF';
  totalXaf: number;
  paymentStatus: PaymentStatus;
  chosenMethodLabel: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  verifierNote: string | null;
  isSimulation: boolean;
  summaryItems: {
    label: string;
    quantityLabel: string;
    amountXaf: number;
  }[];
  stayDates?: {
    checkIn: string;
    checkOut: string;
    nights: number;
  } | null;
  extraFeeXaf?: number;
  extraFeeLabel?: string | null;
  bookingStatus?: HotelBookingStatus | null;
  fulfillmentStatus?: FulfillmentStatus | null;
}
