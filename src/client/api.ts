import {
  createDemoSeedReservations,
  createSeedDishes,
  createSeedSettings,
} from '../shared/seed';
import type {
  Dish,
  FulfillmentStatus,
  FulfillmentType,
  OpenPayProvider,
  Order,
  OrderItemSnapshot,
  PaymentStatus,
  PublicOrderView,
  PublicReservationView,
  Reservation,
  ReservationStatus,
  RestaurantSettings,
} from '../shared/types';

export type AppRuntimeMode = 'production' | 'demo';

export interface AdminDashboardData {
  stats: {
    totalRealOrders: number;
    confirmedRealOrders: number;
    pendingRealOrders: number;
    confirmedRealRevenueXaf: number;
    simulationOrdersCount: number;
    availableDishesCount: number;
    pendingReservationsCount: number;
  };
  orders: Order[];
  reservations: Reservation[];
  dishes: Dish[];
  settings: RestaurantSettings;
  openpay: {
    configured: boolean;
    baseUrl: string;
    callbackSignatureConfigured: boolean;
  };
}

interface DemoLocalStore {
  settings: RestaurantSettings;
  dishes: Dish[];
  orders: Order[];
  reservations: Reservation[];
}

const DEMO_STORAGE_KEY = 'jdb_demo_store_v1';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const FORCED_DEMO = import.meta.env.VITE_APP_MODE === 'demo';

let activeRuntimeMode: AppRuntimeMode = FORCED_DEMO ? 'demo' : 'production';

export function getRuntimeMode(): AppRuntimeMode {
  return activeRuntimeMode;
}

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

function readDemoStore(): DemoLocalStore {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoLocalStore;
      if (parsed && parsed.settings && Array.isArray(parsed.dishes)) {
        if (!Array.isArray(parsed.orders)) parsed.orders = [];
        if (!Array.isArray(parsed.reservations)) parsed.reservations = [];
        return parsed;
      }
    }
  } catch {
    // Fallback to fresh seed
  }
  const now = new Date().toISOString();
  const initial: DemoLocalStore = {
    settings: createSeedSettings(now),
    dishes: createSeedDishes(now),
    orders: [],
    reservations: createDemoSeedReservations(now),
  };
  writeDemoStore(initial);
  return initial;
}

function writeDemoStore(store: DemoLocalStore): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, 3)} •••• ${digits.slice(-4)}`;
}

function toPublicOrder(order: Order): PublicOrderView {
  const { idempotencyKey: _omit, ...paymentPublic } = order.payment;
  return {
    orderNumber: order.orderNumber,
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
    payment: paymentPublic,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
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

function randomCode(len = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erreur HTTP ${res.status}`);
  }
  return data as T;
}

export async function loadRestaurant(): Promise<{
  mode: AppRuntimeMode;
  settings: RestaurantSettings;
  dishes: Dish[];
  openpayConfigured: boolean;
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
          openpayConfigured: boolean;
        };
        activeRuntimeMode = 'production';
        return {
          mode: 'production',
          settings: data.settings,
          dishes: data.dishes,
          openpayConfigured: Boolean(data.openpayConfigured),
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
    openpayConfigured: false,
  };
}

export async function createOrder(payload: {
  customerName: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress: string | null;
  notes: string | null;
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

  const snapshots: OrderItemSnapshot[] = [];
  let subtotalXaf = 0;

  for (const item of payload.items) {
    const dish = store.dishes.find((d) => d.id === item.dishId);
    if (!dish) throw new Error('Plat introuvable dans la carte de démonstration.');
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
  const order: Order = {
    id: crypto.randomUUID(),
    orderNumber: `DEMO-${randomCode(6)}`,
    accessCode: randomCode(6),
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
    payment: {
      mode: 'simulation',
      provider: null,
      paymentPhoneNumber: null,
      openpayReference: null,
      paymentLinkToken: null,
      paymentLinkUrl: null,
      manualPaymentLinkUrl: null,
      manualLinkNote: null,
      manualLinkUpdatedAt: null,
      idempotencyKey: null,
      lastGatewayMessage:
        'MODE DÉMO — Commande de test locale. Aucun argent transféré.',
      lastCheckedAt: now,
      verifiedByOpenPay: false,
      isSimulation: true,
    },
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

  const phoneDigits = order.customerPhone.replace(/\D/g, '');
  const authorized =
    cleanSecret.toUpperCase() === order.accessCode.toUpperCase() ||
    (/^\d{4}$/.test(cleanSecret) && phoneDigits.endsWith(cleanSecret));

  if (!authorized) {
    throw new Error('Code de suivi ou 4 derniers chiffres du téléphone incorrects.');
  }

  return { order: toPublicOrder(order) };
}

export async function payOrder(
  orderNumber: string,
  payload: {
    accessCode?: string;
    phoneLast4?: string;
    mode: 'openpay_push' | 'openpay_link' | 'simulation';
    provider?: OpenPayProvider;
    paymentPhoneNumber?: string;
    simulationOutcome?: PaymentStatus;
  }
): Promise<{ order: PublicOrderView }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl(`/api/orders/${encodeURIComponent(orderNumber)}/pay`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  if (payload.mode !== 'simulation') {
    throw new Error(
      'Mode DEMO actif : aucun appel réel OpenPay n’est possible sans backend Node.js sécurisé. Utilisez la simulation ci-dessous.'
    );
  }

  const store = readDemoStore();
  const order = store.orders.find((o) => o.orderNumber === orderNumber.toUpperCase());
  if (!order) throw new Error('Commande introuvable.');

  const outcome = payload.simulationOutcome || 'awaiting_payment';
  order.paymentStatus = outcome;
  order.payment.mode = 'simulation';
  order.payment.provider = payload.provider || 'MTN';
  order.payment.openpayReference = `SIM-${order.orderNumber}`;
  order.payment.lastGatewayMessage =
    'SIMULATION — AUCUN ARGENT TRANSFÉRÉ (mode démo sans backend).';
  order.payment.lastCheckedAt = new Date().toISOString();
  order.payment.verifiedByOpenPay = false;
  order.payment.isSimulation = true;
  order.updatedAt = new Date().toISOString();
  writeDemoStore(store);
  return { order: toPublicOrder(order) };
}

export async function verifyOrderPayment(
  orderNumber: string,
  secret: string
): Promise<{ order: PublicOrderView }> {
  const cleanSecret = secret.trim();
  if (activeRuntimeMode === 'production') {
    const isLast4 = /^\d{4}$/.test(cleanSecret);
    return fetchJson(apiUrl(`/api/orders/${encodeURIComponent(orderNumber)}/verify-payment`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        isLast4 ? { phoneLast4: cleanSecret } : { accessCode: cleanSecret }
      ),
    });
  }

  return getOrder(orderNumber, secret);
}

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

  const phoneDigits = resItem.customerPhone.replace(/\D/g, '');
  const authorized =
    cleanSecret.toUpperCase() === resItem.accessCode.toUpperCase() ||
    (/^\d{4}$/.test(cleanSecret) && phoneDigits.endsWith(cleanSecret));

  if (!authorized) {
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
      simulationOrdersCount: store.orders.length,
      availableDishesCount: store.dishes.filter((d) => d.available).length,
      pendingReservationsCount: store.reservations.filter((r) => r.status === 'pending').length,
    },
    orders: store.orders,
    reservations: store.reservations,
    dishes: store.dishes,
    settings: store.settings,
    openpay: {
      configured: false,
      baseUrl: 'https://api.openpay-cg.com/v1 (désactivé en mode DEMO)',
      callbackSignatureConfigured: false,
    },
  };
}

