import crypto from 'crypto';

export const AYURVEEZ_UPI_ID = 'thersk@axl';
export const AYURVEEZ_PAYEE_NAME = 'Ayurveez Connect';
export const DEFAULT_PLATFORM_FEE_PCT = 2;
export const AMOUNT_LOCK_TTL_MS = 48 * 60 * 60 * 1000;
export const MIN_LEAD_TIME_MS = 6 * 60 * 60 * 1000;
export const WEBHOOK_TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes

export function getPublicSiteUrl(): string {
  return (process.env.PUBLIC_SITE_URL || 'https://ayurveez-connect.vercel.app').replace(
    /\/+$/,
    ''
  );
}

/**
 * Validates an outbound webhook/sync URL to prevent targeting loopback, private,
 * or link-local metadata addresses. Enforces HTTPS in production.
 */
export function validateSafeExternalUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { ok: false, error: 'URL is empty.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'URL is not valid.' };
  }
  const isProd = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
  if (parsed.protocol !== 'https:' && (isProd || parsed.protocol !== 'http:')) {
    return { ok: false, error: isProd ? 'Only HTTPS URLs are allowed in production.' : 'Only HTTP/HTTPS URLs are allowed.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('169.254.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:')
  ) {
    return { ok: false, error: 'Target host must be a public address.' };
  }
  return { ok: true, url: parsed };
}

/**
 * Strictly requires PAYMENT_QUOTE_SECRET from environment variables.
 * Never falls back to a random per-instance secret (which breaks stateless serverless verification).
 */
export function getRequiredQuoteSecret(): string {
  const secret = (process.env.PAYMENT_QUOTE_SECRET || '').trim();
  if (!secret) {
    throw new Error(
      'PAYMENT_QUOTE_SECRET is not configured on the server. Set a strong secret in environment variables.'
    );
  }
  return secret;
}

export function isQuoteSecretConfigured(): boolean {
  return Boolean((process.env.PAYMENT_QUOTE_SECRET || '').trim());
}

export interface YoupiConfig {
  baseUrl: string;
  host: string;
  merchantId: string;
  merchantKey: string;
  webhookSecret: string;
  configured: boolean;
}

export function getYoupiConfig(): YoupiConfig {
  const rawBase = (process.env.YOUPI_BASE_URL || '').trim().replace(/\/+$/, '');
  const merchantId = (process.env.YOUPI_MERCHANT_ID || '').trim();
  const merchantKey = (process.env.YOUPI_MERCHANT_KEY || '').trim();
  const webhookSecret = (process.env.YOUPI_WEBHOOK_SECRET || '').trim();
  let validBase = '';
  let host = '';
  if (rawBase) {
    try {
      const parsed = new URL(rawBase);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        validBase = rawBase;
        host = parsed.host;
      }
    } catch {
      validBase = '';
    }
  }
  return {
    baseUrl: validBase,
    host,
    merchantId,
    merchantKey,
    webhookSecret,
    configured: Boolean(validBase && merchantId && merchantKey),
  };
}

export function parseSlotMinutesServer(slot: string): number | null {
  const clean = slot.trim().toUpperCase();
  const match = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3];
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'AM') hours = hours === 12 ? 0 : hours;
    else hours = hours === 12 ? 12 : hours + 12;
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Converts a YYYY-MM-DD date + time slot string (interpreted in Asia/Kolkata IST UTC+5:30)
 * to a UTC epoch timestamp in ms.
 */
export function parseIstSlotEpochMs(isoDate: string, slot: string): number | null {
  const dm = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const slotMins = parseSlotMinutesServer(slot);
  if (!dm || slotMins === null) return null;
  const y = Number(dm[1]);
  const m = Number(dm[2]);
  const d = Number(dm[3]);
  const hh = Math.floor(slotMins / 60);
  const mm = slotMins % 60;
  return Date.UTC(y, m - 1, d, hh, mm, 0, 0) - 330 * 60 * 1000;
}

export function makeBookingId(isoDate: string): string {
  const datePart = isoDate.replace(/-/g, '').slice(0, 8);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `AVZ-${datePart}-${suffix}`;
}

