import {
  handleAdminSendPaymentEmail,
  handleAiSuggest,
  handleGatewaySync,
  handlePaymentQuote,
  handleSendPrescriptionEmail,
  handleSendWelcomeEmail,
  handleVerifyPaymentQuote,
  handleYoupiCatalogExport,
  handleYoupiCreatePayment,
  handleYoupiGetPayment,
  handleYoupiGetSyncedCatalog,
  handleYoupiListEvents,
  handleYoupiOrderStatus,
  handleYoupiStatus,
  handleYoupiSyncNow,
  handleYoupiUpdateFulfillment,
  handleYoupiWebhook,
} from '../server/lib/handlers.js';
import {
  handleGeminiMedical,
  handleGeminiShlokaSearch,
} from '../server/lib/geminiRoutes.js';
import { sendJson, type ApiRequest, type ApiResponse } from '../server/lib/http.js';

function resolveApiPath(req: ApiRequest): string {
  const fromQuery = req.query?.__path;
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    return `/api/${fromQuery.replace(/^\/+/, '').replace(/\/+$/, '')}`;
  }
  if (Array.isArray(fromQuery) && fromQuery.length > 0) {
    return `/api/${fromQuery.join('/').replace(/^\/+/, '').replace(/\/+$/, '')}`;
  }
  const raw = req.originalUrl || req.url || '';
  const pathname = raw.split('?')[0] || '';
  return pathname.replace(/\/+$/, '') || '/api';
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const pathname = resolveApiPath(req);

  if (pathname === '/api/youpi/status') {
    await handleYoupiStatus(req, res);
    return;
  }
  if (pathname === '/api/youpi/events') {
    await handleYoupiListEvents(req, res);
    return;
  }
  if (pathname === '/api/youpi/catalog') {
    await handleYoupiCatalogExport(req, res);
    return;
  }
  if (pathname === '/api/youpi/synced-catalog') {
    await handleYoupiGetSyncedCatalog(req, res);
    return;
  }
  if (pathname === '/api/youpi/sync-now') {
    await handleYoupiSyncNow(req, res);
    return;
  }
  if (pathname === '/api/youpi/order-status') {
    await handleYoupiOrderStatus(req, res);
    return;
  }
  if (pathname === '/api/youpi/orders/fulfillment') {
    await handleYoupiUpdateFulfillment(req, res);
    return;
  }
  if (pathname === '/api/youpi/create-payment') {
    await handleYoupiCreatePayment(req, res);
    return;
  }
  if (pathname === '/api/youpi/webhook') {
    await handleYoupiWebhook(req, res);
    return;
  }

  const paymentMatch = pathname.match(/^\/api\/youpi\/payment\/([^/]+)$/);
  if (paymentMatch && paymentMatch[1]) {
    let bookingId = paymentMatch[1];
    try {
      bookingId = decodeURIComponent(bookingId);
    } catch {
      // keep raw value
    }
    req.params = { ...(req.params || {}), bookingId };
    await handleYoupiGetPayment(req, res);
    return;
  }

  if (pathname === '/api/gateway/sync') {
    await handleGatewaySync(req, res);
    return;
  }
  if (pathname === '/api/payment-quote') {
    await handlePaymentQuote(req, res);
    return;
  }
  if (pathname === '/api/verify-payment-quote') {
    await handleVerifyPaymentQuote(req, res);
    return;
  }
  if (pathname === '/api/admin/send-payment-email') {
    await handleAdminSendPaymentEmail(req, res);
    return;
  }
  if (pathname === '/api/send-welcome-email') {
    await handleSendWelcomeEmail(req, res);
    return;
  }
  if (pathname === '/api/send-prescription-email') {
    await handleSendPrescriptionEmail(req, res);
    return;
  }
  if (pathname === '/api/ai-suggest') {
    await handleAiSuggest(req, res);
    return;
  }
  if (pathname === '/api/gemini/medical') {
    await handleGeminiMedical(req, res);
    return;
  }
  if (pathname === '/api/gemini/shloka-search') {
    await handleGeminiShlokaSearch(req, res);
    return;
  }

  sendJson(res, 404, { error: `API route not found: ${pathname}` });
}
