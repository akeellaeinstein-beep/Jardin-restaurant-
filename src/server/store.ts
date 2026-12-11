import fs from 'node:fs/promises';
import path from 'node:path';
import { createSeedDishes, createSeedSettings } from '../shared/seed.ts';
import {
  DEFAULT_DISH_CATEGORIES,
  type Dish,
  type Order,
  type Reservation,
  type RestaurantSettings,
} from '../shared/types.ts';

export interface StoreData {
  settings: RestaurantSettings;
  dishes: Dish[];
  orders: Order[];
  reservations: Reservation[];
  adminPasswordHash: string | null;
  processedWebhooks: string[];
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
    adminPasswordHash: null,
    processedWebhooks: [],
  };
}

function migrateExistingStoreNonDestructively(parsed: StoreData): StoreData {
  const now = new Date().toISOString();
  if (!Array.isArray(parsed.orders)) parsed.orders = [];
  if (!Array.isArray(parsed.reservations)) parsed.reservations = [];
  if (!Array.isArray(parsed.processedWebhooks)) parsed.processedWebhooks = [];
  if (typeof parsed.adminPasswordHash === 'undefined') parsed.adminPasswordHash = null;

  // Migrate categories if missing from older store.json
  if (!Array.isArray(parsed.settings.categories) || parsed.settings.categories.length === 0) {
    parsed.settings.categories = [...DEFAULT_DISH_CATEGORIES];
    for (const dish of parsed.dishes) {
      if (dish.category === 'Accompagnements') {
        dish.category = 'Riz et accompagnements';
      }
    }
  }

  // Ensure new seed dishes (e.g. Petit déjeuner, Glaces) exist if absent
  const existingIds = new Set(parsed.dishes.map((d) => d.id));
  for (const seedDish of createSeedDishes(now)) {
    if (!existingIds.has(seedDish.id)) {
      parsed.dishes.push(seedDish);
    }
  }

  // Ensure manual link fields exist on legacy orders
  for (const order of parsed.orders) {
    if (typeof order.payment.manualPaymentLinkUrl === 'undefined') {
      order.payment.manualPaymentLinkUrl = null;
    }
    if (typeof order.payment.manualLinkNote === 'undefined') {
      order.payment.manualLinkNote = null;
    }
    if (typeof order.payment.manualLinkUpdatedAt === 'undefined') {
      order.payment.manualLinkUpdatedAt = null;
    }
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
