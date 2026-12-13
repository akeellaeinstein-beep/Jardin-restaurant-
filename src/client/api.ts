import {
  createDemoSeedHotelBookings,
  createDemoSeedReservations,
  createSeedDishes,
  createSeedPaymentMethods,
  createSeedRooms,
  createSeedSettings,
} from '../shared/seed';
import {
  computeStayNights,
  getRoomAvailableUnits,
  getTodayBrazzavilleIso,
} from '../shared/hotelUtils';
import type {
  Dish,
  FulfillmentStatus,
  FulfillmentType,
  HotelBooking,
  HotelBookingStatus,
  HotelRoom,
  Order,
  OrderItemSnapshot,
  PaymentStatus,
  PublicHotelBookingView,
  PublicOrderView,
  PublicReservationView,
  ReceiptVerificationView,
  Reservation,
  ReservationStatus,
  RestaurantSettings,
  TransactionKind,
  TransactionPaymentDetails,
} from '../shared/types';

export type AppRuntimeMode = 'production' | 'demo';

export interface RoomAvailabilityResult {
  room: HotelRoom;
  nights: number;
  totalXaf: number;
  availableUnits: number;
  bookable: boolean;
  fitsGuests: boolean;
}

export interface AdminDashboardData {
  stats: {
    totalRealOrders: number;
    confirmedRealOrders: number;
    pendingRealOrders: number;
    confirmedRealRevenueXaf: number;
    simulationOrdersCount: number;
    availableDishesCount: number;
    pendingReservationsCount: number;
    pendingHotelBookingsCount: number;
    confirmedHotelBookingsCount: number;
  };
  orders: Order[];
  reservations: Reservation[];
  dishes: Dish[];
  rooms: HotelRoom[];
  hotelBookings: HotelBooking[];
  settings: RestaurantSettings;
}

interface DemoLocalStore {
  settings: RestaurantSettings;
  dishes: Dish[];
  orders: Order[];
  reservations: Reservation[];
  rooms: HotelRoom[];
  hotelBookings: HotelBooking[];
}

const DEMO_STORAGE_KEY = 'jdb_demo_store_v2';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const FORCED_DEMO = import.meta.env.VITE_APP_MODE === 'demo';

let activeRuntimeMode: AppRuntimeMode = FORCED_DEMO ? 'demo' : 'production';

export function getRuntimeMode(): AppRuntimeMode {
  return activeRuntimeMode;
}

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

function generateBrowserToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomCode(len = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function readDemoStore(): DemoLocalStore {
  const now = new Date().toISOString();
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoLocalStore;
      if (parsed && parsed.settings && Array.isArray(parsed.dishes)) {
        if (!Array.isArray(parsed.orders)) parsed.orders = [];
        if (!Array.isArray(parsed.reservations)) parsed.reservations = [];
        if (!Array.isArray(parsed.rooms)) parsed.rooms = createSeedRooms(now);
        if (!Array.isArray(parsed.hotelBookings)) {
          parsed.hotelBookings = createDemoSeedHotelBookings(now);
        }
        if (typeof parsed.settings.hotelEnabled !== 'boolean') {
          parsed.settings.hotelEnabled = true;
        }
        if (!Array.isArray(parsed.settings.paymentMethods)) {
          parsed.settings.paymentMethods = createSeedPaymentMethods();
        }
        return parsed;
      }
    }
  } catch {
    // Fallback to fresh seed
  }
  const initial: DemoLocalStore = {
    settings: createSeedSettings(now),
    dishes: createSeedDishes(now),
    orders: [],
    reservations: createDemoSeedReservations(now),
    rooms: createSeedRooms(now),
    hotelBookings: createDemoSeedHotelBookings(now),
  };
  writeDemoStore(initial);
  return initial;
}

function writeDemoStore(store: DemoLocalStore): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, 3)} •••• ${digits.slice(-4)}`;
}

function toPublicOrder(order: Order): PublicOrderView {
  return {
    orderNumber: order.orderNumber,
    receiptNumber: order.receiptNumber,
    verificationToken: order.verificationToken,
    customerName: order.customerName,
    customerPhoneMasked: maskPhone(order.customerPhone),
    fulfillmentType: order.fulfillmentType,
    deliveryAddress: order.deliveryAddress,
    notes: order.notes,
    items: order.items,
    subtotalXaf: order.subtotalXaf,
    deliveryFeeXaf: order.deliveryFeeXaf,
    totalXaf: order.totalXaf,
    currency: order.currency,
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    payment: order.payment,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function toPublicHotelBooking(b: HotelBooking): PublicHotelBookingView {
  return {
    bookingNumber: b.bookingNumber,
    receiptNumber: b.receiptNumber,
    verificationToken: b.verificationToken,
    roomId: b.roomId,
    roomName: b.roomName,
    pricePerNightXaf: b.pricePerNightXaf,
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    nights: b.nights,
    guests: b.guests,
    customerName: b.customerName,
    customerPhoneMasked: maskPhone(b.customerPhone),
    notes: b.notes,
    totalXaf: b.totalXaf,
    currency: b.currency,
    status: b.status,
    adminNote: b.adminNote,
    paymentStatus: b.paymentStatus,
    payment: b.payment,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

function toPublicReservation(r: Reservation): PublicReservationView {
  return {
    reservationNumber: r.reservationNumber,
    customerName: r.customerName,
    customerPhoneMasked: maskPhone(r.customerPhone),
    date: r.date,
    time: r.time,
    partySize: r.partySize,
    notes: r.notes,
    status: r.status,
    adminNote: r.adminNote,
    isDemo: r.isDemo,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function checkDemoSecret(accessCode: string, phone: string, secret: string): boolean {
  const clean = secret.trim();
  const digits = phone.replace(/\D/g, '');
  return (
    clean.toUpperCase() === accessCode.toUpperCase() ||
    (/^\d{4}$/.test(clean) && digits.endsWith(clean))
  );
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erreur HTTP ${res.status}`);
  }
  return data as T;
}

