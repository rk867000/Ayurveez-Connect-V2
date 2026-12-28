import { handleGeminiShlokaSearch } from '../../server/lib/geminiRoutes.js';
import type { ApiRequest, ApiResponse } from '../../server/lib/http.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleGeminiShlokaSearch(req, res);
}
