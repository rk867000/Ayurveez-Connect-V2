import crypto from 'crypto';
import { getAiSuggestion } from './aiSuggest.ts';
import { sendPaymentStatusEmail, sendPrescriptionEmail, sendWelcomeEmail } from './email.ts';
import {
  fetchPublicFirestoreDoc,
  isDecodedAdmin,
  listPublicFirestoreCollection,
  parseFirestoreBool,
  parseFirestoreNumber,
  parseFirestoreString,
  verifyBearerToken,
} from './firebaseAuth.ts';
import {
  enforceMethod,
  getBookingIdParam,
  getHeader,
  parseJsonBody,
  readRawBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './http.ts';
import {
  AMOUNT_LOCK_TTL_MS,
  AYURVEEZ_PAYEE_NAME,
  AYURVEEZ_UPI_ID,
  DEFAULT_PLATFORM_FEE_PCT,
  MIN_LEAD_TIME_MS,
  getAyurveezPayEnvConfig,
  getPublicSiteUrl,
  getYoupiConfig,
  isQuoteSecretConfigured,
  makeBookingId,
  parseIstSlotEpochMs,
  signGatewaySyncPayload,
  signQuotePayload,
  validateHttpUrlServer,
  validateSafeExternalUrl,
  verifyQuoteToken,
  verifyYoupiWebhookSignature,
} from './payments.ts';
import {
  acquireFinalAmountLock,
  claimWebhookDelivery,
  decrementSyncedProductStock,
  getActiveFinalAmountSet,
  getSyncedCatalog,
  getYoupiEvent,
  isRedisConfigured,
  listYoupiEvents,
  releaseWebhookDelivery,
  saveSyncedCatalog,
  saveYoupiEvent,
  type YoupiCatalogCharge,
  type YoupiDeliveryAddress,
  type YoupiPaymentEvent,
  type YoupiSyncedCatalogItem,
} from './redis.ts';

export async function handleYoupiStatus(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['GET'])) return;
  const cfg = getYoupiConfig();
  sendJson(res, 200, {
    configured: cfg.configured,
    webhookConfigured: Boolean(cfg.webhookSecret),
    redisConfigured: isRedisConfigured(),
    quoteSecretConfigured: isQuoteSecretConfigured(),
    gatewayHost: cfg.configured ? cfg.host : '',
  });
}

