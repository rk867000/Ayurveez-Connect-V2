import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { getHeader, type ApiRequest } from './http.ts';

export const ADMIN_EMAIL = 'ayurveez@gmail.com';

export interface FirebaseClientConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

let cachedCfg: FirebaseClientConfig | null = null;

export function getFirebaseConfig(): FirebaseClientConfig {
  if (cachedCfg) return cachedCfg;

  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const envDbId = (process.env.FIREBASE_DATABASE_ID || '').trim();
  if (envProjectId) {
    cachedCfg = {
      projectId: envProjectId,
      firestoreDatabaseId: envDbId || '(default)',
    };
    return cachedCfg;
  }

  try {
    const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FirebaseClientConfig>;
    cachedCfg = {
      projectId: String(parsed.projectId || '').trim(),
      firestoreDatabaseId: String(parsed.firestoreDatabaseId || '(default)').trim(),
    };
    return cachedCfg;
  } catch {
    cachedCfg = { projectId: '', firestoreDatabaseId: '(default)' };
    return cachedCfg;
  }
}

function getAdminAuthApp() {
  const cfg = getFirebaseConfig();
  if (!cfg.projectId) return null;
  return getApps().length ? getApp() : initializeApp({ projectId: cfg.projectId });
}

/**
 * Verifies a Firebase ID token via public keys only (no IAM / no Admin Firestore).
 * Safe on Firebase Starter Tier and Vercel Serverless Node.js runtime.
 */
export async function verifyBearerToken(req: ApiRequest): Promise<DecodedIdToken | null> {
  const app = getAdminAuthApp();
  if (!app) return null;
  const authHeader = getHeader(req, 'authorization');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    return await getAuth(app).verifyIdToken(token);
  } catch {
    return null;
  }
}

export function isDecodedAdmin(decoded: DecodedIdToken | null): boolean {
  return Boolean(
    decoded &&
      decoded.email_verified === true &&
      typeof decoded.email === 'string' &&
      decoded.email.toLowerCase() === ADMIN_EMAIL
  );
}

export function parseFirestoreNumber(field: unknown): number | null {
  if (!field || typeof field !== 'object') return null;
  const f = field as { integerValue?: string; doubleValue?: number | string };
  if (f.doubleValue !== undefined) {
    const n = Number(f.doubleValue);
    return Number.isFinite(n) ? n : null;
  }
  if (f.integerValue !== undefined) {
    const n = Number(f.integerValue);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function parseFirestoreString(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const f = field as { stringValue?: string };
  return typeof f.stringValue === 'string' ? f.stringValue : '';
}

export function parseFirestoreBool(field: unknown): boolean | null {
  if (!field || typeof field !== 'object') return null;
  const f = field as { booleanValue?: boolean };
  return typeof f.booleanValue === 'boolean' ? f.booleanValue : null;
}

export async function fetchPublicFirestoreDoc(
  collectionPath: string
): Promise<Record<string, unknown> | null> {
  const cfg = getFirebaseConfig();
  if (!cfg.projectId || !cfg.firestoreDatabaseId) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${collectionPath}`;
  const res = await fetch(url, { method: 'GET' });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Could not read public Firestore record (${res.status}).`);
  }
  const json = (await res.json()) as { fields?: Record<string, unknown> };
  return json.fields || null;
}

export async function listPublicFirestoreCollection(
  collectionName: 'catalog_products' | 'doctors',
  pageSize = 100
): Promise<Array<{ id: string; fields: Record<string, unknown> }>> {
  const cfg = getFirebaseConfig();
  if (!cfg.projectId || !cfg.firestoreDatabaseId) return [];
  const safeSize = Math.max(1, Math.min(200, Math.floor(pageSize)));
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${encodeURIComponent(
    collectionName
  )}?pageSize=${safeSize}`;
  try {
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      documents?: Array<{ name?: string; fields?: Record<string, unknown> }>;
    };
    const docs = Array.isArray(json.documents) ? json.documents : [];
    return docs.map((d) => ({
      id: (d.name || '').split('/').pop() || '',
      fields: d.fields || {},
    }));
  } catch {
    return [];
  }
}