export async function loadEstablishment(): Promise<{
  mode: AppRuntimeMode;
  settings: RestaurantSettings;
  dishes: Dish[];
  rooms: HotelRoom[];
}> {
  if (!FORCED_DEMO) {
    try {
      const res = await fetch(apiUrl('/api/restaurant'), {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          settings: RestaurantSettings;
          dishes: Dish[];
          rooms: HotelRoom[];
        };
        activeRuntimeMode = 'production';
        return {
          mode: 'production',
          settings: data.settings,
          dishes: data.dishes,
          rooms: data.rooms || [],
        };
      }
    } catch {
      // Static hosting without backend: fall back cleanly to DEMO mode
    }
  }

  activeRuntimeMode = 'demo';
  const store = readDemoStore();
  return {
    mode: 'demo',
    settings: store.settings,
    dishes: store.dishes,
    rooms: store.rooms,
  };
}

// --- QR Verification (Public, PII-free) ---
export async function verifyReceiptToken(token: string): Promise<{
  verification: ReceiptVerificationView;
}> {
  const clean = token.trim().toLowerCase();
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl(`/api/verify/${encodeURIComponent(clean)}`));
  }

  const store = readDemoStore();
  const order = store.orders.find((o) => o.verificationToken.toLowerCase() === clean);
  if (order) {
    return {
      verification: {
        receiptNumber: order.receiptNumber,
        reference: order.orderNumber,
        kind: 'order',
        issuedAt: order.createdAt,
        merchantName: store.settings.name,
        merchantAddress: store.settings.address,
        merchantCity: store.settings.city,
        merchantContactLabel: `${store.settings.whatsappDemoNumber} · ${store.settings.emailDemo}`,
        currency: 'XAF',
        totalXaf: order.totalXaf,
        paymentStatus: order.paymentStatus,
        chosenMethodLabel: order.payment.chosenMethodLabel,
        verifiedBy: order.payment.verifiedBy,
        verifiedAt: order.payment.verifiedAt,
        verifierNote: order.payment.verifierNote,
        isSimulation: order.payment.isSimulation,
        summaryItems: order.items.map((i) => ({
          label: i.name,
          quantityLabel: `${i.quantity} ×`,
          amountXaf: i.lineTotalXaf,
        })),
        extraFeeXaf: order.deliveryFeeXaf,
        extraFeeLabel:
          order.fulfillmentType === 'delivery' ? 'Frais de livraison' : 'Retrait sur place',
        fulfillmentStatus: order.fulfillmentStatus,
      },
    };
  }

  const booking = store.hotelBookings.find((b) => b.verificationToken.toLowerCase() === clean);
  if (booking) {
    return {
      verification: {
        receiptNumber: booking.receiptNumber,
        reference: booking.bookingNumber,
        kind: 'hotel_booking',
        issuedAt: booking.createdAt,
        merchantName: store.settings.name,
        merchantAddress: store.settings.address,
        merchantCity: store.settings.city,
        merchantContactLabel: `${store.settings.whatsappDemoNumber} · ${store.settings.emailDemo}`,
        currency: 'XAF',
        totalXaf: booking.totalXaf,
        paymentStatus: booking.paymentStatus,
        chosenMethodLabel: booking.payment.chosenMethodLabel,
        verifiedBy: booking.payment.verifiedBy,
        verifiedAt: booking.payment.verifiedAt,
        verifierNote: booking.payment.verifierNote,
        isSimulation: booking.payment.isSimulation,
        summaryItems: [
          {
            label: booking.roomName,
            quantityLabel: `${booking.nights} nuit(s) · ${booking.guests} pers.`,
            amountXaf: booking.totalXaf,
          },
        ],
        stayDates: {
          checkIn: booking.checkIn,
          checkOut: booking.checkOut,
          nights: booking.nights,
        },
        bookingStatus: booking.status,
      },
    };
  }

  throw new Error('Aucun reçu correspondant à ce QR code dans la démo locale.');
}

