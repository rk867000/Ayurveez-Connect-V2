import { Redis } from '@upstash/redis';

export interface YoupiDeliveryAddress {
  name?: string;
  phone?: string;
  addressLine?: string;
  landmark?: string;
  pincode?: string;
  city?: string;
  state?: string;
}

export interface YoupiCatalogCharge {
  label: string;
  amount?: number;
  amountPaise?: number;
  type?: string;
}

export interface YoupiSyncedCatalogItem {
  id: string;
  externalId?: string;
  name: string;
  description?: string;
  category: string;
  imageUrl?: string;
  amount: number;
  amountPaise: number;
  baseAmountPaise?: number;
  totalChargesPaise?: number;
  charges?: YoupiCatalogCharge[];
  stockQuantity?: number | null;
  durationMonths?: number | null;
  allowCod?: boolean;
  allowEmi?: boolean;
  emiInstallments?: number | null;
  active: boolean;
  outOfStock?: boolean;
  availabilityStatus?: string;
  updatedAtMs?: number;
}

export interface YoupiPaymentEvent {
  bookingId: string;
  ownerUid?: string;
  sessionId?: string;
  event?: string;
  deliveryId?: string;
  status: string;
  isPaid?: boolean;
  paymentId?: string;
  orderId?: string;
  orderNumber?: string;
  businessId?: string;
  businessName?: string;
  productId?: string;
  productName?: string;
  productCategory?: string;
  amount?: number;
  amountPaise?: number;
  originalAmountPaise?: number;
  baseAmountPaise?: number;
  totalChargesPaise?: number;
  chargesSummary?: string;
  currency?: string;
  method?: string;
  paymentMethod?: string;
  utr?: string;
  customerName?: string;
  customerEmail?: string;
  customerWhatsapp?: string;
  rejectionReason?: string;
  isEmi?: boolean;
  emiInstallmentNumber?: number;
  emiTotalInstallments?: number;
  emiDurationMonths?: number;
  emiAccessMonths?: number;
  emiTotalAmountPaise?: number;
  emiAccessUntil?: number | string;
  expectedDelivery?: string;
  fulfillmentStatus?: string;
  courierName?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  shippingSummary?: string;
  deliveryAddress?: YoupiDeliveryAddress;
  completedAt?: string | number;
  timestamp?: string | number;
  amountMismatch?: boolean;
  updatedAtMs: number;
}

export interface AmountLockRecord {
  bookingId: string;
  expiresAtMs: number;
}

export interface SyncedCatalogEnvelope {
  items: YoupiSyncedCatalogItem[];
  updatedAtMs: number;
  source?: string;
}

const AMOUNT_LOCK_TTL_SEC = 48 * 60 * 60; // 48 hours
const YOUPI_EVENT_TTL_SEC = 90 * 24 * 60 * 60; // 90 days
const WEBHOOK_DELIVERY_TTL_SEC = 7 * 24 * 60 * 60; // 7 days
const STOCK_DECREMENT_TTL_SEC = 180 * 24 * 60 * 60; // 180 days
const WELCOME_DEDUPE_TTL_SEC = 365 * 24 * 60 * 60; // 1 year
const YOUPI_EVENT_INDEX_KEY = 'avz:youpi:events:index';
const YOUPI_SYNCED_CATALOG_KEY = 'avz:youpi:catalog';

let cachedClient: Redis | null = null;

// Local dev-only fallback when Upstash env vars are not injected in AI Studio preview.
// On Vercel or NODE_ENV=production, Redis is strictly required and never falls back to memory.
const devAmountLocks = new Map<string, AmountLockRecord>();
const devYoupiEvents = new Map<string, YoupiPaymentEvent>();
const devWebhookDeliveries = new Map<string, number>();
const devStockDecrements = new Map<string, number>();
const devWelcomeKeys = new Set<string>();
let devSyncedCatalog: SyncedCatalogEnvelope | null = null;