export function signQuotePayload(payload: Record<string, unknown>): string {
  const secret = getRequiredQuoteSecret();
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyQuoteToken(token: string): Record<string, unknown> | null {
  const secret = getRequiredQuoteSecret();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function timingSafeHexEqual(providedRaw: string, expectedHex: string): boolean {
  const cleaned = providedRaw.trim().replace(/^sha256=/i, '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleaned)) return false;
  const a = Buffer.from(cleaned, 'utf8');
  const b = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface AyurveezPayEnvConfig {
  webhookSecret: string;
  secretConfigured: boolean;
  gatewayUrl: string;
  syncUrl: string;
  webhookUrl: string;
}

export function getAyurveezPayEnvConfig(): AyurveezPayEnvConfig {
  const webhookSecret = (process.env.YOUPI_WEBHOOK_SECRET || '').trim();
  const rawGateway = (process.env.YOUPI_GATEWAY_URL || 'https://ayurveez-pg.vercel.app')
    .trim()
    .replace(/\/+$/, '');
  const rawSync = (
    process.env.YOUPI_SYNC_URL || 'https://ayurveez-pg.vercel.app/api/youpi/sync'
  ).trim();
  const rawWebhook = (
    process.env.YOUPI_WEBHOOK_URL || 'https://ayurveez-connect.vercel.app/api/youpi/webhook'
  ).trim();
  return {
    webhookSecret,
    secretConfigured: Boolean(webhookSecret),
    gatewayUrl: /^https?:\/\//i.test(rawGateway) ? rawGateway : 'https://ayurveez-pg.vercel.app',
    syncUrl: /^https?:\/\//i.test(rawSync)
      ? rawSync
      : 'https://ayurveez-pg.vercel.app/api/youpi/sync',
    webhookUrl: /^https?:\/\//i.test(rawWebhook)
      ? rawWebhook
      : 'https://ayurveez-connect.vercel.app/api/youpi/webhook',
  };
}

export function validateHttpUrlServer(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function signGatewaySyncPayload(
  payloadJson: string,
  secret: string,
  timestampMs: string
): { signature: string; timestamp: string } {
  const hex = crypto.createHmac('sha256', secret).update(payloadJson, 'utf8').digest('hex');
  return {
    signature: `sha256=${hex}`,
    timestamp: timestampMs,
  };
}

/**
 * Verifies official AYURVEEZ PAY / YouPI-PG webhook HMAC-SHA256 signatures against exact raw request bytes:
 * - V2: `X-Gateway-Signature-V2` (`sha256=<hex>`) over `"<X-Gateway-Timestamp>.<rawBody>"`
 *       with replay window validation (+/- 5 minutes).
 * - V1: `X-Gateway-Signature` or `X-Ayurveez-Signature` (`sha256=<hex>`) over `<rawBody>`.
 */
export function verifyYoupiWebhookSignature(input: {
  rawBody: Buffer;
  webhookSecret: string;
  timestampHeader: string;
  signatureV2Header: string;
  signatureV1Header: string;
  signatureAyurveezHeader?: string;
}): { valid: boolean; scheme: 'v2' | 'v1' | 'ayurveez' | 'none'; error?: string } {
  const {
    rawBody,
    webhookSecret,
    timestampHeader,
    signatureV2Header,
    signatureV1Header,
    signatureAyurveezHeader,
  } = input;
  if (!webhookSecret) {
    return { valid: false, scheme: 'none', error: 'YOUPI_WEBHOOK_SECRET is not configured.' };
  }
  if (!rawBody || rawBody.length === 0) {
    return { valid: false, scheme: 'none', error: 'Missing raw webhook payload.' };
  }

  // Prefer official V2 timestamp-bound signature when present
  if (signatureV2Header) {
    if (!timestampHeader || !/^\d{10,16}$/.test(timestampHeader.trim())) {
      return {
        valid: false,
        scheme: 'v2',
        error: 'Missing or invalid X-Gateway-Timestamp header for V2 signature.',
      };
    }
    const tsMs = Number(timestampHeader.trim());
    if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > WEBHOOK_TIMESTAMP_TOLERANCE_MS) {
      return {
        valid: false,
        scheme: 'v2',
        error: 'Webhook timestamp is outside the accepted replay window.',
      };
    }
    const signedPayload = Buffer.concat([
      Buffer.from(`${timestampHeader.trim()}.`, 'utf8'),
      rawBody,
    ]);
    const expectedHex = crypto
      .createHmac('sha256', webhookSecret)
      .update(signedPayload)
      .digest('hex');

    if (timingSafeHexEqual(signatureV2Header, expectedHex)) {
      return { valid: true, scheme: 'v2' };
    }
    return { valid: false, scheme: 'v2', error: 'Invalid X-Gateway-Signature-V2 signature.' };
  }

  // Official raw-body HMAC-SHA256 signatures (X-Gateway-Signature or X-Ayurveez-Signature)
  const rawSig = signatureV1Header || signatureAyurveezHeader || '';
  if (rawSig) {
    const scheme = signatureV1Header ? 'v1' : 'ayurveez';
    const expectedHex = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (timingSafeHexEqual(rawSig, expectedHex)) {
      return { valid: true, scheme };
    }
    return {
      valid: false,
      scheme,
      error: signatureV1Header
        ? 'Invalid X-Gateway-Signature signature.'
        : 'Invalid X-Ayurveez-Signature signature.',
    };
  }

  return {
    valid: false,
    scheme: 'none',
    error: 'Missing X-Gateway-Signature, X-Ayurveez-Signature, or X-Gateway-Signature-V2 header.',
  };
}