// --- Restaurant Orders ---
export async function createOrder(payload: {
  customerName: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress: string | null;
  notes: string | null;
  paymentMethodId?: string;
  clientSubmissionToken: string;
  items: { dishId: string; quantity: number }[];
}): Promise<{ order: PublicOrderView; accessCode: string }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl('/api/orders'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  const store = readDemoStore();
  const existing = store.orders.find(
    (o) => o.clientSubmissionToken === payload.clientSubmissionToken
  );
  if (existing) {
    return { order: toPublicOrder(existing), accessCode: existing.accessCode };
  }

  if (payload.customerName.trim().length < 2) {
    throw new Error('Veuillez saisir un nom complet valide.');
  }
  if (payload.customerPhone.replace(/\D/g, '').length < 9) {
    throw new Error('Veuillez saisir un numéro de téléphone congolais valide.');
  }
  if (
    payload.fulfillmentType === 'delivery' &&
    (!payload.deliveryAddress || payload.deliveryAddress.trim().length < 5)
  ) {
    throw new Error('Veuillez préciser votre adresse de livraison à Brazzaville.');
  }

  const method = payload.paymentMethodId
    ? store.settings.paymentMethods.find((m) => m.id === payload.paymentMethodId && m.enabled)
    : store.settings.paymentMethods.find((m) => m.enabled);

  const snapshots: OrderItemSnapshot[] = [];
  let subtotalXaf = 0;

  for (const item of payload.items) {
    const dish = store.dishes.find((d) => d.id === item.dishId);
    if (!dish) throw new Error('Plat introuvable.');
    if (!dish.available) throw new Error(`Le plat « ${dish.name} » est indisponible.`);
    if (dish.stockQuantity !== null && item.quantity > dish.stockQuantity) {
      throw new Error(`Stock insuffisant pour « ${dish.name} ».`);
    }
    const lineTotal = dish.priceXaf * item.quantity;
    subtotalXaf += lineTotal;
    snapshots.push({
      dishId: dish.id,
      name: dish.name,
      unitPriceXaf: dish.priceXaf,
      quantity: item.quantity,
      lineTotalXaf: lineTotal,
    });
  }

  for (const snap of snapshots) {
    const dish = store.dishes.find((d) => d.id === snap.dishId);
    if (dish && dish.stockQuantity !== null) {
      dish.stockQuantity = Math.max(0, dish.stockQuantity - snap.quantity);
      if (dish.stockQuantity === 0) dish.available = false;
    }
  }

  const deliveryFeeXaf =
    payload.fulfillmentType === 'delivery' ? store.settings.deliveryFeeXaf : 0;
  const now = new Date().toISOString();
  const orderNumber = `JDB-DEMO-${randomCode(4)}`;

  const payment: TransactionPaymentDetails = {
    chosenMethodId: method?.id || null,
    chosenMethodLabel: method?.label || null,
    paymentLinkUrl: method?.defaultPaymentLinkUrl || null,
    paymentLinkNote: method?.defaultPaymentLinkUrl ? method.instructions : null,
    paymentLinkUpdatedAt: method?.defaultPaymentLinkUrl ? now : null,
    externalTransactionRef: null,
    verifiedBy: null,
    verifiedAt: null,
    verifierNote: null,
    isSimulation: true,
    lastStatusMessage: 'MODE DÉMO — Enregistrée localement dans votre navigateur.',
  };

  const order: Order = {
    id: crypto.randomUUID(),
    orderNumber,
    accessCode: randomCode(6),
    receiptNumber: `REC-${orderNumber}`,
    verificationToken: generateBrowserToken(),
    clientSubmissionToken: payload.clientSubmissionToken,
    customerName: payload.customerName.trim(),
    customerPhone: payload.customerPhone.trim(),
    fulfillmentType: payload.fulfillmentType,
    deliveryAddress: payload.fulfillmentType === 'delivery' ? payload.deliveryAddress : null,
    notes: payload.notes,
    items: snapshots,
    subtotalXaf,
    deliveryFeeXaf,
    totalXaf: subtotalXaf + deliveryFeeXaf,
    currency: 'XAF',
    paymentStatus: 'awaiting_payment',
    fulfillmentStatus: 'received',
    payment,
    createdAt: now,
    updatedAt: now,
  };

  store.orders.unshift(order);
  writeDemoStore(store);
  return { order: toPublicOrder(order), accessCode: order.accessCode };
}