export async function handleYoupiCreatePayment(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      sendJson(res, 401, { error: 'Please sign in before starting YouPI checkout.' });
      return;
    }

    const cfg = getYoupiConfig();
    if (!cfg.configured) {
      sendJson(res, 503, {
        configured: false,
        error:
          'YouPI-PG gateway is not configured on the server yet. Add YOUPI_BASE_URL, YOUPI_MERCHANT_ID, and YOUPI_MERCHANT_KEY in server environment secrets, or pay using UPI / Bank Transfer.',
      });
      return;
    }

    if (!isQuoteSecretConfigured()) {
      sendJson(res, 503, {
        error: 'PAYMENT_QUOTE_SECRET is not configured on the server.',
      });
      return;
    }

    const body = await parseJsonBody(req);
    const quoteToken = typeof body.quoteToken === 'string' ? body.quoteToken : '';
    const quote = verifyQuoteToken(quoteToken);
    if (!quote) {
      sendJson(res, 400, { error: 'Invalid or tampered payment quote signature.' });
      return;
    }
    if (quote.uid !== decoded.uid) {
      sendJson(res, 403, { error: 'Payment quote does not belong to this account.' });
      return;
    }
    if (typeof quote.expiresAtMs !== 'number' || quote.expiresAtMs <= Date.now()) {
      sendJson(res, 410, { error: 'Payment quote expired. Please restart booking.' });
      return;
    }

    const bookingId = String(quote.bookingId || '');
    const amountPaise = Math.round(Number(quote.amountPaise));
    if (!bookingId || !Number.isInteger(amountPaise) || amountPaise <= 0) {
      sendJson(res, 400, { error: 'Invalid quote booking ID or amount.' });
      return;
    }

    const customerName =
      typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : 'Patient';
    const customerEmail =
      typeof body.customerEmail === 'string'
        ? body.customerEmail.trim().toLowerCase().slice(0, 200)
        : String(decoded.email || '').trim().toLowerCase();
    const customerPhone =
      typeof body.customerPhone === 'string'
        ? body.customerPhone.replace(/\D/g, '').slice(-10)
        : '';
    const redirectUrl = `${getPublicSiteUrl()}/`;

    // Official documented YouPI-PG create-payment endpoint with server-side merchant headers and Idempotency-Key.
    // Note: never send browser-supplied amount — only server-verified quote amountPaise is sent.
    const upstreamRes = await fetch(`${cfg.baseUrl}/api/v1/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Merchant-Id': cfg.merchantId,
        'X-Merchant-Key': cfg.merchantKey,
        'Idempotency-Key': bookingId,
      },
      body: JSON.stringify({
        orderId: bookingId,
        amount: amountPaise,
        currency: 'INR',
        customer: {
          name: customerName,
          email: customerEmail,
          phone: customerPhone,
        },
        redirectUrl,
        metadata: {
          bookingId,
          doctorId: String(quote.doctorId || ''),
          date: String(quote.date || ''),
          slot: String(quote.slot || ''),
        },
      }),
    });

    const upstreamData = (await upstreamRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!upstreamRes.ok) {
      const msg =
        (typeof upstreamData.error === 'string' && upstreamData.error) ||
        (typeof upstreamData.message === 'string' && upstreamData.message) ||
        `YouPI-PG rejected session creation (${upstreamRes.status}).`;
      sendJson(res, 502, { error: msg });
      return;
    }

    const rawCheckout =
      (typeof upstreamData.checkoutUrl === 'string' && upstreamData.checkoutUrl) ||
      (typeof upstreamData.paymentUrl === 'string' && upstreamData.paymentUrl) ||
      (typeof upstreamData.redirectUrl === 'string' && upstreamData.redirectUrl) ||
      (upstreamData.data &&
      typeof upstreamData.data === 'object' &&
      typeof (upstreamData.data as Record<string, unknown>).checkoutUrl === 'string'
        ? String((upstreamData.data as Record<string, unknown>).checkoutUrl)
        : '');

    let safeCheckoutUrl = '';
    if (rawCheckout) {
      try {
        const parsedUrl = new URL(rawCheckout);
        if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
          safeCheckoutUrl = rawCheckout;
        }
      } catch {
        safeCheckoutUrl = '';
      }
    }

    const sessionId =
      (typeof upstreamData.paymentId === 'string' && upstreamData.paymentId) ||
      (typeof upstreamData.sessionId === 'string' && upstreamData.sessionId) ||
      (typeof upstreamData.id === 'string' && upstreamData.id) ||
      '';

    await saveYoupiEvent({
      bookingId,
      ownerUid: decoded.uid,
      sessionId,
      status: 'PENDING',
      amountPaise,
      updatedAtMs: Date.now(),
    });

    sendJson(res, 200, {
      configured: true,
      bookingId,
      sessionId,
      checkoutUrl: safeCheckoutUrl,
      amountPaise,
      status: 'PENDING',
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to reach YouPI-PG gateway.';
    console.error('[youpi] create-payment failed:', message);
    const status = message.includes('Redis') || message.includes('PAYMENT_QUOTE_SECRET') ? 503 : 502;
    sendJson(res, status, { error: message });
  }
}

const VALID_FULFILLMENT_STATUSES = new Set([
  'PLACED',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

function asCleanStr(val: unknown, maxLen = 200): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed ? trimmed : undefined;
}

function asFiniteNum(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function normalizeCharges(raw: unknown): YoupiCatalogCharge[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: YoupiCatalogCharge[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const label = asCleanStr(obj.label || obj.name, 80);
    if (!label) continue;
    out.push({
      label,
      amount: asFiniteNum(obj.amount),
      amountPaise: asFiniteNum(obj.amountPaise),
      type: asCleanStr(obj.type, 40),
    });
  }
  return out;
}

function normalizeSyncedCatalogItem(raw: unknown): YoupiSyncedCatalogItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = asCleanStr(obj.id || obj.productId, 120);
  const name = asCleanStr(obj.name || obj.title, 200);
  if (!id || !name) return null;

  const rawPaise = asFiniteNum(obj.amountPaise);
  const rawRupees = asFiniteNum(obj.amount ?? obj.priceInr);
  const amountPaise =
    rawPaise !== undefined
      ? Math.max(0, Math.round(rawPaise))
      : rawRupees !== undefined
        ? Math.max(0, Math.round(rawRupees * 100))
        : 0;
  const amount =
    rawRupees !== undefined ? Number(rawRupees.toFixed(2)) : Number((amountPaise / 100).toFixed(2));
  const stockRaw = obj.stockQuantity;
  const stockQuantity =
    stockRaw === null || stockRaw === undefined || stockRaw === ''
      ? null
      : Number.isFinite(Number(stockRaw))
        ? Math.max(0, Math.floor(Number(stockRaw)))
        : null;
  const category = (asCleanStr(obj.category, 40) || 'physical').toLowerCase();
  const availabilityRaw = asCleanStr(obj.availabilityStatus, 40)?.toUpperCase();
  const active = obj.active === false ? false : true;
  const outOfStock =
    obj.outOfStock === true ||
    !active ||
    availabilityRaw === 'OUT_OF_STOCK' ||
    (stockQuantity !== null && stockQuantity <= 0);

  return {
    id,
    externalId: asCleanStr(obj.externalId, 120),
    name,
    description: asCleanStr(obj.description, 500),
    category,
    imageUrl: validateHttpUrlServer(obj.imageUrl) || undefined,
    amount,
    amountPaise,
    baseAmountPaise: asFiniteNum(obj.baseAmountPaise),
    totalChargesPaise: asFiniteNum(obj.totalChargesPaise),
    charges: normalizeCharges(obj.charges),
    stockQuantity,
    durationMonths: asFiniteNum(obj.durationMonths) ?? null,
    allowCod: category === 'physical' ? Boolean(obj.allowCod) : false,
    allowEmi: category !== 'physical' ? Boolean(obj.allowEmi) : false,
    emiInstallments: asFiniteNum(obj.emiInstallments) ?? null,
    active,
    outOfStock,
    availabilityStatus: outOfStock ? 'OUT_OF_STOCK' : availabilityRaw || 'IN_STOCK',
    updatedAtMs: Date.now(),
  };
}

function normalizeDeliveryAddress(raw: unknown): YoupiDeliveryAddress | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const addr: YoupiDeliveryAddress = {
    name: asCleanStr(obj.name, 120),
    phone: asCleanStr(obj.phone, 30),
    addressLine: asCleanStr(obj.addressLine || obj.address, 300),
    landmark: asCleanStr(obj.landmark, 160),
    pincode: asCleanStr(obj.pincode, 16),
    city: asCleanStr(obj.city, 80),
    state: asCleanStr(obj.state, 80),
  };
  if (Object.values(addr).some(Boolean)) return addr;
  return undefined;
}

export async function handleYoupiWebhook(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;

  const envCfg = getAyurveezPayEnvConfig();
  if (!envCfg.webhookSecret) {
    sendJson(res, 503, { error: 'YOUPI_WEBHOOK_SECRET is not configured on the server.' });
    return;
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Invalid request payload.';
    sendJson(res, 413, { error: msg });
    return;
  }

  const verification = verifyYoupiWebhookSignature({
    rawBody,
    webhookSecret: envCfg.webhookSecret,
    timestampHeader: getHeader(req, 'x-gateway-timestamp'),
    signatureV2Header: getHeader(req, 'x-gateway-signature-v2'),
    signatureV1Header: getHeader(req, 'x-gateway-signature'),
    signatureAyurveezHeader: getHeader(req, 'x-ayurveez-signature'),
  });

  if (!verification.valid) {
    sendJson(res, 401, { error: verification.error || 'Invalid webhook signature.' });
    return;
  }

  let payload: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(rawBody.toString('utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      payload = parsed as Record<string, unknown>;
    }
  } catch {
    sendJson(res, 400, { error: 'Malformed webhook JSON payload.' });
    return;
  }

  const deliveryId = getHeader(req, 'x-gateway-delivery-id') || asCleanStr(payload.deliveryId, 128) || '';
  const eventName = (getHeader(req, 'x-gateway-event') || String(payload.event || ''))
    .trim()
    .toUpperCase()
    .slice(0, 60);

  if (eventName === 'SYNC.PING' || eventName === 'SYNC_PING' || eventName === 'PING') {
    sendJson(res, 200, {
      received: true,
      pong: true,
      businessSlug: 'ayurveez-connect',
      signatureScheme: verification.scheme,
    });
    return;
  }

  let claimedDelivery = false;
  try {
    if (deliveryId) {
      claimedDelivery = await claimWebhookDelivery(deliveryId);
      if (!claimedDelivery) {
        sendJson(res, 200, {
          received: true,
          duplicate: true,
          deliveryId,
        });
        return;
      }
    }

    const dataObj =
      payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
        ? (payload.data as Record<string, unknown>)
        : {};
    const merged: Record<string, unknown> = { ...dataObj, ...payload };

    // 1. WEBHOOK_TEST — store in live webhook feed for admin verification
    if (eventName === 'WEBHOOK_TEST') {
      const testKey = `WEBHOOK_TEST_${Date.now()}`;
      await saveYoupiEvent({
        bookingId: testKey,
        orderId: testKey,
        event: 'WEBHOOK_TEST',
        deliveryId: deliveryId || undefined,
        status: 'TEST_OK',
        businessId: asCleanStr(merged.businessId, 100),
        businessName: asCleanStr(merged.businessName, 120) || 'Ayurveez Connect',
        timestamp: merged.timestamp as string | number | undefined,
        updatedAtMs: Date.now(),
      });
      sendJson(res, 200, { received: true, event: 'WEBHOOK_TEST' });
      return;
    }

    // 2. CATALOG_UPDATED — replace synced catalog list atomically
    if (eventName === 'CATALOG_UPDATED') {
      const rawItems =
        (Array.isArray(payload.items) && payload.items) ||
        (Array.isArray(payload.products) && payload.products) ||
        (Array.isArray(dataObj.items) && dataObj.items) ||
        (Array.isArray(dataObj.products) && dataObj.products) ||
        [];
      const normalized = rawItems
        .map((item) => normalizeSyncedCatalogItem(item))
        .filter((item): item is YoupiSyncedCatalogItem => Boolean(item));
      await saveSyncedCatalog(normalized, 'webhook');
      await saveYoupiEvent({
        bookingId: `CATALOG_SYNC_${Date.now()}`,
        event: 'CATALOG_UPDATED',
        deliveryId: deliveryId || undefined,
        status: `SYNCED_${normalized.length}_ITEMS`,
        businessName: asCleanStr(merged.businessName, 120) || 'Ayurveez Connect',
        updatedAtMs: Date.now(),
      });
      sendJson(res, 200, { received: true, event: 'CATALOG_UPDATED', count: normalized.length });
      return;
    }

    // 3. Payment & Order & Fulfillment Events
    const rawOrderKey = String(
      merged.orderId || merged.bookingId || merged.orderNumber || merged.paymentId || ''
    )
      .trim()
      .slice(0, 80);

    const safeOrderKey = /^[a-zA-Z0-9_-]{1,80}$/.test(rawOrderKey)
      ? rawOrderKey
      : `EVENT_${Date.now()}`;

    const prev = await getYoupiEvent(safeOrderKey);
    const methodRaw = asCleanStr(merged.method || merged.paymentMethod, 40)?.toUpperCase();
    const incomingStatus = String(merged.status || eventName || 'UNKNOWN')
      .trim()
      .toUpperCase()
      .slice(0, 40);
    const isFulfillmentOnly =
      eventName === 'FULFILLMENT_UPDATED' || eventName === 'ORDER_SHIPPED';

    const rawAmountPaise = asFiniteNum(merged.amountPaise);
    const rawAmountField = asFiniteNum(merged.amount);
    const amountPaise =
      rawAmountPaise !== undefined
        ? Math.round(rawAmountPaise)
        : rawAmountField !== undefined && rawAmountField >= 100 && Number.isInteger(rawAmountField) && !merged.currency
          ? Math.round(rawAmountField)
          : undefined;
    const amount =
      rawAmountField !== undefined
        ? Number(rawAmountField.toFixed(2))
        : amountPaise !== undefined
          ? Number((amountPaise / 100).toFixed(2))
          : prev?.amount;

    const amountMismatch =
      !isFulfillmentOnly &&
      prev?.amountPaise !== undefined &&
      amountPaise !== undefined &&
      prev.amountPaise !== amountPaise;

    // Strict payment confirmation rule: ONLY server-verified SUCCESS and non-COD marks isPaid=true.
    // Fulfillment/shipping updates NEVER overwrite payment status or isPaid.
    let nextStatus = prev?.status || incomingStatus;
    let nextIsPaid = Boolean(prev?.isPaid);
    if (!isFulfillmentOnly) {
      nextStatus = amountMismatch ? 'MANUAL_REVIEW' : incomingStatus;
      if (eventName === 'SUCCESS' && methodRaw !== 'COD' && !amountMismatch) {
        nextIsPaid = true;
      } else if (
        eventName === 'REFUNDED' ||
        eventName === 'FAILED' ||
        eventName === 'REJECTED' ||
        eventName === 'CANCELLED' ||
        eventName === 'EXPIRED'
      ) {
        nextIsPaid = false;
      }
    }

    const rawFulfillment = asCleanStr(merged.fulfillmentStatus, 40)?.toUpperCase();
    const fulfillmentStatus =
      eventName === 'ORDER_SHIPPED'
        ? 'SHIPPED'
        : rawFulfillment && VALID_FULFILLMENT_STATUSES.has(rawFulfillment)
          ? rawFulfillment
          : prev?.fulfillmentStatus;

    const safeTrackingUrl =
      merged.trackingUrl !== undefined
        ? validateHttpUrlServer(merged.trackingUrl) || prev?.trackingUrl
        : prev?.trackingUrl;

    const deliveryAddress =
      normalizeDeliveryAddress(merged.deliveryAddress) || prev?.deliveryAddress;

    const record: YoupiPaymentEvent = {
      bookingId: safeOrderKey,
      ownerUid: prev?.ownerUid,
      sessionId: prev?.sessionId,
      event: eventName || prev?.event,
      deliveryId: deliveryId || prev?.deliveryId,
      status: nextStatus,
      isPaid: nextIsPaid,
      paymentId: asCleanStr(merged.paymentId, 120) || prev?.paymentId,
      orderId: asCleanStr(merged.orderId, 120) || prev?.orderId || safeOrderKey,
      orderNumber: asCleanStr(merged.orderNumber, 80) || prev?.orderNumber,
      businessId: asCleanStr(merged.businessId, 120) || prev?.businessId,
      businessName: asCleanStr(merged.businessName, 120) || prev?.businessName,
      productId: asCleanStr(merged.productId, 120) || prev?.productId,
      productName: asCleanStr(merged.productName, 200) || prev?.productName,
      productCategory: asCleanStr(merged.productCategory, 60) || prev?.productCategory,
      amount,
      amountPaise: amountPaise ?? prev?.amountPaise,
      originalAmountPaise: asFiniteNum(merged.originalAmountPaise) ?? prev?.originalAmountPaise,
      baseAmountPaise: asFiniteNum(merged.baseAmountPaise) ?? prev?.baseAmountPaise,
      totalChargesPaise: asFiniteNum(merged.totalChargesPaise) ?? prev?.totalChargesPaise,
      chargesSummary: asCleanStr(merged.chargesSummary, 300) || prev?.chargesSummary,
      currency: asCleanStr(merged.currency, 10) || prev?.currency || 'INR',
      method: methodRaw || prev?.method,
      paymentMethod: asCleanStr(merged.paymentMethod, 60) || prev?.paymentMethod || methodRaw,
      utr: asCleanStr(merged.utr, 60) || prev?.utr,
      customerName: asCleanStr(merged.customerName, 120) || prev?.customerName,
      customerEmail: asCleanStr(merged.customerEmail, 200) || prev?.customerEmail,
      customerWhatsapp:
        asCleanStr(merged.customerWhatsapp || merged.customerPhone, 30) || prev?.customerWhatsapp,
      rejectionReason: asCleanStr(merged.rejectionReason, 300) || prev?.rejectionReason,
      isEmi: typeof merged.isEmi === 'boolean' ? merged.isEmi : prev?.isEmi,
      emiInstallmentNumber:
        asFiniteNum(merged.emiInstallmentNumber) ?? prev?.emiInstallmentNumber,
      emiTotalInstallments:
        asFiniteNum(merged.emiTotalInstallments) ?? prev?.emiTotalInstallments,
      emiDurationMonths: asFiniteNum(merged.emiDurationMonths) ?? prev?.emiDurationMonths,
      emiAccessMonths: asFiniteNum(merged.emiAccessMonths) ?? prev?.emiAccessMonths,
      emiTotalAmountPaise:
        asFiniteNum(merged.emiTotalAmountPaise) ?? prev?.emiTotalAmountPaise,
      emiAccessUntil:
        (merged.emiAccessUntil as number | string | undefined) ?? prev?.emiAccessUntil,
      expectedDelivery: asCleanStr(merged.expectedDelivery, 120) || prev?.expectedDelivery,
      fulfillmentStatus,
      courierName: asCleanStr(merged.courierName, 120) || prev?.courierName,
      trackingNumber: asCleanStr(merged.trackingNumber, 120) || prev?.trackingNumber,
      trackingUrl: safeTrackingUrl,
      shippingSummary: asCleanStr(merged.shippingSummary, 300) || prev?.shippingSummary,
      deliveryAddress,
      completedAt: (merged.completedAt as string | number | undefined) ?? prev?.completedAt,
      timestamp: (merged.timestamp as string | number | undefined) ?? prev?.timestamp,
      amountMismatch: amountMismatch || prev?.amountMismatch || false,
      updatedAtMs: Date.now(),
    };

    await saveYoupiEvent(record);

    // Safe one-time stock decrement per orderId on SUCCESS or physical COD
    const shouldDecrementStock =
      Boolean(record.productId) &&
      Boolean(record.orderId) &&
      (eventName === 'SUCCESS' ||
        (eventName === 'PAYMENT_VERIFICATION_PENDING' && methodRaw === 'COD'));
    if (shouldDecrementStock && record.productId && record.orderId) {
      const qty = asFiniteNum(merged.quantity) ?? 1;
      await decrementSyncedProductStock(record.productId, record.orderId, qty).catch(() => undefined);
    }

    sendJson(res, 200, { received: true });
  } catch (error: unknown) {
    if (claimedDelivery && deliveryId) {
      await releaseWebhookDelivery(deliveryId).catch(() => undefined);
    }
    const message =
      error instanceof Error ? error.message : 'Unable to persist webhook event.';
    console.error('[youpi] webhook failed:', message);
    sendJson(res, 503, { error: message });
  }
}

export async function handleYoupiGetPayment(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['GET'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      sendJson(res, 401, { error: 'Authentication required.' });
      return;
    }

    const bookingId = getBookingIdParam(req);
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(bookingId)) {
      sendJson(res, 400, { error: 'Invalid booking ID.' });
      return;
    }

    const entry = await getYoupiEvent(bookingId);
    if (!entry) {
      sendJson(res, 200, { found: false, bookingId, status: 'UNKNOWN' });
      return;
    }
    if (entry.ownerUid && entry.ownerUid !== decoded.uid && !isDecodedAdmin(decoded)) {
      sendJson(res, 403, { error: 'Not authorized to view this payment session.' });
      return;
    }
    sendJson(res, 200, {
      found: true,
      ...entry,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to read payment status.';
    sendJson(res, 503, { error: message });
  }
}

export async function handleYoupiListEvents(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['GET'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!isDecodedAdmin(decoded)) {
      sendJson(res, 403, { error: 'Only the Ayurveez Connect administrator can view gateway transactions.' });
      return;
    }
    const cfg = getYoupiConfig();
    const envCfg = getAyurveezPayEnvConfig();
    const syncUrlRaw = envCfg.syncUrl || (process.env.AYURVEEZ_PG_SYNC_WEBHOOK_URL || '').trim();
    const syncSecret = envCfg.webhookSecret || (process.env.AYURVEEZ_PG_SYNC_SECRET || '').trim();
    let syncConfigured = false;
    let syncHost = '';
    if (syncUrlRaw && syncSecret) {
      const checked = validateSafeExternalUrl(syncUrlRaw);
      if (checked.ok) {
        syncConfigured = true;
        syncHost = checked.url.host;
      }
    }

    const events = await listYoupiEvents(150);
    sendJson(res, 200, {
      events,
      redisConfigured: isRedisConfigured(),
      secretConfigured: envCfg.secretConfigured,
      webhookConfigured: envCfg.secretConfigured,
      gatewayConfigured: cfg.configured || envCfg.secretConfigured,
      gatewayUrl: envCfg.gatewayUrl,
      gatewayHost: cfg.configured ? cfg.host : new URL(envCfg.gatewayUrl).host,
      syncConfigured,
      syncUrl: envCfg.syncUrl,
      syncHost,
      publicWebhookUrl: envCfg.webhookUrl || `${getPublicSiteUrl()}/api/youpi/webhook`,
      webhookUrl: envCfg.webhookUrl,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to load gateway transactions.';
    sendJson(res, 503, { error: message });
  }
}

async function callAyurveezPaySync(
  body: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: Record<string, unknown>; error?: string }> {
  const envCfg = getAyurveezPayEnvConfig();
  if (!envCfg.webhookSecret) {
    return {
      ok: false,
      status: 503,
      data: {},
      error: 'YOUPI_WEBHOOK_SECRET is not configured on the server.',
    };
  }
  const checked = validateSafeExternalUrl(envCfg.syncUrl);
  if (!checked.ok) {
    return {
      ok: false,
      status: 400,
      data: {},
      error: `Invalid YOUPI_SYNC_URL: ${checked.error}`,
    };
  }
  const payloadStr = JSON.stringify(body);
  const timestamp = String(Date.now());
  const signed = signGatewaySyncPayload(payloadStr, envCfg.webhookSecret, timestamp);

  const upstream = await fetch(checked.url.toString(), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: {
      'Content-Type': 'application/json',
      'X-Gateway-Signature': signed.signature,
      'X-Gateway-Timestamp': signed.timestamp,
    },
    body: payloadStr,
  });

  const data = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
  if (!upstream.ok) {
    return {
      ok: false,
      status: upstream.status,
      data,
      error:
        asCleanStr(data.error || data.message, 200) ||
        `AYURVEEZ PAY sync returned HTTP ${upstream.status}.`,
    };
  }
  return { ok: true, status: upstream.status, data };
}

/**
 * Public read-only merchant catalog export for AYURVEEZ PAY (`GET /api/youpi/catalog`).
 * Reads active catalog products and approved doctor consultations from Firestore public REST.
 */
export async function handleYoupiCatalogExport(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['GET'])) return;
  try {
    const [catalogDocs, doctorDocs, syncedEnvelope] = await Promise.all([
      listPublicFirestoreCollection('catalog_products', 100),
      listPublicFirestoreCollection('doctors', 100),
      getSyncedCatalog().catch(() => ({ items: [] as YoupiSyncedCatalogItem[], updatedAtMs: 0 })),
    ]);

    const items: Array<Record<string, unknown>> = [];
    const seenIds = new Set<string>();

    for (const doc of catalogDocs) {
      const f = doc.fields;
      const active = parseFirestoreBool(f.active);
      if (active === false) continue;
      const id = parseFirestoreString(f.productId) || doc.id;
      const name = parseFirestoreString(f.title);
      const priceInr = parseFirestoreNumber(f.priceInr) ?? 0;
      if (!id || !name || priceInr <= 0) continue;
      const rawCat = parseFirestoreString(f.category).toLowerCase();
      const category =
        rawCat === 'physical'
          ? 'physical'
          : rawCat === 'course' || rawCat === 'workshop'
            ? 'course'
            : rawCat === 'subscription' || rawCat === 'package'
              ? 'subscription'
              : rawCat === 'consultation'
                ? 'consultation'
                : 'service';
      const amountPaise = Math.round(priceInr * 100);
      const allowCod = category === 'physical';
      const allowEmi = category !== 'physical' && priceInr >= 1000;
      seenIds.add(id);
      items.push({
        id,
        name,
        description: parseFirestoreString(f.description) || `${name} — Ayurveez Connect`,
        category,
        amount: Number(priceInr.toFixed(2)),
        amountPaise,
        allowCod,
        allowEmi,
        ...(allowEmi ? { emiInstallments: 3, durationMonths: 12 } : {}),
        active: true,
      });
    }

    for (const doc of doctorDocs) {
      const f = doc.fields;
      if (parseFirestoreString(f.approvalStatus) !== 'approved') continue;
      if (parseFirestoreBool(f.blocked) === true) continue;
      const docName = parseFirestoreString(f.name) || 'Ayurvedic Doctor';
      const videoFee =
        parseFirestoreNumber(f.videoConsultationFee) ?? parseFirestoreNumber(f.consultationFee) ?? 0;
      const id = `consult_${doc.id}`;
      if (videoFee <= 0 || seenIds.has(id)) continue;
      seenIds.add(id);
      items.push({
        id,
        name: `Consultation — ${docName}`,
        description: `Verified Ayurvedic consultation with ${docName}`,
        category: 'consultation',
        amount: Number(videoFee.toFixed(2)),
        amountPaise: Math.round(videoFee * 100),
        allowCod: false,
        allowEmi: false,
        active: true,
      });
    }

    // Fallback: include synced gateway catalog entries if no Firestore entries matched
    if (items.length === 0 && syncedEnvelope.items.length > 0) {
      for (const s of syncedEnvelope.items) {
        if (!s.active || seenIds.has(s.id)) continue;
        seenIds.add(s.id);
        items.push({
          id: s.id,
          name: s.name,
          description: s.description || '',
          category: s.category || 'physical',
          amount: s.amount,
          amountPaise: s.amountPaise,
          ...(s.baseAmountPaise !== undefined ? { baseAmountPaise: s.baseAmountPaise } : {}),
          ...(s.charges ? { charges: s.charges } : {}),
          ...(s.stockQuantity !== undefined && s.stockQuantity !== null
            ? { stockQuantity: s.stockQuantity }
            : {}),
          ...(s.durationMonths ? { durationMonths: s.durationMonths } : {}),
          allowCod: s.category === 'physical' ? Boolean(s.allowCod) : false,
          allowEmi: s.category !== 'physical' ? Boolean(s.allowEmi) : false,
          ...(s.category !== 'physical' && s.emiInstallments
            ? { emiInstallments: s.emiInstallments }
            : {}),
          active: true,
        });
      }
    }

    sendJson(res, 200, { items });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to export catalog.';
    sendJson(res, 500, { error: message, items: [] });
  }
}

export async function handleYoupiGetSyncedCatalog(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (!enforceMethod(req, res, ['GET'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!isDecodedAdmin(decoded)) {
      sendJson(res, 403, { error: 'Admin authorization required.' });
      return;
    }
    const envCfg = getAyurveezPayEnvConfig();
    const envelope = await getSyncedCatalog();
    sendJson(res, 200, {
      ...envelope,
      secretConfigured: envCfg.secretConfigured,
      gatewayUrl: envCfg.gatewayUrl,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to load synced catalog.';
    sendJson(res, 503, { error: message });
  }
}

export async function handleYoupiSyncNow(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!isDecodedAdmin(decoded)) {
      sendJson(res, 403, { ok: false, error: 'Admin authorization required.' });
      return;
    }
    const envCfg = getAyurveezPayEnvConfig();
    if (!envCfg.secretConfigured) {
      sendJson(res, 200, {
        ok: false,
        secretConfigured: false,
        error: 'YOUPI_WEBHOOK_SECRET is not configured on the server yet.',
      });
      return;
    }

    const pingRes = await callAyurveezPaySync({ action: 'ping' });
    if (!pingRes.ok) {
      sendJson(res, 502, {
        ok: false,
        secretConfigured: true,
        pingOk: false,
        error: pingRes.error || 'Gateway ping failed.',
      });
      return;
    }

    const catalogRes = await callAyurveezPaySync({
      action: 'list_catalog',
      businessSlug: 'ayurveez-connect',
    });
    if (!catalogRes.ok) {
      sendJson(res, 502, {
        ok: false,
        secretConfigured: true,
        pingOk: true,
        error: catalogRes.error || 'Catalog sync failed.',
      });
      return;
    }

    const rawItems =
      (Array.isArray(catalogRes.data.items) && catalogRes.data.items) ||
      (Array.isArray(catalogRes.data.products) && catalogRes.data.products) ||
      (Array.isArray((catalogRes.data.data as Record<string, unknown> | undefined)?.items) &&
        ((catalogRes.data.data as Record<string, unknown>).items as unknown[])) ||
      [];
    const normalized = rawItems
      .map((item) => normalizeSyncedCatalogItem(item))
      .filter((item): item is YoupiSyncedCatalogItem => Boolean(item));
    const saved = await saveSyncedCatalog(normalized, 'manual_sync');

    sendJson(res, 200, {
      ok: true,
      secretConfigured: true,
      pingOk: true,
      count: saved.items.length,
      items: saved.items,
      updatedAtMs: saved.updatedAtMs,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to sync with AYURVEEZ PAY.';
    sendJson(res, 502, { ok: false, error: message });
  }
}

export async function handleYoupiOrderStatus(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!isDecodedAdmin(decoded)) {
      sendJson(res, 403, { ok: false, error: 'Admin authorization required.' });
      return;
    }
    const body = await parseJsonBody(req);
    const accessToken = asCleanStr(body.accessToken, 400);
    if (!accessToken) {
      sendJson(res, 400, { ok: false, error: 'accessToken is required.' });
      return;
    }
    const result = await callAyurveezPaySync({
      action: 'order_status',
      accessToken,
    });
    if (!result.ok) {
      sendJson(res, 502, { ok: false, error: result.error || 'Could not fetch order status.' });
      return;
    }
    sendJson(res, 200, { ok: true, status: result.data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to query order status.';
    sendJson(res, 502, { ok: false, error: message });
  }
}

export async function handleYoupiUpdateFulfillment(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!isDecodedAdmin(decoded)) {
      sendJson(res, 403, { ok: false, error: 'Admin authorization required.' });
      return;
    }
    const body = await parseJsonBody(req);
    const bookingId = asCleanStr(body.bookingId || body.orderId, 80);
    if (!bookingId || !/^[a-zA-Z0-9_-]{1,80}$/.test(bookingId)) {
      sendJson(res, 400, { ok: false, error: 'Valid orderId / bookingId is required.' });
      return;
    }

    const rawFulfillment = asCleanStr(body.fulfillmentStatus, 40)?.toUpperCase();
    if (rawFulfillment && !VALID_FULFILLMENT_STATUSES.has(rawFulfillment)) {
      sendJson(res, 400, { ok: false, error: 'Invalid fulfillmentStatus.' });
      return;
    }

    const rawTrackingUrl = typeof body.trackingUrl === 'string' ? body.trackingUrl.trim() : '';
    let validatedTrackingUrl = '';
    if (rawTrackingUrl) {
      validatedTrackingUrl = validateHttpUrlServer(rawTrackingUrl);
      if (!validatedTrackingUrl) {
        sendJson(res, 400, {
          ok: false,
          error: 'Tracking URL must start with http:// or https://.',
        });
        return;
      }
    }

    const prev = await getYoupiEvent(bookingId);
    if (!prev) {
      sendJson(res, 404, { ok: false, error: 'Order record not found.' });
      return;
    }

    // Never overwrite payment status or isPaid when updating fulfillment
    const updated: YoupiPaymentEvent = {
      ...prev,
      fulfillmentStatus: rawFulfillment || prev.fulfillmentStatus || 'PLACED',
      courierName:
        body.courierName !== undefined ? asCleanStr(body.courierName, 120) : prev.courierName,
      trackingNumber:
        body.trackingNumber !== undefined
          ? asCleanStr(body.trackingNumber, 120)
          : prev.trackingNumber,
      trackingUrl: body.trackingUrl !== undefined ? validatedTrackingUrl || undefined : prev.trackingUrl,
      expectedDelivery:
        body.expectedDelivery !== undefined
          ? asCleanStr(body.expectedDelivery, 120)
          : prev.expectedDelivery,
      updatedAtMs: Date.now(),
    };
    await saveYoupiEvent(updated);
    sendJson(res, 200, { ok: true, event: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to update fulfillment.';
    sendJson(res, 503, { ok: false, error: message });
  }
}

export async function handleGatewaySync(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!isDecodedAdmin(decoded)) {
      sendJson(res, 403, { synced: false, configured: false, message: 'Admin authorization required.' });
      return;
    }
    const syncUrlRaw = (process.env.AYURVEEZ_PG_SYNC_WEBHOOK_URL || '').trim();
    const syncSecret = (process.env.AYURVEEZ_PG_SYNC_SECRET || '').trim();
    if (!syncUrlRaw || !syncSecret) {
      sendJson(res, 200, {
        synced: false,
        configured: false,
        message: 'Two-way sync URL/secret not configured on the server yet.',
      });
      return;
    }
    const checked = validateSafeExternalUrl(syncUrlRaw);
    if (!checked.ok) {
      sendJson(res, 400, {
        synced: false,
        configured: false,
        message: `Invalid AYURVEEZ_PG_SYNC_WEBHOOK_URL: ${checked.error}`,
      });
      return;
    }

    const body = await parseJsonBody(req);
    const eventType = typeof body.event === 'string' ? body.event.trim().slice(0, 80) : 'sync.update';
    const data =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : {};

    const timestamp = String(Date.now());
    const deliveryId = crypto.randomUUID();
    const payloadStr = JSON.stringify({
      businessSlug: 'ayurveez-connect',
      event: eventType,
      deliveryId,
      timestamp: Number(timestamp),
      data,
    });
    const sig = crypto
      .createHmac('sha256', syncSecret)
      .update(`${timestamp}.${payloadStr}`)
      .digest('hex');

    const upstream = await fetch(checked.url.toString(), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Event': eventType,
        'X-Gateway-Delivery-Id': deliveryId,
        'X-Gateway-Timestamp': timestamp,
        'X-Gateway-Signature-V2': `sha256=${sig}`,
      },
      body: payloadStr,
    });

    if (!upstream.ok) {
      sendJson(res, 502, {
        synced: false,
        configured: true,
        message: `Gateway sync endpoint returned HTTP ${upstream.status}.`,
      });
      return;
    }

    sendJson(res, 200, {
      synced: true,
      configured: true,
      deliveryId,
      message: 'Synced to AYURVEEZ PAY gateway.',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to reach gateway sync endpoint.';
    sendJson(res, 502, { synced: false, configured: true, message });
  }
}

export async function handlePaymentQuote(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    if (!isQuoteSecretConfigured()) {
      sendJson(res, 503, {
        error:
          'PAYMENT_QUOTE_SECRET is not configured on the server. Set PAYMENT_QUOTE_SECRET in environment variables.',
      });
      return;
    }

    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      sendJson(res, 401, { error: 'Please sign in before generating a payment amount.' });
      return;
    }

    const body = await parseJsonBody(req);
    const doctorId = typeof body.doctorId === 'string' ? body.doctorId.trim() : '';
    const date = typeof body.date === 'string' ? body.date.trim() : '';
    const slot = typeof body.slot === 'string' ? body.slot.trim() : '';
    const rawMode = typeof body.consultationMode === 'string' ? body.consultationMode.trim() : '';
    const consultationMode =
      rawMode === 'online' || rawMode === 'clinic' || rawMode === 'panchkarma'
        ? rawMode
        : undefined;
    const rawCallType = typeof body.onlineCallType === 'string' ? body.onlineCallType.trim() : '';
    const onlineCallType =
      consultationMode === 'online' && (rawCallType === 'video' || rawCallType === 'phone')
        ? rawCallType
        : undefined;
    const excludeAmountRaw = Array.isArray(body.excludeAmountPaise)
      ? body.excludeAmountPaise
      : [];
    const excludeAmountSet = new Set<number>(
      excludeAmountRaw
        .map((x: unknown) => Math.round(Number(x)))
        .filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 10000099)
    );

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(doctorId)) {
      sendJson(res, 400, { error: 'Invalid doctor ID.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !slot || slot.length > 30) {
      sendJson(res, 400, { error: 'Invalid date or time slot.' });
      return;
    }

    const slotEpochMs = parseIstSlotEpochMs(date, slot);
    if (slotEpochMs === null || slotEpochMs - Date.now() < MIN_LEAD_TIME_MS) {
      sendJson(res, 400, {
        error: 'Only slots at least 6 hours ahead can be booked. Please pick a later time slot.',
      });
      return;
    }

    const [doctorFields, platformFields] = await Promise.all([
      fetchPublicFirestoreDoc(`doctors/${encodeURIComponent(doctorId)}`),
      fetchPublicFirestoreDoc('settings/platform').catch(() => null),
    ]);

    if (!doctorFields) {
      sendJson(res, 404, { error: 'Doctor profile is not available for public booking.' });
      return;
    }
    const approvalStatus = parseFirestoreString(doctorFields.approvalStatus);
    if (approvalStatus !== 'approved') {
      sendJson(res, 403, { error: 'Doctor profile is not currently approved for booking.' });
      return;
    }

    const doctorName = parseFirestoreString(doctorFields.name) || 'Ayurvedic Doctor';
    const baseFee = parseFirestoreNumber(doctorFields.consultationFee);
    const videoFee = parseFirestoreNumber(doctorFields.videoConsultationFee);
    const phoneFee = parseFirestoreNumber(doctorFields.phoneConsultationFee);
    let selectedFee = baseFee;
    if (onlineCallType === 'video' && videoFee !== null && videoFee >= 0 && videoFee <= 50000) {
      selectedFee = videoFee;
    } else if (onlineCallType === 'phone' && phoneFee !== null && phoneFee >= 0 && phoneFee <= 50000) {
      selectedFee = phoneFee;
    }
    const consultationFee =
      selectedFee !== null && selectedFee >= 0 && selectedFee <= 50000
        ? Math.round(selectedFee * 100) / 100
        : 0;

    const rawPct = platformFields ? parseFirestoreNumber(platformFields.platformFeePct) : null;
    const platformFeePct =
      rawPct !== null && rawPct >= 0 && rawPct <= 50
        ? Math.round(rawPct * 100) / 100
        : DEFAULT_PLATFORM_FEE_PCT;

    // Integer paise math (no floating-point drift):
    // 1. Subtract 1-99 paise from the exact price as a disclosed discount; NEVER add or round up.
    // 2. Lock the FINAL payable amountPaise so it is strictly unique across ALL active orders.
    const consultationFeePaise = Math.round(consultationFee * 100);
    const platformFeePaise = Math.round((consultationFeePaise * platformFeePct) / 100);
    const rawTotalPaise = consultationFeePaise + platformFeePaise;

    if (rawTotalPaise < 2) {
      sendJson(res, 400, {
        error: 'Consultation fee must be at least ₹1 to generate a unique discounted payment amount.',
      });
      return;
    }

    const maxDiscountPaise = Math.min(99, rawTotalPaise - 1);
    const minAmountPaise = rawTotalPaise - maxDiscountPaise;
    const maxAmountPaise = rawTotalPaise - 1;

    const activeFinalAmounts = await getActiveFinalAmountSet(minAmountPaise, maxAmountPaise);
    const availableDiscounts: number[] = [];
    for (let d = 1; d <= maxDiscountPaise; d++) {
      const candidateAmountPaise = rawTotalPaise - d;
      if (excludeAmountSet.has(candidateAmountPaise) || activeFinalAmounts.has(candidateAmountPaise)) {
        continue;
      }
      availableDiscounts.push(d);
    }

    if (availableDiscounts.length === 0) {
      sendJson(res, 409, {
        error:
          'All unique discounted payment amounts near this fee are currently active. Please try again shortly or contact ayurveez@gmail.com.',
      });
      return;
    }

    // Shuffle candidate order and atomically reserve final payable amount via Redis SET NX EX
    const bookingId = makeBookingId(date);
    const nowMs = Date.now();
    const expiresAtMs = nowMs + AMOUNT_LOCK_TTL_MS;
    let discountPaise = 0;

    const candidates = [...availableDiscounts];
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    for (const candidateDiscount of candidates) {
      const candidateAmountPaise = rawTotalPaise - candidateDiscount;
      const acquired = await acquireFinalAmountLock(candidateAmountPaise, bookingId, expiresAtMs);
      if (acquired) {
        discountPaise = candidateDiscount;
        break;
      }
    }

    if (!discountPaise) {
      sendJson(res, 409, {
        error:
          'All unique discounted payment amounts near this fee are currently active. Please try again shortly or contact ayurveez@gmail.com.',
      });
      return;
    }

    const amountPaise = rawTotalPaise - discountPaise;
    const roundedBaseRupees = Math.floor(amountPaise / 100);
    const amountLockId = `amt_${amountPaise}`;
    const totalPayable = Number((amountPaise / 100).toFixed(2));
    const platformFee = Number((platformFeePaise / 100).toFixed(2));
    const roundUpDiff = 0;
    const discountAmount = Number((discountPaise / 100).toFixed(2));
    const uniquePaise = discountPaise;
    const matchingAmount = discountAmount;

    const upiUri = `upi://pay?pa=${encodeURIComponent(AYURVEEZ_UPI_ID)}&pn=${encodeURIComponent(
      AYURVEEZ_PAYEE_NAME
    )}&am=${totalPayable.toFixed(2)}&cu=INR&tn=${encodeURIComponent(bookingId)}`;

    const quotePayload = {
      bookingId,
      uid: decoded.uid,
      doctorId,
      doctorName,
      date,
      slot,
      ...(consultationMode ? { consultationMode } : {}),
      ...(onlineCallType ? { onlineCallType } : {}),
      consultationFee,
      platformFeePct,
      platformFee,
      roundUpDiff,
      roundedBaseRupees,
      discountPaise,
      discountAmount,
      uniquePaise,
      matchingAmount,
      totalPayable,
      amountPaise,
      amountLockId,
      expiresAtMs,
    };
    const quoteToken = signQuotePayload(quotePayload);

    sendJson(res, 200, {
      ...quotePayload,
      upiUri,
      quoteToken,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to calculate payment amount.';
    console.error('[payment-quote] Failed:', message);
    const status = message.includes('Redis') || message.includes('PAYMENT_QUOTE_SECRET') ? 503 : 500;
    sendJson(res, status, { error: message });
  }
}

export async function handleVerifyPaymentQuote(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    if (!isQuoteSecretConfigured()) {
      sendJson(res, 503, {
        valid: false,
        error: 'PAYMENT_QUOTE_SECRET is not configured on the server.',
      });
      return;
    }

    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      sendJson(res, 401, { valid: false, error: 'Authentication required.' });
      return;
    }

    const body = await parseJsonBody(req);
    const token = typeof body.quoteToken === 'string' ? body.quoteToken : '';
    const parsed = verifyQuoteToken(token);
    if (!parsed) {
      sendJson(res, 400, { valid: false, error: 'Payment quote signature is invalid.' });
      return;
    }
    if (parsed.uid !== decoded.uid) {
      sendJson(res, 403, { valid: false, error: 'Payment quote does not belong to this user.' });
      return;
    }
    if (typeof parsed.expiresAtMs !== 'number' || parsed.expiresAtMs <= Date.now()) {
      sendJson(res, 410, { valid: false, error: 'Payment quote expired. Please refresh.' });
      return;
    }
    sendJson(res, 200, { valid: true, quote: parsed });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to verify payment quote.';
    sendJson(res, 500, { valid: false, error: message });
  }
}

export async function handleAdminSendPaymentEmail(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const decoded = await verifyBearerToken(req);
    if (!isDecodedAdmin(decoded)) {
      sendJson(res, 403, {
        sent: false,
        configured: true,
        message: 'Only the Ayurveez Connect administrator can verify or reject payments.',
      });
      return;
    }

    const body = await parseJsonBody(req);
    const type = body.type === 'rejected' ? 'rejected' : 'verified';
    const result = await sendPaymentStatusEmail({
      type,
      patientEmail: typeof body.patientEmail === 'string' ? body.patientEmail : '',
      patientName: typeof body.patientName === 'string' ? body.patientName.slice(0, 120) : 'Patient',
      bookingId: typeof body.bookingId === 'string' ? body.bookingId.slice(0, 80) : '',
      doctorName: typeof body.doctorName === 'string' ? body.doctorName.slice(0, 120) : 'Doctor',
      date: typeof body.date === 'string' ? body.date.slice(0, 20) : '',
      slot: typeof body.slot === 'string' ? body.slot.slice(0, 30) : '',
      consultationMode: body.consultationMode === 'clinic' ? 'clinic' : 'online',
      clinicName: typeof body.clinicName === 'string' ? body.clinicName.slice(0, 160) : '',
      clinicAddress: typeof body.clinicAddress === 'string' ? body.clinicAddress.slice(0, 300) : '',
      meetingLink: typeof body.meetingLink === 'string' ? body.meetingLink.slice(0, 400) : '',
      totalPayable:
        body.totalPayable !== undefined && Number.isFinite(Number(body.totalPayable))
          ? Number(body.totalPayable)
          : undefined,
      rejectionReason:
        typeof body.rejectionReason === 'string' ? body.rejectionReason.slice(0, 400) : '',
    });
    sendJson(res, result.sent || !result.configured ? 200 : 400, result);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to send payment status email.';
    console.error('[payment-email] Send failed:', message);
    sendJson(res, 500, { sent: false, configured: true, message });
  }
}

export async function handleSendWelcomeEmail(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const body = await parseJsonBody(req);
    const email = typeof body.email === 'string' ? body.email : '';
    const name = typeof body.name === 'string' ? body.name.slice(0, 120) : 'User';
    const role = body.role === 'doctor' ? 'doctor' : 'patient';
    const uid = typeof body.uid === 'string' ? body.uid.slice(0, 128) : undefined;

    const result = await sendWelcomeEmail({ uid, email, name, role });
    sendJson(
      res,
      result.configured || result.message !== 'Invalid recipient email.' ? 200 : 400,
      result
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to send welcome email.';
    console.error('[welcome-email] Send failed:', message);
    sendJson(res, 500, { sent: false, configured: true, message });
  }
}

export async function handleSendPrescriptionEmail(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const body = await parseJsonBody(req);
    const result = await sendPrescriptionEmail({
      patientEmail: typeof body.patientEmail === 'string' ? body.patientEmail : '',
      prescriptionId:
        typeof body.prescriptionId === 'string' ? body.prescriptionId.slice(0, 128) : '',
      patientName: typeof body.patientName === 'string' ? body.patientName.slice(0, 120) : 'Patient',
      patientAge: (body.patientAge as number | string) ?? '',
      patientGender: typeof body.patientGender === 'string' ? body.patientGender.slice(0, 30) : '',
      doctorName: typeof body.doctorName === 'string' ? body.doctorName.slice(0, 120) : '',
      doctorDegree: typeof body.doctorDegree === 'string' ? body.doctorDegree.slice(0, 120) : '',
      doctorRegNumber:
        typeof body.doctorRegNumber === 'string' ? body.doctorRegNumber.slice(0, 80) : '',
      doctorStateCouncil:
        typeof body.doctorStateCouncil === 'string' ? body.doctorStateCouncil.slice(0, 120) : '',
      clinicName: typeof body.clinicName === 'string' ? body.clinicName.slice(0, 160) : '',
      clinicAddress: typeof body.clinicAddress === 'string' ? body.clinicAddress.slice(0, 300) : '',
      clinicPhone: typeof body.clinicPhone === 'string' ? body.clinicPhone.slice(0, 40) : '',
      date: typeof body.date === 'string' ? body.date.slice(0, 20) : '',
      diagnosis: typeof body.diagnosis === 'string' ? body.diagnosis.slice(0, 400) : '',
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 2500) : '',
      medicines: Array.isArray(body.medicines)
        ? (body.medicines as { name: string; dose: string; timing: string; duration: string }[])
        : [],
      dietAdvice: typeof body.dietAdvice === 'string' ? body.dietAdvice.slice(0, 1500) : '',
      lifestyleAdvice:
        typeof body.lifestyleAdvice === 'string' ? body.lifestyleAdvice.slice(0, 1500) : '',
      patientMessage:
        typeof body.patientMessage === 'string' ? body.patientMessage.slice(0, 1000) : '',
    });
    sendJson(res, result.sent || !result.configured ? 200 : 400, result);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to send prescription email.';
    console.error('[prescription-email] Send failed:', message);
    sendJson(res, 500, { sent: false, configured: true, message });
  }
}

export async function handleAiSuggest(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;
  try {
    const body = await parseJsonBody(req);
    const suggestion = await getAiSuggestion({
      patientAge: body.patientAge as number | string | undefined,
      patientGender: typeof body.patientGender === 'string' ? body.patientGender : undefined,
      symptoms: typeof body.symptoms === 'string' ? body.symptoms.slice(0, 1000) : undefined,
      medicalHistory:
        typeof body.medicalHistory === 'string' ? body.medicalHistory.slice(0, 1000) : undefined,
      doctorNotes:
        typeof body.doctorNotes === 'string' ? body.doctorNotes.slice(0, 1000) : undefined,
    });
    sendJson(res, 200, suggestion);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to generate sample suggestion.';
    sendJson(res, 500, { error: message });
  }
}