export async function assignOrderPaymentLink(
  token: string,
  orderNumber: string,
  payload: {
    manualPaymentLinkUrl: string;
    manualLinkNote?: string;
    openpayReference?: string;
  }
): Promise<{ order: Order }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(
      apiUrl(`/api/admin/orders/${encodeURIComponent(orderNumber)}/payment-link`),
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
  }

  const cleanUrl = payload.manualPaymentLinkUrl.trim();
  if (cleanUrl) {
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== 'https:') throw new Error('HTTPS requis');
    } catch {
      throw new Error('Veuillez saisir une URL HTTPS valide (ex: https://openpay.cg/pay/...).');
    }
  }

  const store = readDemoStore();
  const target = store.orders.find((o) => o.orderNumber === orderNumber);
  if (!target) throw new Error('Commande introuvable.');

  target.payment.manualPaymentLinkUrl = cleanUrl || null;
  target.payment.manualLinkNote = payload.manualLinkNote?.trim() || null;
  target.payment.manualLinkUpdatedAt = cleanUrl ? new Date().toISOString() : null;
  if (payload.openpayReference?.trim()) {
    target.payment.openpayReference = payload.openpayReference.trim();
  }
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);
  return { order: target };
}

export async function verifyOrderWithOpenPayAdmin(
  token: string,
  orderNumber: string,
  openpayReference?: string
): Promise<{ order: Order }> {
  if (activeRuntimeMode === 'demo') {
    throw new Error(
      'Vérification OpenPay indisponible en mode DEMO statique (aucun backend ni clé serveur).'
    );
  }
  return fetchJson(
    apiUrl(`/api/admin/orders/${encodeURIComponent(orderNumber)}/verify-payment`),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ openpayReference }),
    }
  );
}

export async function updateOrderFulfillment(
  token: string,
  orderNumber: string,
  fulfillmentStatus: FulfillmentStatus
): Promise<{ order: Order }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(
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
  }

  const store = readDemoStore();
  const target = store.orders.find((o) => o.orderNumber === orderNumber);
  if (!target) throw new Error('Commande introuvable.');
  target.fulfillmentStatus = fulfillmentStatus;
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);
  return { order: target };
}

export async function updateReservationStatus(
  token: string,
  reservationNumber: string,
  status: ReservationStatus,
  adminNote: string
): Promise<{ reservation: Reservation }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(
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
  }

  const store = readDemoStore();
  const target = store.reservations.find((r) => r.reservationNumber === reservationNumber);
  if (!target) throw new Error('Réservation introuvable.');
  target.status = status;
  target.adminNote = adminNote.trim() || null;
  target.updatedAt = new Date().toISOString();
  writeDemoStore(store);
  return { reservation: target };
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
): Promise<{ dish: Dish }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl(`/api/admin/dishes/${encodeURIComponent(dishId)}`), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
    });
  }

  const store = readDemoStore();
  const dish = store.dishes.find((d) => d.id === dishId);
  if (!dish) throw new Error('Plat introuvable.');
  Object.assign(dish, patch, { updatedAt: new Date().toISOString() });
  writeDemoStore(store);
  return { dish };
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
): Promise<{ settings: RestaurantSettings }> {
  if (activeRuntimeMode === 'production') {
    return fetchJson(apiUrl('/api/admin/settings'), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
    });
  }

  const store = readDemoStore();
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
  return { settings: store.settings };
}