export async function getOrder(
  orderNumber: string,
  secret: string
): Promise<{ order: PublicOrderView }> {
  const cleanNum = orderNumber.trim().toUpperCase();
  const cleanSecret = secret.trim();

  if (activeRuntimeMode === 'production') {
    const isLast4 = /^\d{4}$/.test(cleanSecret);
    const param = isLast4
      ? `phoneLast4=${encodeURIComponent(cleanSecret)}`
      : `code=${encodeURIComponent(cleanSecret)}`;
    return fetchJson(apiUrl(`/api/orders/${encodeURIComponent(cleanNum)}?${param}`));
  }

  const store = readDemoStore();
  const order = store.orders.find((o) => o.orderNumber === cleanNum);
  if (!order) throw new Error('Commande introuvable dans la démo locale.');
  if (!checkDemoSecret(order.accessCode, order.customerPhone, cleanSecret)) {
    throw new Error('Code de suivi ou 4 derniers chiffres du téléphone incorrects.');
  }
  return { order: toPublicOrder(order) };
}

// --- Hotel Availability & Bookings ---
export async function checkHotelAvailability(params: {
  checkIn: string;
  checkOut: string;
  guests: number;
}): Promise<{
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  availability: RoomAvailabilityResult[];
}> {
  if (activeRuntimeMode === 'production') {
    const qs = new URLSearchParams({
      checkIn: params.checkIn,
      checkOut: params.checkOut,
      guests: String(params.guests),
    });
    return fetchJson(apiUrl(`/api/hotel/availability?${qs.toString()}`));
  }

  const store = readDemoStore();
  if (!store.settings.hotelEnabled) {
    throw new Error('Le module hôtel est actuellement désactivé.');
  }
  const nights = computeStayNights(params.checkIn, params.checkOut);
  if (nights === null) {
    throw new Error('Dates d’arrivée et de départ invalides.');
  }
  const today = getTodayBrazzavilleIso();
  if (params.checkIn < today) {
    throw new Error(`La date d’arrivée ne peut pas être antérieure à ${today}.`);
  }

  return {
    checkIn: params.checkIn,
    checkOut: params.checkOut,
    nights,
    guests: params.guests,
    availability: store.rooms.map((room) => {
      const availableUnits = getRoomAvailableUnits(
        room,
        store.hotelBookings,
        params.checkIn,
        params.checkOut
      );
      const fitsGuests = params.guests >= 1 && params.guests <= room.maxGuests;
      return {
        room,
        nights,
        totalXaf: room.pricePerNightXaf * nights,
        availableUnits,
        bookable: availableUnits > 0 && fitsGuests,
        fitsGuests,
      };
    }),
  };
}

export async function createHotelBooking(payload: {
  roomId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  notes?: string;
  paymentMethodId?: string;
  clientSubmissionToken: string;
}): Promise<{ booking: PublicHotelBookingView; accessCode: string }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl('/api/hotel/bookings'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  const store = readDemoStore();
  if (!store.settings.hotelEnabled) {
    throw new Error('Le module hôtel est désactivé.');
  }
  const existing = store.hotelBookings.find(
    (b) => b.clientSubmissionToken === payload.clientSubmissionToken
  );
  if (existing) {
    return { booking: toPublicHotelBooking(existing), accessCode: existing.accessCode };
  }

  const nights = computeStayNights(payload.checkIn, payload.checkOut);
  if (nights === null) throw new Error('Dates de séjour invalides.');
  const today = getTodayBrazzavilleIso();
  if (payload.checkIn < today) {
    throw new Error(`La date d’arrivée ne peut pas être antérieure à ${today}.`);
  }
  if (payload.customerName.trim().length < 2) {
    throw new Error('Veuillez saisir votre nom complet.');
  }
  if (payload.customerPhone.replace(/\D/g, '').length < 9) {
    throw new Error('Veuillez saisir un numéro de téléphone valide.');
  }

  const room = store.rooms.find((r) => r.id === payload.roomId);
  if (!room) throw new Error('Chambre introuvable.');
  if (!room.available) throw new Error(`« ${room.name} » est fermée à la réservation.`);
  if (payload.guests > room.maxGuests) {
    throw new Error(`Capacité maximale dépassée (${room.maxGuests} pers. max).`);
  }
  const availableUnits = getRoomAvailableUnits(
    room,
    store.hotelBookings,
    payload.checkIn,
    payload.checkOut
  );
  if (availableUnits <= 0) {
    throw new Error(`Aucune disponibilité pour « ${room.name} » sur ces dates.`);
  }

  const method = payload.paymentMethodId
    ? store.settings.paymentMethods.find((m) => m.id === payload.paymentMethodId && m.enabled)
    : store.settings.paymentMethods.find((m) => m.enabled);

  const now = new Date().toISOString();
  const bookingNumber = `HTL-DEMO-${randomCode(4)}`;
  const booking: HotelBooking = {
    id: crypto.randomUUID(),
    bookingNumber,
    accessCode: randomCode(6),
    receiptNumber: `REC-${bookingNumber}`,
    verificationToken: generateBrowserToken(),
    clientSubmissionToken: payload.clientSubmissionToken,
    roomId: room.id,
    roomName: room.name,
    pricePerNightXaf: room.pricePerNightXaf,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    nights,
    guests: payload.guests,
    customerName: payload.customerName.trim(),
    customerPhone: payload.customerPhone.trim(),
    customerEmail: payload.customerEmail?.trim() || null,
    notes: payload.notes?.trim() || null,
    totalXaf: room.pricePerNightXaf * nights,
    currency: 'XAF',
    status: 'pending',
    adminNote: null,
    paymentStatus: 'awaiting_payment',
    payment: {
      chosenMethodId: method?.id || null,
      chosenMethodLabel: method?.label || null,
      paymentLinkUrl: method?.defaultPaymentLinkUrl || null,
      paymentLinkNote: method?.defaultPaymentLinkUrl ? method.instructions : null,
      paymentLinkUpdatedAt: method?.defaultPaymentLinkUrl ? now : null,
      externalTransactionRef: null,
      verifiedBy: null,
      verifiedAt: null,
      verifierNote: null,
      isSimulation: true,
      lastStatusMessage: 'MODE DÉMO — Demande enregistrée localement dans votre navigateur.',
    },
    createdAt: now,
    updatedAt: now,
  };

  store.hotelBookings.unshift(booking);
  writeDemoStore(store);
  return { booking: toPublicHotelBooking(booking), accessCode: booking.accessCode };
}