function isServerlessOrProduction(): boolean {
  return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
}

export function isRedisConfigured(): boolean {
  return Boolean(
    (process.env.UPSTASH_REDIS_REST_URL || '').trim() &&
      (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()
  );
}

function getRedisClient(): Redis | null {
  if (!isRedisConfigured()) return null;
  if (!cachedClient) {
    cachedClient = new Redis({
      url: (process.env.UPSTASH_REDIS_REST_URL || '').trim(),
      token: (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim(),
    });
  }
  return cachedClient;
}

function ensureStoreAvailable(): Redis | null {
  const redis = getRedisClient();
  if (redis) return redis;
  if (isServerlessOrProduction()) {
    throw new Error(
      'Persistent Redis storage is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in environment variables.'
    );
  }
  return null;
}

function finalAmountLockKey(amountPaise: number): string {
  return `avz:finalamt:${amountPaise}`;
}

function youpiEventKey(bookingId: string): string {
  return `avz:youpi:event:${bookingId}`;
}

function webhookDeliveryKey(deliveryId: string): string {
  return `avz:youpi:delivery:${deliveryId}`;
}

function welcomeKey(dedupeKey: string): string {
  return `avz:welcome:${dedupeKey}`;
}

/**
 * Returns the set of final payable amounts (in integer paise) currently locked
 * across all active orders within [minAmountPaise, maxAmountPaise].
 */
export async function getActiveFinalAmountSet(
  minAmountPaise: number,
  maxAmountPaise: number
): Promise<Set<number>> {
  const redis = ensureStoreAvailable();
  const active = new Set<number>();
  const start = Math.max(1, Math.floor(minAmountPaise));
  const end = Math.max(start, Math.floor(maxAmountPaise));
  if (end - start > 200) {
    throw new Error('Amount lock range is too large.');
  }

  if (redis) {
    const keys: string[] = [];
    for (let amt = start; amt <= end; amt++) {
      keys.push(finalAmountLockKey(amt));
    }
    const values = await redis.mget<(AmountLockRecord | string | null)[]>(...keys);
    const nowMs = Date.now();
    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      if (!val) continue;
      const parsed =
        typeof val === 'string'
          ? (JSON.parse(val) as Partial<AmountLockRecord>)
          : (val as Partial<AmountLockRecord>);
      if (typeof parsed.expiresAtMs !== 'number' || parsed.expiresAtMs > nowMs) {
        active.add(start + i);
      }
    }
    return active;
  }

  const nowMs = Date.now();
  for (let amt = start; amt <= end; amt++) {
    const key = finalAmountLockKey(amt);
    const entry = devAmountLocks.get(key);
    if (!entry) continue;
    if (entry.expiresAtMs <= nowMs) {
      devAmountLocks.delete(key);
    } else {
      active.add(amt);
    }
  }
  return active;
}

/**
 * Atomically reserves a unique FINAL payable amount (in integer paise) for 48 hours
 * using SET NX EX so concurrent orders never share the same final payable amount.
 */
export async function acquireFinalAmountLock(
  amountPaise: number,
  bookingId: string,
  expiresAtMs: number
): Promise<boolean> {
  const redis = ensureStoreAvailable();
  const safeAmt = Math.floor(amountPaise);
  const key = finalAmountLockKey(safeAmt);
  const record: AmountLockRecord = { bookingId, expiresAtMs };

  if (redis) {
    const result = await redis.set(key, record, {
      nx: true,
      ex: AMOUNT_LOCK_TTL_SEC,
    });
    return result === 'OK';
  }

  const existing = devAmountLocks.get(key);
  if (existing && existing.expiresAtMs > Date.now()) {
    return false;
  }
  devAmountLocks.set(key, record);
  return true;
}

export async function saveYoupiEvent(event: YoupiPaymentEvent): Promise<void> {
  const redis = ensureStoreAvailable();
  const key = youpiEventKey(event.bookingId);
  if (redis) {
    await redis.set(key, event, { ex: YOUPI_EVENT_TTL_SEC });
    await redis.zadd(YOUPI_EVENT_INDEX_KEY, {
      score: event.updatedAtMs || Date.now(),
      member: event.bookingId,
    });
    return;
  }
  devYoupiEvents.set(key, event);
}

export async function listYoupiEvents(limitCount = 100): Promise<YoupiPaymentEvent[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.round(limitCount)));
  const redis = ensureStoreAvailable();
  if (redis) {
    const ids = await redis.zrange<string[]>(YOUPI_EVENT_INDEX_KEY, 0, safeLimit - 1, {
      rev: true,
    });
    if (!ids || ids.length === 0) return [];
    const keys = ids.map((id) => youpiEventKey(id));
    const values = await redis.mget<(YoupiPaymentEvent | string | null)[]>(...keys);
    const out: YoupiPaymentEvent[] = [];
    for (const val of values) {
      if (!val) continue;
      if (typeof val === 'string') {
        try {
          out.push(JSON.parse(val) as YoupiPaymentEvent);
        } catch {
          // ignore malformed entry
        }
      } else {
        out.push(val);
      }
    }
    return out.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  }
  return Array.from(devYoupiEvents.values())
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
    .slice(0, safeLimit);
}

