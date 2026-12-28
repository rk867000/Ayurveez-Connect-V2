import { handleYoupiGetPayment } from '../../../server/lib/handlers.js';
import type { ApiRequest, ApiResponse } from '../../../server/lib/http.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleYoupiGetPayment(req, res);
}