export async function getHotelBooking(
  bookingNumber: string,
  secret: string
): Promise<{ booking: PublicHotelBookingView }> {
  const cleanNum = bookingNumber.trim().toUpperCase();
  const cleanSecret = secret.trim();

  if (activeRuntimeMode === 'production') {
    const isLast4 = /^\d{4}$/.test(cleanSecret);
    const param = isLast4
      ? `phoneLast4=${encodeURIComponent(cleanSecret)}`
      : `code=${encodeURIComponent(cleanSecret)}`;
    return fetchJson(apiUrl(`/api/hotel/bookings/${encodeURIComponent(cleanNum)}?${param}`));
  }

  const store = readDemoStore();
  const booking = store.hotelBookings.find((b) => b.bookingNumber === cleanNum);
  if (!booking) throw new Error('Réservation hôtel introuvable dans la démo locale.');
  if (!checkDemoSecret(booking.accessCode, booking.customerPhone, cleanSecret)) {
    throw new Error('Code de suivi ou 4 derniers chiffres du téléphone incorrects.');
  }
  return { booking: toPublicHotelBooking(booking) };
}

// --- Customer Transaction Payment Method Selection & UI Simulation ---
export async function updateTransactionPaymentMethod(
  kind: TransactionKind,
  ref: string,
  payload: { accessCode?: string; phoneLast4?: string; paymentMethodId: string }
): Promise<{ order?: PublicOrderView; booking?: PublicHotelBookingView }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(
      apiUrl(`/api/transactions/${kind}/${encodeURIComponent(ref)}/payment-method`),
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  }

  const store = readDemoStore();
  const method = store.settings.paymentMethods.find(
    (m) => m.id === payload.paymentMethodId && m.enabled
  );
  if (!method) throw new Error('Moyen de paiement introuvable ou désactivé.');

  const target =
    kind === 'order'
      ? store.orders.find((o) => o.orderNumber === ref.toUpperCase())
      : store.hotelBookings.find((b) => b.bookingNumber === ref.toUpperCase());
  if (!target) throw new Error('Dossier introuvable.');

  target.payment.chosenMethodId = method.id;
  target.payment.chosenMethodLabel = method.label;
  if (!target.payment.paymentLinkUrl && method.defaultPaymentLinkUrl) {
    target.payment.paymentLinkUrl = method.defaultPaymentLinkUrl;
    target.payment.paymentLinkNote = method.instructions;
    target.payment.paymentLinkUpdatedAt = new Date().toISOString();
  }
  target.payment.lastStatusMessage = `Moyen de paiement choisi : ${method.label}.`;
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);

  return kind === 'order'
    ? { order: toPublicOrder(target as Order) }
    : { booking: toPublicHotelBooking(target as HotelBooking) };
}

export async function simulateTransactionUi(
  kind: TransactionKind,
  ref: string,
  payload: { accessCode?: string; phoneLast4?: string; simulationOutcome: PaymentStatus }
): Promise<{ order?: PublicOrderView; booking?: PublicHotelBookingView }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(
      apiUrl(`/api/transactions/${kind}/${encodeURIComponent(ref)}/simulate-ui`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  }

  const store = readDemoStore();
  const target =
    kind === 'order'
      ? store.orders.find((o) => o.orderNumber === ref.toUpperCase())
      : store.hotelBookings.find((b) => b.bookingNumber === ref.toUpperCase());
  if (!target) throw new Error('Dossier introuvable.');

  target.paymentStatus = payload.simulationOutcome;
  target.payment.isSimulation = true;
  target.payment.verifiedBy = null;
  target.payment.verifiedAt = null;
  target.payment.lastStatusMessage =
    'SIMULATION — AUCUN ARGENT TRANSFÉRÉ (mode démo local).';
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);

  return kind === 'order'
    ? { order: toPublicOrder(target as Order) }
    : { booking: toPublicHotelBooking(target as HotelBooking) };
}

