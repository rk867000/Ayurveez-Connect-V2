import { handleYoupiWebhook } from '../../server/lib/handlers.js';
import type { ApiRequest, ApiResponse } from '../../server/lib/http.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleYoupiWebhook(req, res);
}