export async function getYoupiEvent(bookingId: string): Promise<YoupiPaymentEvent | null> {
  const redis = ensureStoreAvailable();
  const key = youpiEventKey(bookingId);
  if (redis) {
    const val = await redis.get<YoupiPaymentEvent | string | null>(key);
    if (!val) return null;
    if (typeof val === 'string') {
      try {
        return JSON.parse(val) as YoupiPaymentEvent;
      } catch {
        return null;
      }
    }
    return val;
  }
  return devYoupiEvents.get(key) || null;
}

/**
 * Atomically claims a YouPI webhook delivery ID for 7 days to guarantee idempotency.
 * Returns true if this is the first time processing this delivery ID, false if duplicate.
 */
export async function claimWebhookDelivery(deliveryId: string): Promise<boolean> {
  const cleanId = deliveryId.trim().slice(0, 128);
  if (!cleanId) return true;
  const redis = ensureStoreAvailable();
  const key = webhookDeliveryKey(cleanId);
  if (redis) {
    const result = await redis.set(key, '1', {
      nx: true,
      ex: WEBHOOK_DELIVERY_TTL_SEC,
    });
    return result === 'OK';
  }
  const nowMs = Date.now();
  const existingExp = devWebhookDeliveries.get(key);
  if (existingExp && existingExp > nowMs) return false;
  devWebhookDeliveries.set(key, nowMs + WEBHOOK_DELIVERY_TTL_SEC * 1000);
  return true;
}

export async function releaseWebhookDelivery(deliveryId: string): Promise<void> {
  const cleanId = deliveryId.trim().slice(0, 128);
  if (!cleanId) return;
  const redis = ensureStoreAvailable();
  const key = webhookDeliveryKey(cleanId);
  if (redis) {
    await redis.del(key);
    return;
  }
  devWebhookDeliveries.delete(key);
}

export async function hasWelcomeEmailBeenSent(dedupeKey: string): Promise<boolean> {
  const redis = getRedisClient();
  const key = welcomeKey(dedupeKey);
  if (redis) {
    const val = await redis.get(key);
    return Boolean(val);
  }
  return devWelcomeKeys.has(key);
}

export async function markWelcomeEmailSent(dedupeKey: string): Promise<void> {
  const redis = getRedisClient();
  const key = welcomeKey(dedupeKey);
  if (redis) {
    await redis.set(key, '1', { ex: WELCOME_DEDUPE_TTL_SEC });
    return;
  }
  devWelcomeKeys.add(key);
}

function stockDecrementKey(orderId: string): string {
  return `avz:youpi:stockdec:${orderId}`;
}