// --- Table Reservations ---
export async function createReservation(payload: {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  date: string;
  time: string;
  partySize: number;
  notes?: string;
}): Promise<{ reservation: PublicReservationView; accessCode: string }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl('/api/reservations'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  if (payload.customerName.trim().length < 2) {
    throw new Error('Veuillez saisir votre nom complet.');
  }
  if (payload.customerPhone.replace(/\D/g, '').length < 9) {
    throw new Error('Veuillez saisir un numéro de téléphone valide.');
  }
  if (!payload.date || !payload.time) {
    throw new Error('Veuillez indiquer la date et l’heure souhaitées.');
  }

  const store = readDemoStore();
  const now = new Date().toISOString();
  const reservation: Reservation = {
    id: crypto.randomUUID(),
    reservationNumber: `RES-DEMO-${randomCode(4)}`,
    accessCode: randomCode(6),
    customerName: payload.customerName.trim(),
    customerPhone: payload.customerPhone.trim(),
    customerEmail: payload.customerEmail?.trim() || null,
    date: payload.date,
    time: payload.time,
    partySize: payload.partySize,
    notes: payload.notes?.trim() || null,
    status: 'pending',
    adminNote: null,
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  };
  store.reservations.unshift(reservation);
  writeDemoStore(store);
  return {
    reservation: toPublicReservation(reservation),
    accessCode: reservation.accessCode,
  };
}

export async function getReservation(
  reservationNumber: string,
  secret: string
): Promise<{ reservation: PublicReservationView }> {
  const cleanNum = reservationNumber.trim().toUpperCase();
  const cleanSecret = secret.trim();

  if (activeRuntimeMode === 'production') {
    const isLast4 = /^\d{4}$/.test(cleanSecret);
    const param = isLast4
      ? `phoneLast4=${encodeURIComponent(cleanSecret)}`
      : `code=${encodeURIComponent(cleanSecret)}`;
    return fetchJson(
      apiUrl(`/api/reservations/${encodeURIComponent(cleanNum)}?${param}`)
    );
  }

  const store = readDemoStore();
  const resItem = store.reservations.find((r) => r.reservationNumber === cleanNum);
  if (!resItem) throw new Error('Réservation introuvable dans la démo locale.');
  if (!checkDemoSecret(resItem.accessCode, resItem.customerPhone, cleanSecret)) {
    throw new Error('Code de suivi ou 4 derniers chiffres du téléphone incorrects.');
  }
  return { reservation: toPublicReservation(resItem) };
}

// --- Admin Methods ---
export async function getAdminAuthStatus(): Promise<{
  mode: 'env' | 'claimed' | 'unconfigured' | 'demo';
  needsSetup: boolean;
}> {
  if (activeRuntimeMode === 'demo') {
    return { mode: 'demo', needsSetup: false };
  }
  return fetchJson(apiUrl('/api/admin/auth/status'));
}

