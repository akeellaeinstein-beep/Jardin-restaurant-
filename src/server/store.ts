import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  createSeedDishes,
  createSeedPaymentMethods,
  createSeedRooms,
  createSeedSettings,
} from '../shared/seed.ts';
import {
  DEFAULT_DISH_CATEGORIES,
  type Dish,
  type HotelBooking,
  type HotelRoom,
  type Order,
  type PaymentStatus,
  type Reservation,
  type RestaurantSettings,
  type TransactionPaymentDetails,
} from '../shared/types.ts';

export interface StoreData {
  settings: RestaurantSettings;
  dishes: Dish[];
  orders: Order[];
  reservations: Reservation[];
  rooms: HotelRoom[];
  hotelBookings: HotelBooking[];
  adminPasswordHash: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function createInitialStore(): StoreData {
  const now = new Date().toISOString();
  return {
    settings: createSeedSettings(now),
    dishes: createSeedDishes(now),
    orders: [],
    reservations: [],
    rooms: createSeedRooms(now),
    hotelBookings: [],
    adminPasswordHash: null,
  };
}

function normalizeLegacyPaymentStatus(raw: string | undefined): PaymentStatus {
  switch (raw) {
    case 'payment_confirmed':
      return 'payment_confirmed';
    case 'payment_failed':
      return 'payment_failed';
    case 'payment_cancelled':
      return 'payment_cancelled';
    case 'refunded':
    case 'refund_pending':
      return 'refunded';
    case 'awaiting_payment':
    case 'pending_verification':
    default:
      return 'awaiting_payment';
  }
}

function migrateExistingStoreNonDestructively(parsed: StoreData): StoreData {
  const now = new Date().toISOString();
  if (!Array.isArray(parsed.orders)) parsed.orders = [];
  if (!Array.isArray(parsed.reservations)) parsed.reservations = [];
  if (!Array.isArray(parsed.rooms)) parsed.rooms = createSeedRooms(now);
  if (!Array.isArray(parsed.hotelBookings)) parsed.hotelBookings = [];
  if (typeof parsed.adminPasswordHash === 'undefined') parsed.adminPasswordHash = null;

  if (!Array.isArray(parsed.settings.categories) || parsed.settings.categories.length === 0) {
    parsed.settings.categories = [...DEFAULT_DISH_CATEGORIES];
    for (const dish of parsed.dishes) {
      if (dish.category === 'Accompagnements') {
        dish.category = 'Riz et accompagnements';
      }
    }
  }

  if (typeof parsed.settings.hotelEnabled !== 'boolean') {
    parsed.settings.hotelEnabled = true;
  }
  if (!parsed.settings.hotelCheckInTime) {
    parsed.settings.hotelCheckInTime = '14h00';
  }
  if (!parsed.settings.hotelCheckOutTime) {
    parsed.settings.hotelCheckOutTime = '12h00';
  }
  if (!Array.isArray(parsed.settings.paymentMethods) || parsed.settings.paymentMethods.length === 0) {
    parsed.settings.paymentMethods = createSeedPaymentMethods();
  }

  // Ensure seed dishes exist
  const existingDishIds = new Set(parsed.dishes.map((d) => d.id));
  for (const seedDish of createSeedDishes(now)) {
    if (!existingDishIds.has(seedDish.id)) {
      parsed.dishes.push(seedDish);
    }
  }

  // Migrate legacy orders cleanly
  for (const order of parsed.orders) {
    const legacyAny = order as unknown as Record<string, unknown>;
    const legacyPay = (legacyAny.payment || {}) as Record<string, unknown>;

    order.paymentStatus = normalizeLegacyPaymentStatus(
      typeof legacyAny.paymentStatus === 'string' ? legacyAny.paymentStatus : undefined
    );

    if (typeof order.receiptNumber !== 'string' || !order.receiptNumber) {
      order.receiptNumber = `REC-${order.orderNumber}`;
    }
    if (typeof order.verificationToken !== 'string' || !order.verificationToken) {
      order.verificationToken = crypto.randomBytes(16).toString('hex');
    }

    const migratedPayment: TransactionPaymentDetails = {
      chosenMethodId:
        typeof legacyPay.chosenMethodId === 'string' ? legacyPay.chosenMethodId : null,
      chosenMethodLabel:
        typeof legacyPay.chosenMethodLabel === 'string' ? legacyPay.chosenMethodLabel : null,
      paymentLinkUrl:
        typeof legacyPay.paymentLinkUrl === 'string'
          ? legacyPay.paymentLinkUrl
          : typeof legacyPay.manualPaymentLinkUrl === 'string'
            ? legacyPay.manualPaymentLinkUrl
            : null,
      paymentLinkNote:
        typeof legacyPay.paymentLinkNote === 'string'
          ? legacyPay.paymentLinkNote
          : typeof legacyPay.manualLinkNote === 'string'
            ? legacyPay.manualLinkNote
            : null,
      paymentLinkUpdatedAt:
        typeof legacyPay.paymentLinkUpdatedAt === 'string'
          ? legacyPay.paymentLinkUpdatedAt
          : typeof legacyPay.manualLinkUpdatedAt === 'string'
            ? legacyPay.manualLinkUpdatedAt
            : null,
      externalTransactionRef:
        typeof legacyPay.externalTransactionRef === 'string'
          ? legacyPay.externalTransactionRef
          : typeof legacyPay.openpayReference === 'string'
            ? legacyPay.openpayReference
            : null,
      verifiedBy: typeof legacyPay.verifiedBy === 'string' ? legacyPay.verifiedBy : null,
      verifiedAt: typeof legacyPay.verifiedAt === 'string' ? legacyPay.verifiedAt : null,
      verifierNote: typeof legacyPay.verifierNote === 'string' ? legacyPay.verifierNote : null,
      isSimulation: Boolean(legacyPay.isSimulation),
      lastStatusMessage:
        typeof legacyPay.lastStatusMessage === 'string'
          ? legacyPay.lastStatusMessage
          : typeof legacyPay.lastGatewayMessage === 'string'
            ? legacyPay.lastGatewayMessage
            : null,
    };
    order.payment = migratedPayment;
  }

  return parsed;
}

let writeQueue: Promise<unknown> = Promise.resolve();

async function ensureStoreFile(): Promise<StoreData> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoreData;
    if (!parsed || !parsed.settings || !Array.isArray(parsed.dishes)) {
      throw new Error('Invalid store structure');
    }
    return migrateExistingStoreNonDestructively(parsed);
  } catch {
    const initial = createInitialStore();
    const tmpPath = `${STORE_PATH}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(initial, null, 2), 'utf8');
    await fs.rename(tmpPath, STORE_PATH);
    return initial;
  }
}

export async function readStore(): Promise<StoreData> {
  return ensureStoreFile();
}

export function mutateStore<T>(mutator: (draft: StoreData) => T | Promise<T>): Promise<T> {
  const nextOperation = writeQueue.then(async () => {
    const data = await ensureStoreFile();
    const result = await mutator(data);
    const tmpPath = `${STORE_PATH}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmpPath, STORE_PATH);
    return result;
  });

  writeQueue = nextOperation.catch(() => undefined);
  return nextOperation;
}