export async function saveSyncedCatalog(
  items: YoupiSyncedCatalogItem[],
  source = 'webhook'
): Promise<SyncedCatalogEnvelope> {
  const redis = ensureStoreAvailable();
  const envelope: SyncedCatalogEnvelope = {
    items,
    updatedAtMs: Date.now(),
    source,
  };
  if (redis) {
    await redis.set(YOUPI_SYNCED_CATALOG_KEY, envelope);
    return envelope;
  }
  devSyncedCatalog = envelope;
  return envelope;
}

export async function getSyncedCatalog(): Promise<SyncedCatalogEnvelope> {
  const redis = ensureStoreAvailable();
  if (redis) {
    const val = await redis.get<SyncedCatalogEnvelope | string | null>(YOUPI_SYNCED_CATALOG_KEY);
    if (!val) return { items: [], updatedAtMs: 0 };
    if (typeof val === 'string') {
      try {
        const parsed = JSON.parse(val) as Partial<SyncedCatalogEnvelope>;
        return {
          items: Array.isArray(parsed.items) ? parsed.items : [],
          updatedAtMs: Number(parsed.updatedAtMs) || 0,
          source: parsed.source,
        };
      } catch {
        return { items: [], updatedAtMs: 0 };
      }
    }
    return {
      items: Array.isArray(val.items) ? val.items : [],
      updatedAtMs: Number(val.updatedAtMs) || 0,
      source: val.source,
    };
  }
  return devSyncedCatalog || { items: [], updatedAtMs: 0 };
}

/**
 * Atomically claims a stock decrement lock for an orderId so stock is decremented
 * strictly ONCE per order even if webhooks are retried.
 */
export async function claimStockDecrement(orderId: string): Promise<boolean> {
  const cleanId = orderId.trim().slice(0, 128);
  if (!cleanId) return false;
  const redis = ensureStoreAvailable();
  const key = stockDecrementKey(cleanId);
  if (redis) {
    const result = await redis.set(key, '1', {
      nx: true,
      ex: STOCK_DECREMENT_TTL_SEC,
    });
    return result === 'OK';
  }
  const nowMs = Date.now();
  const exp = devStockDecrements.get(key);
  if (exp && exp > nowMs) return false;
  devStockDecrements.set(key, nowMs + STOCK_DECREMENT_TTL_SEC * 1000);
  return true;
}

export async function decrementSyncedProductStock(
  productIdOrExternalId: string,
  orderId: string,
  qty = 1
): Promise<{ decremented: boolean; newStock?: number | null }> {
  const cleanPid = productIdOrExternalId.trim();
  const cleanOid = orderId.trim();
  if (!cleanPid || !cleanOid) return { decremented: false };
  const amount = Math.max(1, Math.floor(Number(qty) || 1));

  const claimed = await claimStockDecrement(cleanOid);
  if (!claimed) return { decremented: false };

  const current = await getSyncedCatalog();
  if (!current.items.length) return { decremented: false };

  let matched = false;
  let newStock: number | null = null;
  const nextItems = current.items.map((item) => {
    if (item.id === cleanPid || (item.externalId && item.externalId === cleanPid)) {
      if (typeof item.stockQuantity === 'number' && Number.isFinite(item.stockQuantity)) {
        matched = true;
        const updatedQty = Math.max(0, Math.floor(item.stockQuantity) - amount);
        newStock = updatedQty;
        const isOos = updatedQty === 0;
        return {
          ...item,
          stockQuantity: updatedQty,
          outOfStock: isOos ? true : item.outOfStock,
          availabilityStatus: isOos ? 'OUT_OF_STOCK' : item.availabilityStatus || 'IN_STOCK',
          updatedAtMs: Date.now(),
        };
      }
    }
    return item;
  });

  if (!matched) return { decremented: false };
  await saveSyncedCatalog(nextItems, 'stock_decrement');
  return { decremented: true, newStock };
}