export async function setupAdminPassword(password: string): Promise<{ token: string }> {
  if (activeRuntimeMode === 'demo') {
    return { token: 'demo-session' };
  }
  return fetchJson(apiUrl('/api/admin/auth/setup'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
}

export async function loginAdmin(password: string): Promise<{ token: string }> {
  if (activeRuntimeMode === 'demo') {
    return { token: 'demo-session' };
  }
  return fetchJson(apiUrl('/api/admin/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
}

export async function getAdminDashboard(token: string): Promise<AdminDashboardData> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl('/api/admin/dashboard'), {
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  const store = readDemoStore();
  return {
    stats: {
      totalRealOrders: 0,
      confirmedRealOrders: 0,
      pendingRealOrders: 0,
      confirmedRealRevenueXaf: 0,
      simulationOrdersCount: store.orders.length + store.hotelBookings.length,
      availableDishesCount: store.dishes.filter((d) => d.available).length,
      pendingReservationsCount: store.reservations.filter((r) => r.status === 'pending').length,
      pendingHotelBookingsCount: store.hotelBookings.filter((b) => b.status === 'pending').length,
      confirmedHotelBookingsCount: store.hotelBookings.filter((b) => b.status === 'confirmed').length,
    },
    orders: store.orders,
    reservations: store.reservations,
    dishes: store.dishes,
    rooms: store.rooms,
    hotelBookings: store.hotelBookings,
    settings: store.settings,
  };
}

export async function assignTransactionPaymentLinkAdmin(
  token: string,
  kind: TransactionKind,
  ref: string,
  payload: {
    paymentLinkUrl: string;
    paymentLinkNote?: string;
    chosenMethodId?: string;
    externalTransactionRef?: string;
  }
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(
      apiUrl(`/api/admin/transactions/${kind}/${encodeURIComponent(ref)}/payment-link`),
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    return;
  }

  const cleanUrl = payload.paymentLinkUrl.trim();
  if (cleanUrl) {
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== 'https:') throw new Error('HTTPS requis');
    } catch {
      throw new Error('Le lien de paiement doit être une URL HTTPS valide.');
    }
  }

  const store = readDemoStore();
  const target =
    kind === 'order'
      ? store.orders.find((o) => o.orderNumber === ref)
      : store.hotelBookings.find((b) => b.bookingNumber === ref);
  if (!target) throw new Error('Dossier introuvable.');

  if (payload.chosenMethodId) {
    const m = store.settings.paymentMethods.find((pm) => pm.id === payload.chosenMethodId);
    if (m) {
      target.payment.chosenMethodId = m.id;
      target.payment.chosenMethodLabel = m.label;
    }
  }
  target.payment.paymentLinkUrl = cleanUrl || null;
  target.payment.paymentLinkNote = payload.paymentLinkNote?.trim() || null;
  target.payment.paymentLinkUpdatedAt = cleanUrl ? new Date().toISOString() : null;
  if (payload.externalTransactionRef?.trim()) {
    target.payment.externalTransactionRef = payload.externalTransactionRef.trim();
  }
  target.payment.lastStatusMessage = cleanUrl
    ? 'Lien de paiement associé (Démo locale).'
    : 'Lien retiré.';
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);
}

export async function verifyTransactionPaymentManualAdmin(
  token: string,
  kind: TransactionKind,
  ref: string,
  payload: {
    paymentStatus: PaymentStatus;
    verifierName: string;
    verifierNote?: string;
    externalTransactionRef?: string;
  }
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(
      apiUrl(`/api/admin/transactions/${kind}/${encodeURIComponent(ref)}/verify-payment`),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    return;
  }

  if (payload.paymentStatus !== 'awaiting_payment' && payload.verifierName.trim().length < 2) {
    throw new Error('Saisissez le nom ou rôle du vérificateur (traçabilité requise).');
  }

  const store = readDemoStore();
  const target =
    kind === 'order'
      ? store.orders.find((o) => o.orderNumber === ref)
      : store.hotelBookings.find((b) => b.bookingNumber === ref);
  if (!target) throw new Error('Dossier introuvable.');

  const now = new Date().toISOString();
  target.paymentStatus = payload.paymentStatus;
  if (payload.externalTransactionRef?.trim()) {
    target.payment.externalTransactionRef = payload.externalTransactionRef.trim();
  }
  if (payload.paymentStatus === 'awaiting_payment') {
    target.payment.verifiedBy = null;
    target.payment.verifiedAt = null;
    target.payment.verifierNote = payload.verifierNote?.trim() || null;
  } else {
    target.payment.verifiedBy = `${payload.verifierName.trim()} (Démo)`;
    target.payment.verifiedAt = now;
    target.payment.verifierNote = payload.verifierNote?.trim() || null;
  }
  target.payment.lastStatusMessage =
    payload.paymentStatus === 'payment_confirmed'
      ? `Vérification manuelle enregistrée (Démo) par ${payload.verifierName.trim()}.`
      : `Statut mis à jour : ${payload.paymentStatus}`;
  target.updatedAt = now;
  writeDemoStore(store);
}

export async function updateOrderFulfillment(
  token: string,
  orderNumber: string,
  fulfillmentStatus: FulfillmentStatus
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(
      apiUrl(`/api/admin/orders/${encodeURIComponent(orderNumber)}/fulfillment`),
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fulfillmentStatus }),
      }
    );
    return;
  }

  const store = readDemoStore();
  const target = store.orders.find((o) => o.orderNumber === orderNumber);
  if (!target) throw new Error('Commande introuvable.');
  target.fulfillmentStatus = fulfillmentStatus;
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);
}

export async function updateReservationStatus(
  token: string,
  reservationNumber: string,
  status: ReservationStatus,
  adminNote: string
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(
      apiUrl(`/api/admin/reservations/${encodeURIComponent(reservationNumber)}`),
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, adminNote }),
      }
    );
    return;
  }

  const store = readDemoStore();
  const target = store.reservations.find((r) => r.reservationNumber === reservationNumber);
  if (!target) throw new Error('Réservation introuvable.');
  target.status = status;
  target.adminNote = adminNote.trim() || null;
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);
}

export async function updateHotelBookingStatusAdmin(
  token: string,
  bookingNumber: string,
  status: HotelBookingStatus,
  adminNote: string
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(
      apiUrl(`/api/admin/hotel/bookings/${encodeURIComponent(bookingNumber)}`),
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, adminNote }),
      }
    );
    return;
  }

  const store = readDemoStore();
  const target = store.hotelBookings.find((b) => b.bookingNumber === bookingNumber);
  if (!target) throw new Error('Réservation hôtel introuvable.');
  const wasInactive = target.status === 'refused' || target.status === 'cancelled';
  const willBeActive = status === 'pending' || status === 'confirmed';
  if (wasInactive && willBeActive) {
    const room = store.rooms.find((r) => r.id === target.roomId);
    if (
      room &&
      getRoomAvailableUnits(
        room,
        store.hotelBookings,
        target.checkIn,
        target.checkOut,
        target.bookingNumber
      ) <= 0
    ) {
      throw new Error('Impossible de réactiver : plus de disponibilité sur ces dates.');
    }
  }
  target.status = status;
  target.adminNote = adminNote.trim() || null;
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);
}

