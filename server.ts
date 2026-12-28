import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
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
} from './server/lib/handlers.ts';
import {
  handleGeminiMedical,
  handleGeminiShlokaSearch,
} from './server/lib/geminiRoutes.ts';
import type { ApiRequest, ApiResponse } from './server/lib/http.ts';

export { getAiSuggestion } from './server/lib/aiSuggest.ts';
export {
  sendPaymentStatusEmail,
  sendPrescriptionEmail,
  sendWelcomeEmail,
} from './server/lib/email.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Capture exact raw bytes for YouPI webhook HMAC verification before JSON parsing
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        if ((req as express.Request).originalUrl?.startsWith('/api/youpi/webhook')) {
          (req as ApiRequest).rawBody = Buffer.from(buf);
        }
      },
    })
  );

  // Express adapter delegating all /api/* routes to the same handlers used by Vercel Serverless Functions
  const mount =
    (fn: (req: ApiRequest, res: ApiResponse) => Promise<void>) =>
    (req: express.Request, res: express.Response) => {
      void fn(req as unknown as ApiRequest, res as unknown as ApiResponse);
    };

  app.get('/api/youpi/status', mount(handleYoupiStatus));
  app.get('/api/youpi/events', mount(handleYoupiListEvents));
  app.get('/api/youpi/catalog', mount(handleYoupiCatalogExport));
  app.get('/api/youpi/synced-catalog', mount(handleYoupiGetSyncedCatalog));
  app.post('/api/youpi/sync-now', mount(handleYoupiSyncNow));
  app.post('/api/youpi/order-status', mount(handleYoupiOrderStatus));
  app.post('/api/youpi/orders/fulfillment', mount(handleYoupiUpdateFulfillment));
  app.post('/api/youpi/create-payment', mount(handleYoupiCreatePayment));
  app.post('/api/youpi/webhook', mount(handleYoupiWebhook));
  app.get('/api/youpi/payment/:bookingId', mount(handleYoupiGetPayment));
  app.post('/api/gateway/sync', mount(handleGatewaySync));

  app.post('/api/payment-quote', mount(handlePaymentQuote));
  app.post('/api/verify-payment-quote', mount(handleVerifyPaymentQuote));
  app.post('/api/admin/send-payment-email', mount(handleAdminSendPaymentEmail));
  app.post('/api/send-welcome-email', mount(handleSendWelcomeEmail));
  app.post('/api/send-prescription-email', mount(handleSendPrescriptionEmail));
  app.post('/api/ai-suggest', mount(handleAiSuggest));
  app.post('/api/gemini/medical', mount(handleGeminiMedical));
  app.post('/api/gemini/shloka-search', mount(handleGeminiShlokaSearch));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    // Serve a clean no-WebSocket /@vite/client module in middleware dev mode
    // so Vite 8 does not attempt failing ws:// connections to port 24678.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ayurveez Connect server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
