import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  getAdminAuthStatus,
  issueAdminToken,
  requireAdmin,
  setupInitialAdminPassword,
  verifyAdminCredentials,
} from './src/server/auth.ts';
import { mutateStore, readStore } from './src/server/store.ts';
import {
  computeStayNights,
  getRoomAvailableUnits,
  getTodayBrazzavilleIso,
} from './src/shared/hotelUtils.ts';
import type {
  Dish,
  FulfillmentStatus,
  FulfillmentType,
  HotelBooking,
  HotelBookingStatus,
  HotelRoom,
  Order,
  OrderItemSnapshot,
  PaymentMethodConfig,
  PaymentStatus,
  PublicHotelBookingView,
  PublicOrderView,
  PublicReservationView,
  ReceiptVerificationView,
  Reservation,
  ReservationStatus,
  TransactionKind,
  TransactionPaymentDetails,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, 3)} •••• ${digits.slice(-4)}`;
}

function toPublicOrderView(order: Order): PublicOrderView {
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

function toPublicHotelBookingView(booking: HotelBooking): PublicHotelBookingView {
  return {
    bookingNumber: booking.bookingNumber,
    receiptNumber: booking.receiptNumber,
    verificationToken: booking.verificationToken,
    roomId: booking.roomId,
    roomName: booking.roomName,
    pricePerNightXaf: booking.pricePerNightXaf,
    checkIn: booking.checkIn,
    checkOut: booking.checkOut,
    nights: booking.nights,
    guests: booking.guests,
    customerName: booking.customerName,
    customerPhoneMasked: maskPhone(booking.customerPhone),
    notes: booking.notes,
    totalXaf: booking.totalXaf,
    currency: booking.currency,
    status: booking.status,
    adminNote: booking.adminNote,
    paymentStatus: booking.paymentStatus,
    payment: booking.payment,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

function toPublicReservationView(resItem: Reservation): PublicReservationView {
  return {
    reservationNumber: resItem.reservationNumber,
    customerName: resItem.customerName,
    customerPhoneMasked: maskPhone(resItem.customerPhone),
    date: resItem.date,
    time: resItem.time,
    partySize: resItem.partySize,
    notes: resItem.notes,
    status: resItem.status,
    adminNote: resItem.adminNote,
    isDemo: resItem.isDemo,
    createdAt: resItem.createdAt,
    updatedAt: resItem.updatedAt,
  };
}

function verifySecretAccess(
  accessCode: string,
  phone: string,
  providedCode?: string,
  providedLast4?: string
): boolean {
  if (providedCode && providedCode.trim().toUpperCase() === accessCode.toUpperCase()) {
    return true;
  }
  const phoneDigits = phone.replace(/\D/g, '');
  const cleanLast4 = (providedLast4 || '').replace(/\D/g, '');
  if (cleanLast4.length === 4 && phoneDigits.endsWith(cleanLast4)) {
    return true;
  }
  return false;
}

function generateReference(prefix: 'JDB' | 'RES' | 'HTL'): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${y}${m}${d}-${suffix}`;
}

function generateVerificationToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

function sanitizeHttpsUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function createInitialPaymentFromMethod(
  method: PaymentMethodConfig | undefined,
  defaultMessage: string
): TransactionPaymentDetails {
  const linkUrl = method?.defaultPaymentLinkUrl || null;
  return {
    chosenMethodId: method?.id || null,
    chosenMethodLabel: method?.label || null,
    paymentLinkUrl: linkUrl,
    paymentLinkNote: linkUrl ? method?.instructions || null : null,
    paymentLinkUpdatedAt: linkUrl ? new Date().toISOString() : null,
    externalTransactionRef: null,
    verifiedBy: null,
    verifiedAt: null,
    verifierNote: null,
    isSimulation: false,
    lastStatusMessage: defaultMessage,
  };
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const allowedOrigin = process.env.CORS_ALLOWED_ORIGIN?.trim();
    const requestOrigin = req.get('Origin');
    if (allowedOrigin && requestOrigin === allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.use(express.json({ limit: '512kb' }));

  // 1. Health & Public Establishment Data
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mode: 'production',
      paymentIntegration: 'link_manual_verification',
      timezone: 'Africa/Brazzaville',
      currency: 'XAF',
    });
  });

  app.get('/api/restaurant', async (_req: Request, res: Response) => {
    try {
      const store = await readStore();
      res.json({
        settings: store.settings,
        dishes: store.dishes,
        rooms: store.rooms,
      });
    } catch {
      res.status(500).json({ error: 'Impossible de charger les données de l’établissement.' });
    }
  });

  // 2. Public QR Receipt Verification Endpoint (STRICTLY NO SENSITIVE PII)
  app.get('/api/verify/:token', async (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim().toLowerCase();
    if (!/^[a-f0-9]{16,64}$/.test(token)) {
      res.status(404).json({ error: 'Jeton de vérification invalide ou introuvable.' });
      return;
    }

    const store = await readStore();
    const order = store.orders.find((o) => o.verificationToken.toLowerCase() === token);
    if (order) {
      const payload: ReceiptVerificationView = {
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
        extraFeeLabel: order.fulfillmentType === 'delivery' ? 'Frais de livraison' : 'Retrait sur place',
        fulfillmentStatus: order.fulfillmentStatus,
      };
      res.json({ verification: payload });
      return;
    }

    const booking = store.hotelBookings.find((b) => b.verificationToken.toLowerCase() === token);
    if (booking) {
      const payload: ReceiptVerificationView = {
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
      };
      res.json({ verification: payload });
      return;
    }

    res.status(404).json({ error: 'Aucun reçu correspondant à ce QR code.' });
  });

  // 3. Independent Table Reservations (Restaurant)
  app.post('/api/reservations', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
      const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
      const customerEmail =
        typeof body.customerEmail === 'string' && body.customerEmail.trim()
          ? body.customerEmail.trim()
          : null;
      const date = typeof body.date === 'string' ? body.date.trim() : '';
      const time = typeof body.time === 'string' ? body.time.trim() : '';
      const partySize = Number(body.partySize);
      const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : null;

      if (customerName.length < 2 || customerName.length > 80) {
        res.status(400).json({ error: 'Veuillez saisir un nom complet valide.' });
        return;
      }

      const phoneDigits = customerPhone.replace(/\D/g, '');
      if (phoneDigits.length < 9 || phoneDigits.length > 15) {
        res.status(400).json({ error: 'Veuillez saisir un numéro de téléphone congolais valide.' });
        return;
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        res.status(400).json({ error: 'Veuillez sélectionner une date de réservation valide.' });
        return;
      }

      if (!/^\d{2}:\d{2}$/.test(time)) {
        res.status(400).json({ error: 'Veuillez sélectionner une heure d’arrivée valide.' });
        return;
      }

      if (!Number.isInteger(partySize) || partySize < 1 || partySize > 20) {
        res.status(400).json({ error: 'Le nombre de personnes doit être compris entre 1 et 20.' });
        return;
      }

      const now = new Date().toISOString();
      const created = await mutateStore((draft) => {
        let reservationNumber = generateReference('RES');
        while (draft.reservations.some((r) => r.reservationNumber === reservationNumber)) {
          reservationNumber = generateReference('RES');
        }
        const reservation: Reservation = {
          id: crypto.randomUUID(),
          reservationNumber,
          accessCode: crypto.randomBytes(3).toString('hex').toUpperCase(),
          customerName,
          customerPhone,
          customerEmail,
          date,
          time,
          partySize,
          notes,
          status: 'pending',
          adminNote: null,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        };
        draft.reservations.unshift(reservation);
        return reservation;
      });

      res.status(201).json({
        reservation: toPublicReservationView(created),
        accessCode: created.accessCode,
      });
    } catch {
      res.status(500).json({ error: 'Impossible d’enregistrer la demande de réservation.' });
    }
  });

  app.get('/api/reservations/:reservationNumber', async (req: Request, res: Response) => {
    const reservationNumber = String(req.params.reservationNumber || '').trim().toUpperCase();
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const phoneLast4 = typeof req.query.phoneLast4 === 'string' ? req.query.phoneLast4 : undefined;

    const store = await readStore();
    const reservation = store.reservations.find((r) => r.reservationNumber === reservationNumber);
    if (!reservation) {
      res.status(404).json({ error: 'Réservation introuvable.' });
      return;
    }

    if (!verifySecretAccess(reservation.accessCode, reservation.customerPhone, code, phoneLast4)) {
      res.status(403).json({
        error: 'Code de suivi ou 4 derniers chiffres du téléphone requis pour consulter cette réservation.',
      });
      return;
    }

    res.json({ reservation: toPublicReservationView(reservation) });
  });

  // 4. Restaurant Order Creation (Server-authoritative pricing, stock, idempotency, link-ready)
  app.post('/api/orders', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
      const customerPhoneRaw =
        typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
      const fulfillmentType = body.fulfillmentType as FulfillmentType;
      const deliveryAddress =
        typeof body.deliveryAddress === 'string' ? body.deliveryAddress.trim() : '';
      const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '';
      const clientSubmissionToken =
        typeof body.clientSubmissionToken === 'string' ? body.clientSubmissionToken.trim() : '';
      const paymentMethodId =
        typeof body.paymentMethodId === 'string' ? body.paymentMethodId.trim() : '';
      const rawItems = Array.isArray(body.items) ? body.items : [];

      if (customerName.length < 2 || customerName.length > 80) {
        res.status(400).json({ error: 'Veuillez saisir un nom complet valide (2 à 80 caractères).' });
        return;
      }

      const phoneDigits = customerPhoneRaw.replace(/\D/g, '');
      if (phoneDigits.length < 9 || phoneDigits.length > 15) {
        res.status(400).json({
          error: 'Veuillez saisir un numéro de téléphone congolais valide (ex: 06 123 45 67 ou 242061234567).',
        });
        return;
      }

      if (fulfillmentType !== 'pickup' && fulfillmentType !== 'delivery') {
        res.status(400).json({ error: 'Mode de retrait ou de livraison invalide.' });
        return;
      }

      if (fulfillmentType === 'delivery' && deliveryAddress.length < 5) {
        res.status(400).json({
          error: 'Veuillez préciser votre adresse de livraison à Brazzaville (quartier, rue, repère).',
        });
        return;
      }

      if (rawItems.length === 0 || rawItems.length > 30) {
        res.status(400).json({ error: 'Votre panier est vide ou contient trop de lignes.' });
        return;
      }

      const requestedQuantities = new Map<string, number>();
      for (const item of rawItems) {
        if (!item || typeof item !== 'object') {
          res.status(400).json({ error: 'Article de panier invalide.' });
          return;
        }
        const dishId = String((item as Record<string, unknown>).dishId || '');
        const qty = Number((item as Record<string, unknown>).quantity);
        if (!dishId || !Number.isInteger(qty) || qty < 1 || qty > 20) {
          res.status(400).json({
            error: 'La quantité de chaque plat doit être un entier compris entre 1 et 20.',
          });
          return;
        }
        requestedQuantities.set(dishId, (requestedQuantities.get(dishId) || 0) + qty);
      }

      const result = await mutateStore((draft) => {
        if (clientSubmissionToken) {
          const existing = draft.orders.find(
            (o) => o.clientSubmissionToken === clientSubmissionToken
          );
          if (existing) {
            return { ok: true as const, order: existing, deduplicated: true };
          }
        }

        const chosenMethod = paymentMethodId
          ? draft.settings.paymentMethods.find((m) => m.id === paymentMethodId && m.enabled)
          : draft.settings.paymentMethods.find((m) => m.enabled);

        if (paymentMethodId && !chosenMethod) {
          return {
            ok: false as const,
            status: 400,
            error: 'Le moyen de paiement choisi n’est pas activé ou disponible.',
          };
        }

        const snapshots: OrderItemSnapshot[] = [];
        let subtotalXaf = 0;

        for (const [dishId, qty] of requestedQuantities.entries()) {
          const dish = draft.dishes.find((d) => d.id === dishId);
          if (!dish) {
            return {
              ok: false as const,
              status: 400,
              error: 'Un des plats sélectionnés n’existe plus au menu.',
            };
          }
          if (!dish.available) {
            return {
              ok: false as const,
              status: 409,
              error: `Le plat « ${dish.name} » est actuellement indisponible.`,
            };
          }
          if (dish.stockQuantity !== null && qty > dish.stockQuantity) {
            return {
              ok: false as const,
              status: 409,
              error: `Stock insuffisant pour « ${dish.name} » (${dish.stockQuantity} disponible(s)).`,
            };
          }

          const lineTotal = dish.priceXaf * qty;
          subtotalXaf += lineTotal;
          snapshots.push({
            dishId: dish.id,
            name: dish.name,
            unitPriceXaf: dish.priceXaf,
            quantity: qty,
            lineTotalXaf: lineTotal,
          });
        }

        for (const snap of snapshots) {
          const dish = draft.dishes.find((d) => d.id === snap.dishId);
          if (dish && dish.stockQuantity !== null) {
            dish.stockQuantity = Math.max(0, dish.stockQuantity - snap.quantity);
            if (dish.stockQuantity === 0) {
              dish.available = false;
            }
            dish.updatedAt = new Date().toISOString();
          }
        }

        const deliveryFeeXaf =
          fulfillmentType === 'delivery' ? draft.settings.deliveryFeeXaf : 0;
        const totalXaf = subtotalXaf + deliveryFeeXaf;
        const now = new Date().toISOString();

        let orderNumber = generateReference('JDB');
        while (draft.orders.some((o) => o.orderNumber === orderNumber)) {
          orderNumber = generateReference('JDB');
        }

        const newOrder: Order = {
          id: crypto.randomUUID(),
          orderNumber,
          accessCode: crypto.randomBytes(3).toString('hex').toUpperCase(),
          receiptNumber: `REC-${orderNumber}`,
          verificationToken: generateVerificationToken(),
          clientSubmissionToken: clientSubmissionToken || crypto.randomUUID(),
          customerName,
          customerPhone: customerPhoneRaw,
          fulfillmentType,
          deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress : null,
          notes: notes || null,
          items: snapshots,
          subtotalXaf,
          deliveryFeeXaf,
          totalXaf,
          currency: 'XAF',
          paymentStatus: 'awaiting_payment',
          fulfillmentStatus: 'received',
          payment: createInitialPaymentFromMethod(
            chosenMethod,
            chosenMethod?.defaultPaymentLinkUrl
              ? 'Lien de paiement associé. Après règlement, une vérification manuelle confirmera le statut.'
              : 'Commande enregistrée. En attente du lien de paiement ou de vérification par l’établissement.'
          ),
          createdAt: now,
          updatedAt: now,
        };

        draft.orders.unshift(newOrder);
        return { ok: true as const, order: newOrder, deduplicated: false };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(result.deduplicated ? 200 : 201).json({
        order: toPublicOrderView(result.order),
        accessCode: result.order.accessCode,
      });
    } catch {
      res.status(500).json({ error: 'Erreur lors de la création de la commande.' });
    }
  });

  app.get('/api/orders/:orderNumber', async (req: Request, res: Response) => {
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const phoneLast4 = typeof req.query.phoneLast4 === 'string' ? req.query.phoneLast4 : undefined;

    const store = await readStore();
    const order = store.orders.find((o) => o.orderNumber === orderNumber);
    if (!order) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }

    if (!verifySecretAccess(order.accessCode, order.customerPhone, code, phoneLast4)) {
      res.status(403).json({
        error: 'Code de suivi ou 4 derniers chiffres du téléphone requis pour consulter cette commande.',
      });
      return;
    }

    res.json({ order: toPublicOrderView(order) });
  });

  // 5. Hotel Module Public Routes (Availability & Anti-Double-Booking)
  app.get('/api/hotel/availability', async (req: Request, res: Response) => {
    const store = await readStore();
    if (!store.settings.hotelEnabled) {
      res.status(404).json({ error: 'Le module hôtel est actuellement désactivé.' });
      return;
    }

    const checkIn = typeof req.query.checkIn === 'string' ? req.query.checkIn.trim() : '';
    const checkOut = typeof req.query.checkOut === 'string' ? req.query.checkOut.trim() : '';
    const guests = Number(req.query.guests || 1);

    const nights = computeStayNights(checkIn, checkOut);
    if (nights === null) {
      res.status(400).json({
        error: 'Dates d’arrivée et de départ invalides (minimum 1 nuit, maximum 60 nuits).',
      });
      return;
    }

    const today = getTodayBrazzavilleIso();
    if (checkIn < today) {
      res.status(400).json({
        error: `La date d’arrivée ne peut pas être antérieure à aujourd’hui (${today}).`,
      });
      return;
    }

    const roomsWithAvailability = store.rooms.map((room) => {
      const availableUnits = getRoomAvailableUnits(room, store.hotelBookings, checkIn, checkOut);
      const fitsGuests = Number.isInteger(guests) && guests >= 1 && guests <= room.maxGuests;
      return {
        room,
        nights,
        totalXaf: room.pricePerNightXaf * nights,
        availableUnits,
        bookable: availableUnits > 0 && fitsGuests,
        fitsGuests,
      };
    });

    res.json({
      checkIn,
      checkOut,
      nights,
      guests: Number.isInteger(guests) ? guests : 1,
      availability: roomsWithAvailability,
    });
  });

  app.post('/api/hotel/bookings', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
      const checkIn = typeof body.checkIn === 'string' ? body.checkIn.trim() : '';
      const checkOut = typeof body.checkOut === 'string' ? body.checkOut.trim() : '';
      const guests = Number(body.guests);
      const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
      const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
      const customerEmail =
        typeof body.customerEmail === 'string' && body.customerEmail.trim()
          ? body.customerEmail.trim()
          : null;
      const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : null;
      const paymentMethodId =
        typeof body.paymentMethodId === 'string' ? body.paymentMethodId.trim() : '';
      const clientSubmissionToken =
        typeof body.clientSubmissionToken === 'string' ? body.clientSubmissionToken.trim() : '';

      if (!roomId) {
        res.status(400).json({ error: 'Veuillez sélectionner une chambre.' });
        return;
      }

      const nights = computeStayNights(checkIn, checkOut);
      if (nights === null) {
        res.status(400).json({
          error: 'Dates d’arrivée et de départ invalides (la date de départ doit suivre l’arrivée).',
        });
        return;
      }

      const today = getTodayBrazzavilleIso();
      if (checkIn < today) {
        res.status(400).json({
          error: `La date d’arrivée ne peut pas être antérieure à aujourd’hui (${today}).`,
        });
        return;
      }

      if (!Number.isInteger(guests) || guests < 1 || guests > 10) {
        res.status(400).json({ error: 'Nombre de voyageurs invalide.' });
        return;
      }

      if (customerName.length < 2 || customerName.length > 80) {
        res.status(400).json({ error: 'Veuillez saisir votre nom complet.' });
        return;
      }

      const phoneDigits = customerPhone.replace(/\D/g, '');
      if (phoneDigits.length < 9 || phoneDigits.length > 15) {
        res.status(400).json({ error: 'Veuillez saisir un numéro de téléphone congolais valide.' });
        return;
      }

      const result = await mutateStore((draft) => {
        if (!draft.settings.hotelEnabled) {
          return {
            ok: false as const,
            status: 404,
            error: 'Les réservations d’hôtel sont actuellement désactivées.',
          };
        }

        if (clientSubmissionToken) {
          const existing = draft.hotelBookings.find(
            (b) => b.clientSubmissionToken === clientSubmissionToken
          );
          if (existing) {
            return { ok: true as const, booking: existing, deduplicated: true };
          }
        }

        const room = draft.rooms.find((r) => r.id === roomId);
        if (!room) {
          return { ok: false as const, status: 404, error: 'Chambre introuvable.' };
        }
        if (!room.available) {
          return {
            ok: false as const,
            status: 409,
            error: `La chambre « ${room.name} » est actuellement fermée à la réservation.`,
          };
        }
        if (guests > room.maxGuests) {
          return {
            ok: false as const,
            status: 400,
            error: `Capacité maximale dépassée pour « ${room.name} » (${room.maxGuests} pers. max).`,
          };
        }

        const availableUnits = getRoomAvailableUnits(room, draft.hotelBookings, checkIn, checkOut);
        if (availableUnits <= 0) {
          return {
            ok: false as const,
            status: 409,
            error: `Aucune disponibilité pour « ${room.name} » du ${checkIn} au ${checkOut} (période déjà réservée).`,
          };
        }

        const chosenMethod = paymentMethodId
          ? draft.settings.paymentMethods.find((m) => m.id === paymentMethodId && m.enabled)
          : draft.settings.paymentMethods.find((m) => m.enabled);

        if (paymentMethodId && !chosenMethod) {
          return {
            ok: false as const,
            status: 400,
            error: 'Le moyen de paiement choisi n’est pas activé ou disponible.',
          };
        }

        let bookingNumber = generateReference('HTL');
        while (draft.hotelBookings.some((b) => b.bookingNumber === bookingNumber)) {
          bookingNumber = generateReference('HTL');
        }

        const now = new Date().toISOString();
        const totalXaf = room.pricePerNightXaf * nights;

        const booking: HotelBooking = {
          id: crypto.randomUUID(),
          bookingNumber,
          accessCode: crypto.randomBytes(3).toString('hex').toUpperCase(),
          receiptNumber: `REC-${bookingNumber}`,
          verificationToken: generateVerificationToken(),
          clientSubmissionToken: clientSubmissionToken || crypto.randomUUID(),
          roomId: room.id,
          roomName: room.name,
          pricePerNightXaf: room.pricePerNightXaf,
          checkIn,
          checkOut,
          nights,
          guests,
          customerName,
          customerPhone,
          customerEmail,
          notes,
          totalXaf,
          currency: 'XAF',
          status: 'pending',
          adminNote: null,
          paymentStatus: 'awaiting_payment',
          payment: createInitialPaymentFromMethod(
            chosenMethod,
            chosenMethod?.defaultPaymentLinkUrl
              ? 'Demande enregistrée avec lien de paiement associé. Vérification manuelle requise après règlement.'
              : 'Demande de réservation enregistrée (statut : en attente). Un lien de paiement ou une confirmation vous sera communiqué.'
          ),
          createdAt: now,
          updatedAt: now,
        };

        draft.hotelBookings.unshift(booking);
        return { ok: true as const, booking, deduplicated: false };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(result.deduplicated ? 200 : 201).json({
        booking: toPublicHotelBookingView(result.booking),
        accessCode: result.booking.accessCode,
      });
    } catch {
      res.status(500).json({ error: 'Erreur lors de la réservation de chambre.' });
    }
  });

  app.get('/api/hotel/bookings/:bookingNumber', async (req: Request, res: Response) => {
    const bookingNumber = String(req.params.bookingNumber || '').trim().toUpperCase();
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const phoneLast4 = typeof req.query.phoneLast4 === 'string' ? req.query.phoneLast4 : undefined;

    const store = await readStore();
    const booking = store.hotelBookings.find((b) => b.bookingNumber === bookingNumber);
    if (!booking) {
      res.status(404).json({ error: 'Réservation hôtel introuvable.' });
      return;
    }

    if (!verifySecretAccess(booking.accessCode, booking.customerPhone, code, phoneLast4)) {
      res.status(403).json({
        error: 'Code de suivi ou 4 derniers chiffres du téléphone requis pour consulter ce dossier.',
      });
      return;
    }

    res.json({ booking: toPublicHotelBookingView(booking) });
  });

  // 6. Customer Payment Method Switch & Isolated UI Simulation (Never marks real payments paid)
  app.patch('/api/transactions/:kind/:ref/payment-method', async (req: Request, res: Response) => {
    const kind = req.params.kind as TransactionKind;
    const ref = String(req.params.ref || '').trim().toUpperCase();
    const body = req.body as Record<string, unknown>;
    const accessCode = typeof body.accessCode === 'string' ? body.accessCode : undefined;
    const phoneLast4 = typeof body.phoneLast4 === 'string' ? body.phoneLast4 : undefined;
    const paymentMethodId =
      typeof body.paymentMethodId === 'string' ? body.paymentMethodId.trim() : '';

    if (kind !== 'order' && kind !== 'hotel_booking') {
      res.status(400).json({ error: 'Type de transaction invalide.' });
      return;
    }

    const result = await mutateStore((draft) => {
      const method = draft.settings.paymentMethods.find(
        (m) => m.id === paymentMethodId && m.enabled
      );
      if (!method) {
        return {
          ok: false as const,
          status: 400,
          error: 'Moyen de paiement introuvable ou désactivé.',
        };
      }

      const target =
        kind === 'order'
          ? draft.orders.find((o) => o.orderNumber === ref)
          : draft.hotelBookings.find((b) => b.bookingNumber === ref);

      if (!target) {
        return { ok: false as const, status: 404, error: 'Dossier introuvable.' };
      }

      if (!verifySecretAccess(target.accessCode, target.customerPhone, accessCode, phoneLast4)) {
        return { ok: false as const, status: 403, error: 'Accès non autorisé.' };
      }

      if (target.paymentStatus === 'payment_confirmed' && !target.payment.isSimulation) {
        return {
          ok: false as const,
          status: 409,
          error: 'Le paiement a déjà été confirmé après vérification.',
        };
      }

      target.payment.chosenMethodId = method.id;
      target.payment.chosenMethodLabel = method.label;
      if (!target.payment.paymentLinkUrl && method.defaultPaymentLinkUrl) {
        target.payment.paymentLinkUrl = method.defaultPaymentLinkUrl;
        target.payment.paymentLinkNote = method.instructions;
        target.payment.paymentLinkUpdatedAt = new Date().toISOString();
      }
      target.payment.lastStatusMessage = `Moyen de paiement sélectionné : ${method.label}.`;
      target.updatedAt = new Date().toISOString();

      return { ok: true as const, target };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(
      kind === 'order'
        ? { order: toPublicOrderView(result.target as Order) }
        : { booking: toPublicHotelBookingView(result.target as HotelBooking) }
    );
  });

  app.post('/api/transactions/:kind/:ref/simulate-ui', async (req: Request, res: Response) => {
    const kind = req.params.kind as TransactionKind;
    const ref = String(req.params.ref || '').trim().toUpperCase();
    const body = req.body as Record<string, unknown>;
    const accessCode = typeof body.accessCode === 'string' ? body.accessCode : undefined;
    const phoneLast4 = typeof body.phoneLast4 === 'string' ? body.phoneLast4 : undefined;
    const simOutcome = String(body.simulationOutcome || 'awaiting_payment') as PaymentStatus;

    const allowed: PaymentStatus[] = [
      'awaiting_payment',
      'payment_confirmed',
      'payment_failed',
      'payment_cancelled',
    ];
    if (!allowed.includes(simOutcome) || (kind !== 'order' && kind !== 'hotel_booking')) {
      res.status(400).json({ error: 'Paramètres de simulation invalides.' });
      return;
    }

    const result = await mutateStore((draft) => {
      const target =
        kind === 'order'
          ? draft.orders.find((o) => o.orderNumber === ref)
          : draft.hotelBookings.find((b) => b.bookingNumber === ref);

      if (!target) return { ok: false as const, status: 404, error: 'Dossier introuvable.' };

      if (!verifySecretAccess(target.accessCode, target.customerPhone, accessCode, phoneLast4)) {
        return { ok: false as const, status: 403, error: 'Accès non autorisé.' };
      }

      if (target.paymentStatus === 'payment_confirmed' && !target.payment.isSimulation) {
        return {
          ok: false as const,
          status: 409,
          error: 'Transaction réelle déjà vérifiée : impossible de la basculer en simulation.',
        };
      }

      target.paymentStatus = simOutcome;
      target.payment.isSimulation = true;
      target.payment.verifiedBy = null;
      target.payment.verifiedAt = null;
      target.payment.lastStatusMessage =
        'SIMULATION — AUCUN ARGENT TRANSFÉRÉ. État d’interface fictif uniquement.';
      target.updatedAt = new Date().toISOString();
      return { ok: true as const, target };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(
      kind === 'order'
        ? { order: toPublicOrderView(result.target as Order) }
        : { booking: toPublicHotelBookingView(result.target as HotelBooking) }
    );
  });

  // 7. Admin Authentication Routes
  app.get('/api/admin/auth/status', async (_req: Request, res: Response) => {
    const status = await getAdminAuthStatus();
    res.json(status);
  });

  app.post('/api/admin/auth/setup', async (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await setupInitialAdminPassword(password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const session = issueAdminToken();
    res.status(201).json(session);
  });

  app.post('/api/admin/auth/login', async (req: Request, res: Response) => {
    const status = await getAdminAuthStatus();
    if (status.needsSetup) {
      res.status(409).json({
        error: 'Aucun mot de passe administrateur configuré. Utilisez l’écran de configuration initiale.',
      });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const valid = await verifyAdminCredentials(password);
    if (!valid) {
      res.status(401).json({ error: 'Mot de passe administrateur incorrect.' });
      return;
    }
    const session = issueAdminToken();
    res.json(session);
  });

  // 8. Protected Admin Routes
  app.get('/api/admin/dashboard', requireAdmin, async (_req: Request, res: Response) => {
    const store = await readStore();
    const realOrders = store.orders.filter((o) => !o.payment.isSimulation);
    const realBookings = store.hotelBookings.filter((b) => !b.payment.isSimulation);
    const confirmedOrdersRevenue = realOrders
      .filter((o) => o.paymentStatus === 'payment_confirmed')
      .reduce((acc, o) => acc + o.totalXaf, 0);
    const confirmedHotelRevenue = realBookings
      .filter((b) => b.paymentStatus === 'payment_confirmed')
      .reduce((acc, b) => acc + b.totalXaf, 0);

    res.json({
      stats: {
        totalRealOrders: realOrders.length,
        confirmedRealOrders: realOrders.filter((o) => o.paymentStatus === 'payment_confirmed').length,
        pendingRealOrders: realOrders.filter((o) => o.paymentStatus === 'awaiting_payment').length,
        confirmedRealRevenueXaf: confirmedOrdersRevenue + confirmedHotelRevenue,
        simulationOrdersCount:
          store.orders.filter((o) => o.payment.isSimulation).length +
          store.hotelBookings.filter((b) => b.payment.isSimulation).length,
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
    });
  });

  // Assign a valid HTTPS payment link to an Order or Hotel Booking
  app.patch(
    '/api/admin/transactions/:kind/:ref/payment-link',
    requireAdmin,
    async (req: Request, res: Response) => {
      const kind = req.params.kind as TransactionKind;
      const ref = String(req.params.ref || '').trim().toUpperCase();
      if (kind !== 'order' && kind !== 'hotel_booking') {
        res.status(400).json({ error: 'Type de transaction invalide.' });
        return;
      }

      const rawUrl =
        typeof req.body?.paymentLinkUrl === 'string' ? req.body.paymentLinkUrl.trim() : '';
      const note =
        typeof req.body?.paymentLinkNote === 'string'
          ? req.body.paymentLinkNote.trim().slice(0, 240)
          : '';
      const chosenMethodId =
        typeof req.body?.chosenMethodId === 'string' ? req.body.chosenMethodId.trim() : '';
      const externalRef =
        typeof req.body?.externalTransactionRef === 'string'
          ? req.body.externalTransactionRef.trim().slice(0, 80)
          : '';

      if (rawUrl && !sanitizeHttpsUrl(rawUrl)) {
        res.status(400).json({
          error: 'Le lien de paiement doit être une URL HTTPS valide.',
        });
        return;
      }

      const sanitizedUrl = rawUrl ? sanitizeHttpsUrl(rawUrl) : null;

      const updated = await mutateStore((draft) => {
        const target =
          kind === 'order'
            ? draft.orders.find((o) => o.orderNumber === ref)
            : draft.hotelBookings.find((b) => b.bookingNumber === ref);
        if (!target) return null;

        if (chosenMethodId) {
          const method = draft.settings.paymentMethods.find((m) => m.id === chosenMethodId);
          if (method) {
            target.payment.chosenMethodId = method.id;
            target.payment.chosenMethodLabel = method.label;
          }
        }

        target.payment.paymentLinkUrl = sanitizedUrl;
        target.payment.paymentLinkNote = note || null;
        target.payment.paymentLinkUpdatedAt = sanitizedUrl ? new Date().toISOString() : null;
        if (externalRef) {
          target.payment.externalTransactionRef = externalRef;
        }
        target.payment.lastStatusMessage = sanitizedUrl
          ? 'Lien de paiement associé par l’administrateur. En attente de règlement et vérification manuelle.'
          : 'Lien de paiement retiré par l’administrateur.';
        target.updatedAt = new Date().toISOString();
        return target;
      });

      if (!updated) {
        res.status(404).json({ error: 'Dossier introuvable.' });
        return;
      }

      res.json(kind === 'order' ? { order: updated } : { booking: updated });
    }
  );

  // Manual Payment Verification Procedure (records verifiedBy + verifiedAt, never auto-confirms)
  app.post(
    '/api/admin/transactions/:kind/:ref/verify-payment',
    requireAdmin,
    async (req: Request, res: Response) => {
      const kind = req.params.kind as TransactionKind;
      const ref = String(req.params.ref || '').trim().toUpperCase();
      if (kind !== 'order' && kind !== 'hotel_booking') {
        res.status(400).json({ error: 'Type de transaction invalide.' });
        return;
      }

      const paymentStatus = req.body?.paymentStatus as PaymentStatus;
      const verifierName =
        typeof req.body?.verifierName === 'string' ? req.body.verifierName.trim().slice(0, 80) : '';
      const verifierNote =
        typeof req.body?.verifierNote === 'string' ? req.body.verifierNote.trim().slice(0, 240) : '';
      const externalRef =
        typeof req.body?.externalTransactionRef === 'string'
          ? req.body.externalTransactionRef.trim().slice(0, 80)
          : '';

      const allowedStatuses: PaymentStatus[] = [
        'awaiting_payment',
        'payment_confirmed',
        'payment_failed',
        'payment_cancelled',
        'refunded',
      ];
      if (!allowedStatuses.includes(paymentStatus)) {
        res.status(400).json({ error: 'Statut de paiement invalide.' });
        return;
      }

      if (paymentStatus !== 'awaiting_payment' && verifierName.length < 2) {
        res.status(400).json({
          error:
            'Indiquez le nom ou la fonction de la personne qui vérifie le paiement (traçabilité obligatoire).',
        });
        return;
      }

      const result = await mutateStore((draft) => {
        const target =
          kind === 'order'
            ? draft.orders.find((o) => o.orderNumber === ref)
            : draft.hotelBookings.find((b) => b.bookingNumber === ref);
        if (!target) {
          return { ok: false as const, status: 404, error: 'Dossier introuvable.' };
        }
        if (target.payment.isSimulation) {
          return {
            ok: false as const,
            status: 400,
            error: 'Transaction de simulation UI : impossible de la valider comme un paiement réel.',
          };
        }

        const now = new Date().toISOString();
        target.paymentStatus = paymentStatus;
        if (externalRef) {
          target.payment.externalTransactionRef = externalRef;
        }

        if (paymentStatus === 'awaiting_payment') {
          target.payment.verifiedBy = null;
          target.payment.verifiedAt = null;
          target.payment.verifierNote = verifierNote || null;
          target.payment.lastStatusMessage = 'Statut replacé en attente de paiement.';
        } else {
          target.payment.verifiedBy = verifierName;
          target.payment.verifiedAt = now;
          target.payment.verifierNote = verifierNote || null;
          target.payment.lastStatusMessage =
            paymentStatus === 'payment_confirmed'
              ? `Paiement confirmé après vérification manuelle par ${verifierName}.`
              : paymentStatus === 'refunded'
                ? `Remboursement enregistré par ${verifierName}.`
                : `Statut « ${paymentStatus} » enregistré par ${verifierName}.`;
        }
        target.updatedAt = now;

        return { ok: true as const, target };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json(kind === 'order' ? { order: result.target } : { booking: result.target });
    }
  );

  // Admin Order Fulfillment
  app.patch(
    '/api/admin/orders/:orderNumber/fulfillment',
    requireAdmin,
    async (req: Request, res: Response) => {
      const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
      const nextStatus = req.body?.fulfillmentStatus as FulfillmentStatus;
      const validStatuses: FulfillmentStatus[] = [
        'received',
        'preparing',
        'ready',
        'delivered',
        'cancelled',
      ];
      if (!validStatuses.includes(nextStatus)) {
        res.status(400).json({ error: 'Statut de préparation invalide.' });
        return;
      }

      const result = await mutateStore((draft) => {
        const target = draft.orders.find((o) => o.orderNumber === orderNumber);
        if (!target) return { ok: false as const, status: 404, error: 'Commande introuvable.' };

        if (
          nextStatus === 'delivered' &&
          !target.payment.isSimulation &&
          target.paymentStatus !== 'payment_confirmed'
        ) {
          return {
            ok: false as const,
            status: 409,
            error:
              'Impossible de marquer comme livrée une commande réelle dont le paiement n’a pas été confirmé après vérification.',
          };
        }

        if (nextStatus === 'cancelled' && target.fulfillmentStatus !== 'cancelled') {
          for (const item of target.items) {
            const dish = draft.dishes.find((d) => d.id === item.dishId);
            if (dish && dish.stockQuantity !== null) {
              dish.stockQuantity += item.quantity;
              dish.available = true;
              dish.updatedAt = new Date().toISOString();
            }
          }
        }

        target.fulfillmentStatus = nextStatus;
        target.updatedAt = new Date().toISOString();
        return { ok: true as const, order: target };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ order: result.order });
    }
  );

  // Admin Table Reservations Management
  app.patch(
    '/api/admin/reservations/:reservationNumber',
    requireAdmin,
    async (req: Request, res: Response) => {
      const reservationNumber = String(req.params.reservationNumber || '').trim().toUpperCase();
      const status = req.body?.status as ReservationStatus;
      const adminNote =
        typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim().slice(0, 240) : null;

      if (status !== 'pending' && status !== 'confirmed' && status !== 'refused') {
        res.status(400).json({ error: 'Statut de réservation invalide.' });
        return;
      }

      const updated = await mutateStore((draft) => {
        const target = draft.reservations.find((r) => r.reservationNumber === reservationNumber);
        if (!target) return null;
        target.status = status;
        target.adminNote = adminNote;
        target.updatedAt = new Date().toISOString();
        return target;
      });

      if (!updated) {
        res.status(404).json({ error: 'Réservation introuvable.' });
        return;
      }
      res.json({ reservation: updated });
    }
  );

  // Admin Hotel Bookings Management (with overlap check if re-activating)
  app.patch(
    '/api/admin/hotel/bookings/:bookingNumber',
    requireAdmin,
    async (req: Request, res: Response) => {
      const bookingNumber = String(req.params.bookingNumber || '').trim().toUpperCase();
      const status = req.body?.status as HotelBookingStatus;
      const adminNote =
        typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim().slice(0, 240) : null;

      const valid: HotelBookingStatus[] = ['pending', 'confirmed', 'refused', 'cancelled'];
      if (!valid.includes(status)) {
        res.status(400).json({ error: 'Statut de séjour invalide.' });
        return;
      }

      const result = await mutateStore((draft) => {
        const target = draft.hotelBookings.find((b) => b.bookingNumber === bookingNumber);
        if (!target) {
          return { ok: false as const, status: 404, error: 'Réservation hôtel introuvable.' };
        }

        // If transitioning from refused/cancelled back to pending/confirmed, check availability
        const wasInactive = target.status === 'refused' || target.status === 'cancelled';
        const willBeActive = status === 'pending' || status === 'confirmed';
        if (wasInactive && willBeActive) {
          const room = draft.rooms.find((r) => r.id === target.roomId);
          if (!room) {
            return { ok: false as const, status: 404, error: 'Chambre associée introuvable.' };
          }
          const available = getRoomAvailableUnits(
            room,
            draft.hotelBookings,
            target.checkIn,
            target.checkOut,
            target.bookingNumber
          );
          if (available <= 0) {
            return {
              ok: false as const,
              status: 409,
              error: `Impossible de réactiver ce dossier : « ${room.name} » est complet sur ces dates.`,
            };
          }
        }

        target.status = status;
        target.adminNote = adminNote;
        target.updatedAt = new Date().toISOString();
        return { ok: true as const, booking: target };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ booking: result.booking });
    }
  );

  // Admin Hotel Rooms CRUD
  app.post('/api/admin/rooms', requireAdmin, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const pricePerNightXaf = Number(body.pricePerNightXaf);
    const maxGuests = Number(body.maxGuests || 2);
    const totalUnits = Number(body.totalUnits || 1);
    const amenities = Array.isArray(body.amenities)
      ? body.amenities.filter((a): a is string => typeof a === 'string' && a.trim().length > 0).map((a) => a.trim())
      : ['Climatisation', 'Wi-Fi'];

    if (name.length < 2 || description.length < 5) {
      res.status(400).json({ error: 'Nom et description de la chambre requis.' });
      return;
    }
    if (!Number.isFinite(pricePerNightXaf) || pricePerNightXaf < 1000) {
      res.status(400).json({ error: 'Tarif par nuit invalide (minimum 1 000 FCFA).' });
      return;
    }
    if (!Number.isInteger(maxGuests) || maxGuests < 1 || maxGuests > 10) {
      res.status(400).json({ error: 'Capacité voyageurs invalide (1 à 10).' });
      return;
    }
    if (!Number.isInteger(totalUnits) || totalUnits < 1 || totalUnits > 50) {
      res.status(400).json({ error: 'Nombre de chambres identiques invalide (1 à 50).' });
      return;
    }

    const room: HotelRoom = await mutateStore((draft) => {
      const created: HotelRoom = {
        id: `room-${crypto.randomBytes(4).toString('hex')}`,
        name,
        description,
        pricePerNightXaf: Math.round(pricePerNightXaf),
        maxGuests,
        totalUnits,
        amenities,
        imageUrl: null,
        available: true,
        updatedAt: new Date().toISOString(),
      };
      draft.rooms.push(created);
      return created;
    });

    res.status(201).json({ room });
  });

  app.patch('/api/admin/rooms/:id', requireAdmin, async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const body = req.body as Record<string, unknown>;

    const updated = await mutateStore((draft) => {
      const room = draft.rooms.find((r) => r.id === id);
      if (!room) return null;

      if (typeof body.name === 'string' && body.name.trim().length >= 2) {
        room.name = body.name.trim();
      }
      if (typeof body.description === 'string' && body.description.trim().length >= 5) {
        room.description = body.description.trim();
      }
      if (body.pricePerNightXaf !== undefined) {
        const p = Number(body.pricePerNightXaf);
        if (Number.isFinite(p) && p >= 1000) room.pricePerNightXaf = Math.round(p);
      }
      if (body.maxGuests !== undefined) {
        const g = Number(body.maxGuests);
        if (Number.isInteger(g) && g >= 1 && g <= 10) room.maxGuests = g;
      }
      if (body.totalUnits !== undefined) {
        const u = Number(body.totalUnits);
        if (Number.isInteger(u) && u >= 1 && u <= 50) room.totalUnits = u;
      }
      if (typeof body.available === 'boolean') {
        room.available = body.available;
      }
      if (Array.isArray(body.amenities)) {
        room.amenities = body.amenities
          .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
          .map((a) => a.trim());
      }
      room.updatedAt = new Date().toISOString();
      return room;
    });

    if (!updated) {
      res.status(404).json({ error: 'Chambre introuvable.' });
      return;
    }
    res.json({ room: updated });
  });

  app.delete('/api/admin/rooms/:id', requireAdmin, async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const deleted = await mutateStore((draft) => {
      const idx = draft.rooms.findIndex((r) => r.id === id);
      if (idx === -1) return false;
      draft.rooms.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Chambre introuvable.' });
      return;
    }
    res.json({ success: true });
  });

  // Admin Menu CRUD
  app.post('/api/admin/dishes', requireAdmin, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const priceXaf = Number(body.priceXaf);
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const stockQuantity =
      body.stockQuantity === null || body.stockQuantity === '' || body.stockQuantity === undefined
        ? null
        : Number(body.stockQuantity);
    const prepMinutes = Number(body.prepMinutes || 15);
    const available = typeof body.available === 'boolean' ? body.available : true;
    const isPopular = typeof body.isPopular === 'boolean' ? body.isPopular : false;

    if (name.length < 2 || description.length < 5) {
      res.status(400).json({ error: 'Nom et description du plat requis.' });
      return;
    }
    if (!Number.isFinite(priceXaf) || priceXaf < 100) {
      res.status(400).json({ error: 'Prix en FCFA invalide (minimum 100 FCFA).' });
      return;
    }
    if (!category) {
      res.status(400).json({ error: 'Catégorie de plat requise.' });
      return;
    }
    if (stockQuantity !== null && (!Number.isInteger(stockQuantity) || stockQuantity < 0)) {
      res.status(400).json({ error: 'Quantité en stock invalide.' });
      return;
    }

    const result = await mutateStore((draft) => {
      if (!draft.settings.categories.includes(category)) {
        return { ok: false as const, error: 'Catégorie inconnue dans les paramètres du menu.' };
      }

      const dish: Dish = {
        id: `dish-${crypto.randomBytes(4).toString('hex')}`,
        name,
        description,
        priceXaf: Math.round(priceXaf),
        category,
        imageUrl: null,
        available: stockQuantity === 0 ? false : available,
        stockQuantity,
        isPopular,
        prepMinutes: Number.isFinite(prepMinutes) && prepMinutes > 0 ? Math.round(prepMinutes) : 15,
        updatedAt: new Date().toISOString(),
      };
      draft.dishes.push(dish);
      return { ok: true as const, dish };
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.status(201).json({ dish: result.dish });
  });

  app.patch('/api/admin/dishes/:id', requireAdmin, async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const body = req.body as Record<string, unknown>;

    const result = await mutateStore((draft) => {
      const dish = draft.dishes.find((d) => d.id === id);
      if (!dish) return null;

      if (typeof body.name === 'string' && body.name.trim().length >= 2) {
        dish.name = body.name.trim();
      }
      if (typeof body.description === 'string' && body.description.trim().length >= 5) {
        dish.description = body.description.trim();
      }
      if (body.priceXaf !== undefined) {
        const p = Number(body.priceXaf);
        if (Number.isFinite(p) && p >= 100) {
          dish.priceXaf = Math.round(p);
        }
      }
      if (typeof body.category === 'string' && draft.settings.categories.includes(body.category.trim())) {
        dish.category = body.category.trim();
      }
      if (body.stockQuantity !== undefined) {
        if (body.stockQuantity === null || body.stockQuantity === '') {
          dish.stockQuantity = null;
        } else {
          const sq = Number(body.stockQuantity);
          if (Number.isInteger(sq) && sq >= 0) {
            dish.stockQuantity = sq;
          }
        }
      }
      if (typeof body.available === 'boolean') {
        dish.available = body.available;
      }
      if (typeof body.isPopular === 'boolean') {
        dish.isPopular = body.isPopular;
      }
      if (body.prepMinutes !== undefined) {
        const pm = Number(body.prepMinutes);
        if (Number.isFinite(pm) && pm >= 1) dish.prepMinutes = Math.round(pm);
      }
      dish.updatedAt = new Date().toISOString();
      return dish;
    });

    if (!result) {
      res.status(404).json({ error: 'Plat introuvable.' });
      return;
    }
    res.json({ dish: result });
  });

  app.delete('/api/admin/dishes/:id', requireAdmin, async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const deleted = await mutateStore((draft) => {
      const idx = draft.dishes.findIndex((d) => d.id === id);
      if (idx === -1) return false;
      draft.dishes.splice(idx, 1);
      if (draft.settings.dishOfTheDayId === id) {
        draft.settings.dishOfTheDayId = draft.dishes[0]?.id || null;
      }
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Plat introuvable.' });
      return;
    }
    res.json({ success: true });
  });

  // Admin Settings, Categories, Hotel Toggle & Payment Methods Configuration
  app.patch('/api/admin/settings', requireAdmin, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const result = await mutateStore((draft) => {
      if (body.deliveryFeeXaf !== undefined) {
        const fee = Number(body.deliveryFeeXaf);
        if (Number.isFinite(fee) && fee >= 0) {
          draft.settings.deliveryFeeXaf = Math.round(fee);
        }
      }
      if (body.dishOfTheDayId !== undefined) {
        if (body.dishOfTheDayId === null || body.dishOfTheDayId === '') {
          draft.settings.dishOfTheDayId = null;
        } else if (draft.dishes.some((d) => d.id === body.dishOfTheDayId)) {
          draft.settings.dishOfTheDayId = String(body.dishOfTheDayId);
        }
      }
      if (typeof body.name === 'string' && body.name.trim().length >= 2) {
        draft.settings.name = body.name.trim();
      }
      if (typeof body.address === 'string' && body.address.trim()) {
        draft.settings.address = body.address.trim();
      }
      if (typeof body.tagline === 'string' && body.tagline.trim()) {
        draft.settings.tagline = body.tagline.trim();
      }
      if (typeof body.whatsappDemoNumber === 'string' && body.whatsappDemoNumber.trim()) {
        draft.settings.whatsappDemoNumber = body.whatsappDemoNumber.trim();
      }
      if (typeof body.emailDemo === 'string' && body.emailDemo.trim()) {
        draft.settings.emailDemo = body.emailDemo.trim();
      }
      if (typeof body.hotelEnabled === 'boolean') {
        draft.settings.hotelEnabled = body.hotelEnabled;
      }
      if (typeof body.hotelCheckInTime === 'string' && body.hotelCheckInTime.trim()) {
        draft.settings.hotelCheckInTime = body.hotelCheckInTime.trim();
      }
      if (typeof body.hotelCheckOutTime === 'string' && body.hotelCheckOutTime.trim()) {
        draft.settings.hotelCheckOutTime = body.hotelCheckOutTime.trim();
      }

      if (Array.isArray(body.paymentMethods)) {
        const nextMethods: PaymentMethodConfig[] = [];
        for (const raw of body.paymentMethods) {
          if (!raw || typeof raw !== 'object') continue;
          const m = raw as Record<string, unknown>;
          const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : '';
          const label = typeof m.label === 'string' ? m.label.trim() : '';
          const rawLink =
            typeof m.defaultPaymentLinkUrl === 'string' ? m.defaultPaymentLinkUrl.trim() : '';
          if (rawLink && !sanitizeHttpsUrl(rawLink)) {
            return {
              ok: false as const,
              error: `Le lien configuré pour « ${label || id} » doit être une URL HTTPS valide.`,
            };
          }
          const sanitized = rawLink ? sanitizeHttpsUrl(rawLink) : null;
          const providerCode =
            m.providerCode === 'MTN_MOMO' ||
            m.providerCode === 'AIRTEL_MONEY' ||
            m.providerCode === 'CASH_ON_SITE' ||
            m.providerCode === 'OTHER_LINK'
              ? m.providerCode
              : 'OTHER_LINK';
          if (id && label) {
            nextMethods.push({
              id,
              label,
              providerCode,
              enabled: Boolean(m.enabled),
              requiresPaymentLink: Boolean(m.requiresPaymentLink),
              defaultPaymentLinkUrl: sanitized,
              instructions: typeof m.instructions === 'string' ? m.instructions.trim() : '',
            });
          }
        }
        if (nextMethods.length === 0) {
          return {
            ok: false as const,
            error: 'Au moins un moyen de paiement doit être configuré.',
          };
        }
        draft.settings.paymentMethods = nextMethods;
      }

      if (Array.isArray(body.openingHours)) {
        const validHours = body.openingHours
          .filter((h) => h && typeof h === 'object' && typeof h.day === 'string' && typeof h.hours === 'string')
          .map((h) => ({
            day: String(h.day).trim(),
            hours: String(h.hours).trim(),
            closed: Boolean(h.closed),
          }));
        if (validHours.length > 0) {
          draft.settings.openingHours = validHours;
        }
      }
      if (
        body.renameCategory &&
        typeof body.renameCategory === 'object' &&
        typeof (body.renameCategory as Record<string, unknown>).from === 'string' &&
        typeof (body.renameCategory as Record<string, unknown>).to === 'string'
      ) {
        const fromCat = String((body.renameCategory as Record<string, unknown>).from).trim();
        const toCat = String((body.renameCategory as Record<string, unknown>).to).trim();
        if (fromCat && toCat && draft.settings.categories.includes(fromCat)) {
          draft.settings.categories = draft.settings.categories.map((c) =>
            c === fromCat ? toCat : c
          );
          for (const dish of draft.dishes) {
            if (dish.category === fromCat) {
              dish.category = toCat;
              dish.updatedAt = new Date().toISOString();
            }
          }
        }
      }
      if (Array.isArray(body.categories)) {
        const cleanCats = Array.from(
          new Set(
            body.categories
              .filter((c) => typeof c === 'string')
              .map((c) => c.trim())
              .filter(Boolean)
          )
        );
        if (cleanCats.length === 0) {
          return { ok: false as const, error: 'Au moins une catégorie de menu est requise.' };
        }
        draft.settings.categories = cleanCats;
      }
      draft.settings.updatedAt = new Date().toISOString();
      return { ok: true as const, settings: draft.settings };
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ settings: result.settings });
  });

  // 9. Frontend Delivery (Vite Dev Middleware vs Production Static)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build frontend introuvable. Exécutez npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Le Jardin de Brazzaville serveur actif sur http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Échec du démarrage du serveur:', err);
  process.exit(1);
});