export async function createRoomAdmin(
  token: string,
  payload: {
    name: string;
    description: string;
    pricePerNightXaf: number;
    maxGuests: number;
    totalUnits: number;
    amenities: string[];
  }
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(apiUrl('/api/admin/rooms'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    return;
  }

  const store = readDemoStore();
  store.rooms.push({
    id: `room-${randomCode(5).toLowerCase()}`,
    name: payload.name.trim(),
    description: payload.description.trim(),
    pricePerNightXaf: Math.round(payload.pricePerNightXaf),
    maxGuests: payload.maxGuests,
    totalUnits: payload.totalUnits,
    amenities: payload.amenities,
    imageUrl: null,
    available: true,
    updatedAt: new Date().toISOString(),
  });
  writeDemoStore(store);
}

export async function updateRoomAdmin(
  token: string,
  roomId: string,
  patch: Partial<HotelRoom>
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(apiUrl(`/api/admin/rooms/${encodeURIComponent(roomId)}`), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
    });
    return;
  }

  const store = readDemoStore();
  const room = store.rooms.find((r) => r.id === roomId);
  if (!room) throw new Error('Chambre introuvable.');
  Object.assign(room, patch, { updatedAt: new Date().toISOString() });
  writeDemoStore(store);
}

export async function deleteRoomAdmin(token: string, roomId: string): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(apiUrl(`/api/admin/rooms/${encodeURIComponent(roomId)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return;
  }

  const store = readDemoStore();
  store.rooms = store.rooms.filter((r) => r.id !== roomId);
  writeDemoStore(store);
}

export async function createDishAdmin(
  token: string,
  payload: {
    name: string;
    description: string;
    priceXaf: number;
    category: string;
    stockQuantity: number | null;
    prepMinutes: number;
  }
): Promise<{ dish: Dish }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl('/api/admin/dishes'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  }

  const store = readDemoStore();
  const dish: Dish = {
    id: `dish-${randomCode(6).toLowerCase()}`,
    name: payload.name.trim(),
    description: payload.description.trim(),
    priceXaf: Math.round(payload.priceXaf),
    category: payload.category,
    imageUrl: null,
    available: payload.stockQuantity === 0 ? false : true,
    stockQuantity: payload.stockQuantity,
    isPopular: false,
    prepMinutes: payload.prepMinutes || 15,
    updatedAt: new Date().toISOString(),
  };
  store.dishes.push(dish);
  writeDemoStore(store);
  return { dish };
}

export async function updateDishAdmin(
  token: string,
  dishId: string,
  patch: Partial<Dish>
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(apiUrl(`/api/admin/dishes/${encodeURIComponent(dishId)}`), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
    });
    return;
  }

  const store = readDemoStore();
  const dish = store.dishes.find((d) => d.id === dishId);
  if (!dish) throw new Error('Plat introuvable.');
  Object.assign(dish, patch, { updatedAt: new Date().toISOString() });
  writeDemoStore(store);
}

export async function deleteDishAdmin(token: string, dishId: string): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(apiUrl(`/api/admin/dishes/${encodeURIComponent(dishId)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return;
  }

  const store = readDemoStore();
  store.dishes = store.dishes.filter((d) => d.id !== dishId);
  if (store.settings.dishOfTheDayId === dishId) {
    store.settings.dishOfTheDayId = store.dishes[0]?.id || null;
  }
  writeDemoStore(store);
}

export async function updateSettingsAdmin(
  token: string,
  patch: Partial<RestaurantSettings> & { renameCategory?: { from: string; to: string } }
): Promise<void> {
  if (activeRuntimeMode === 'production') {
    await fetchJson(apiUrl('/api/admin/settings'), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
    });
    return;
  }

  const store = readDemoStore();
  if (patch.paymentMethods) {
    for (const m of patch.paymentMethods) {
      if (m.defaultPaymentLinkUrl) {
        try {
          const u = new URL(m.defaultPaymentLinkUrl);
          if (u.protocol !== 'https:') throw new Error('HTTPS requis');
        } catch {
          throw new Error(`Le lien par défaut pour « ${m.label} » doit être une URL HTTPS valide.`);
        }
      }
    }
  }
  if (patch.renameCategory) {
    const { from, to } = patch.renameCategory;
    store.settings.categories = store.settings.categories.map((c) => (c === from ? to : c));
    for (const d of store.dishes) {
      if (d.category === from) d.category = to;
    }
  }
  const { renameCategory: _omit, ...rest } = patch;
  Object.assign(store.settings, rest, { updatedAt: new Date().toISOString() });
  writeDemoStore(store);
}
