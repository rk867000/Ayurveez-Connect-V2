import { GoogleGenAI } from '@google/genai';
import { verifyBearerToken } from './firebaseAuth.ts';
import {
  enforceMethod,
  parseJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './http.ts';

const GEMINI_MODEL = 'gemini-helium';
const MAX_PROMPT_LENGTH = 24000;
const MAX_SHLOKA_QUERY_LENGTH = 240;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

const ACHARYA_DISPLAY_MAP: Record<string, string> = {
  all: 'Any Classical Samhita (Charaka, Sushruta, Vagbhata, Chakradatta, or Sharangadhara)',
  charaka: 'Acharya Charaka (Charaka Samhita)',
  sushruta: 'Acharya Sushruta (Sushruta Samhita)',
  vagbhata: 'Acharya Vagbhata (Ashtanga Hridaya)',
  chakradatta: 'Acharya Chakrapani Datta (Chakradatta)',
  sharangadhara: 'Acharya Sharangadhara (Sharangadhara Samhita)',
};

export async function handleGeminiMedical(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;

  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    sendJson(res, 401, { error: 'Please sign in to run live clinical analysis.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    sendJson(res, 503, { error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }

  const body = await parseJsonBody(req);
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
    sendJson(res, 400, { error: 'Please provide a valid clinical analysis prompt.' });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
      },
    });

    const rawText = stripJsonCodeFences(interaction.output_text || '');
    if (!rawText) {
      sendJson(res, 502, { error: 'Empty response received from Gemini.' });
      return;
    }

    // Verify valid JSON before forwarding to the client
    JSON.parse(rawText);
    sendJson(res, 200, { text: rawText });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Clinical AI request failed.';
    sendJson(res, 502, { error: message });
  }
}

export async function handleGeminiShlokaSearch(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!enforceMethod(req, res, ['POST'])) return;

  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    sendJson(res, 401, { error: 'Please sign in to search classical shlokas.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    sendJson(res, 503, { error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }

  const body = await parseJsonBody(req);
  const query = typeof body.query === 'string' ? body.query.trim() : '';
  const acharyaRaw = typeof body.acharya === 'string' ? body.acharya.trim().toLowerCase() : 'all';
  if (!query || query.length > MAX_SHLOKA_QUERY_LENGTH) {
    sendJson(res, 400, { error: 'Please provide a valid disease or shloka query.' });
    return;
  }

  const acharyaAuthority = ACHARYA_DISPLAY_MAP[acharyaRaw] || ACHARYA_DISPLAY_MAP.all;

  const prompt = `You are a classical Ayurveda scholar assisting a qualified BAMS physician.
Search your classical Samhita knowledge for the disease/concept: "${query}"
Preferred authority: ${acharyaAuthority}.

Return ONLY valid raw JSON matching this exact shape:
{
  "queryTitle": "Classical Ayurvedic name (Modern correlate)",
  "acharyaAuthority": "Authoritative Acharya & Samhita name",
  "diseaseShloka": {
    "shlokaSanskrit": "Authentic Devanagari Sanskrit shloka strictly for this condition (or 'NA' if not directly described)",
    "shlokaTransliteration": "IAST or readable Latin transliteration",
    "meaning": "Accurate clinical English meaning",
    "sourceBook": "Exact Samhita name",
    "chapterAndVerse": "Sthana, chapter and verse reference"
  },
  "chikitsaSutra": "Primary classical principle of treatment",
  "chikitsaSutraReference": "Exact Samhita chapter & verse reference",
  "chikitsaShlokas": [
    {
      "title": "Descriptive clinical heading",
      "reference": "Exact Samhita reference",
      "shlokaSanskrit": "Authentic Devanagari Sanskrit verse",
      "shlokaTransliteration": "Readable transliteration",
      "meaning": "Concise English clinical meaning"
    }
  ]
}
Include 1 to 3 relevant chikitsaShlokas.`;

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
      },
    });

    const rawText = stripJsonCodeFences(interaction.output_text || '');
    if (!rawText) {
      sendJson(res, 502, { error: 'Empty response received from Gemini.' });
      return;
    }

    JSON.parse(rawText);
    sendJson(res, 200, { text: rawText });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Shloka search AI request failed.';
    sendJson(res, 502, { error: message });
  }
}
