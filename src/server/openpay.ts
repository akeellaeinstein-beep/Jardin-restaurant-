import crypto from 'node:crypto';
import type { OpenPayProvider, PaymentStatus } from '../shared/types.ts';

const DEFAULT_BASE_URL = 'https://api.openpay-cg.com/v1';

export interface OpenPayConfigStatus {
  configured: boolean;
  baseUrl: string;
  callbackSignatureConfigured: boolean;
}

export function getOpenPayConfig(): OpenPayConfigStatus {
  const apiKey = process.env.OPENPAY_API_KEY?.trim() || '';
  const baseUrl = (process.env.OPENPAY_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const callbackSecret = process.env.OPENPAY_CALLBACK_SECRET?.trim() || '';
  return {
    configured: apiKey.length > 0,
    baseUrl,
    callbackSignatureConfigured: callbackSecret.length > 0,
  };
}

function getApiKeyOrThrow(): string {
  const key = process.env.OPENPAY_API_KEY?.trim();
  if (!key) {
    throw new OpenPayError(
      'La clé serveur OPENPAY_API_KEY n’est pas configurée. Ajoutez-la dans les variables d’environnement du serveur pour activer les appels réels OpenPay.',
      503,
      'OPENPAY_NOT_CONFIGURED'
    );
  }
  return key;
}

export class OpenPayError extends Error {
  statusCode: number;
  code?: string;

  constructor(message: string, statusCode = 502, code?: string) {
    super(message);
    this.name = 'OpenPayError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface OpenPayTransactionResponse {
  reference: string;
  amount: string | number;
  currency: string;
  paymentPhoneNumber?: string;
  provider?: string;
  type?: string;
  status: string;
  message?: string;
  customer?: { name?: string; phone?: string } | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface OpenPayPaymentLinkResponse {
  success: boolean;
  data: {
    payment_token: string;
    payment_url: string;
    amount: number;
    currency: string;
    description: string;
    expires_at: string;
    status: string;
    metadata?: Record<string, unknown> | null;
  };
}

export function normalizeCongoPhone(rawPhone: string): string | null {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('242')) {
    return digits;
  }
  if (digits.length === 9 && (digits.startsWith('06') || digits.startsWith('05') || digits.startsWith('04'))) {
    return `242${digits}`;
  }
  return null;
}

export function mapOpenPayStatus(status: string | undefined): PaymentStatus {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'success') return 'payment_confirmed';
  if (normalized === 'failed') return 'payment_failed';
  if (normalized === 'cancelled' || normalized === 'canceled') return 'payment_cancelled';
  if (normalized === 'pending') return 'pending_verification';
  return 'pending_verification';
}

function extractGatewayErrorMessage(payload: unknown, fallback: string): { message: string; code?: string } {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const code = typeof obj.code === 'string' ? obj.code : undefined;
    const msg =
      (typeof obj.message === 'string' && obj.message) ||
      (typeof obj.error === 'string' && obj.error) ||
      fallback;
    return { message: msg, code };
  }
  return { message: fallback };
}

export async function initiateOpenPayDirectPayment(params: {
  amountXaf: number;
  paymentPhoneNumber: string;
  provider: OpenPayProvider;
  idempotencyKey: string;
  orderNumber: string;
  customerName: string;
}): Promise<{
  transaction: OpenPayTransactionResponse;
  replayed: boolean;
}> {
  const apiKey = getApiKeyOrThrow();
  const { baseUrl } = getOpenPayConfig();

  const response = await fetch(`${baseUrl}/transaction/payment`, {
    method: 'POST',
    headers: {
      'XO-API-KEY': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Idempotency-Key': params.idempotencyKey,
    },
    body: JSON.stringify({
      amount: params.amountXaf,
      payment_phone_number: params.paymentPhoneNumber,
      provider: params.provider,
      customer_external_id: params.orderNumber,
      customer: {
        name: params.customerName,
        phone: params.paymentPhoneNumber,
      },
      metadata: {
        order_id: params.orderNumber,
        customer_name: params.customerName,
      },
    }),
    signal: AbortSignal.timeout(25000),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const { message, code } = extractGatewayErrorMessage(
      payload,
      `Erreur OpenPay (HTTP ${response.status})`
    );
    throw new OpenPayError(message, response.status, code);
  }

  return {
    transaction: payload as OpenPayTransactionResponse,
    replayed: response.headers.get('Idempotent-Replayed') === 'true',
  };
}

export async function createOpenPayPaymentLink(params: {
  amountXaf: number;
  description: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  successUrl?: string;
}): Promise<OpenPayPaymentLinkResponse['data']> {
  const apiKey = getApiKeyOrThrow();
  const { baseUrl } = getOpenPayConfig();

  const body: Record<string, unknown> = {
    amount: params.amountXaf,
    description: params.description,
    expires_at: 2, // 2 heures
    customer: {
      name: params.customerName,
      phone: params.customerPhone,
    },
    metadata: {
      order_id: params.orderNumber,
      customer_name: params.customerName,
    },
  };
  if (params.successUrl) {
    body.success_url = params.successUrl;
  }

  const response = await fetch(`${baseUrl}/payment-link`, {
    method: 'POST',
    headers: {
      'XO-API-KEY': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });

  const payload = (await response.json().catch(() => null)) as
    | OpenPayPaymentLinkResponse
    | Record<string, unknown>
    | null;

  if (
    !response.ok ||
    !payload ||
    typeof payload !== 'object' ||
    !('data' in payload) ||
    !payload.data ||
    typeof payload.data !== 'object'
  ) {
    const { message, code } = extractGatewayErrorMessage(
      payload,
      `Impossible de créer le lien de paiement OpenPay (HTTP ${response.status})`
    );
    throw new OpenPayError(message, response.status, code);
  }

  return (payload as OpenPayPaymentLinkResponse).data;
}

export async function fetchOpenPayTransactionStatus(
  referenceId: string
): Promise<OpenPayTransactionResponse> {
  const apiKey = getApiKeyOrThrow();
  const { baseUrl } = getOpenPayConfig();

  const response = await fetch(
    `${baseUrl}/transaction/status/${encodeURIComponent(referenceId)}`,
    {
      method: 'GET',
      headers: {
        'XO-API-KEY': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    }
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const { message, code } = extractGatewayErrorMessage(
      payload,
      `Erreur lors de la vérification du statut OpenPay (HTTP ${response.status})`
    );
    throw new OpenPayError(message, response.status, code);
  }

  return payload as OpenPayTransactionResponse;
}

export function verifyOpenPayWebhookSignature(
  rawBody: string,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined
): { valid: boolean; reason?: string; signatureChecked: boolean } {
  const secret = process.env.OPENPAY_CALLBACK_SECRET?.trim();
  if (!secret) {
    return { valid: true, signatureChecked: false };
  }

  if (!timestampHeader || !signatureHeader) {
    return {
      valid: false,
      reason: 'En-têtes de signature OpenPay manquants.',
      signatureChecked: true,
    };
  }

  const tsNum = Number(timestampHeader);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return {
      valid: false,
      reason: 'Horodatage de callback expiré (> 5 min).',
      signatureChecked: true,
    };
  }

  const expected =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(`${timestampHeader}.${rawBody}`).digest('hex');

  const actualBuf = Buffer.from(signatureHeader, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return {
      valid: false,
      reason: 'Signature HMAC-SHA256 invalide.',
      signatureChecked: true,
    };
  }

  return { valid: true, signatureChecked: true };
}
