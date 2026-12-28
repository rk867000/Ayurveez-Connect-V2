import type { MedicalAnalysisResult } from '../services/geminiMedical';

export interface SavedPrescriptionRecord {
  id: string;
  createdAt: string;
  patientName: string;
  patientAddress: string;
  patientContact: string;
  patientAge: string | number;
  patientGender: string;
  patientPrakriti: string;
  patientAgni: string;
  patientKostha: string;
  diseaseInput: string;
  diagnosisTitle: string;
  selectedAcharya: string;
  confirmedMedicines: Record<string, boolean>;
  confirmedShodhana: Record<string, boolean>;
  confirmedInvestigations: Record<string, boolean>;
  confirmedModernMedicines: Record<string, boolean>;
  result: MedicalAnalysisResult;
}

const ARCHIVE_KEY = 'ayurveez_b2b_saved_rx';

export function loadSavedPrescriptions(): SavedPrescriptionRecord[] {
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePrescriptionRecord(
  record: Omit<SavedPrescriptionRecord, 'id' | 'createdAt'>
): SavedPrescriptionRecord {
  const existing = loadSavedPrescriptions();
  const entry: SavedPrescriptionRecord = {
    ...record,
    id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  const updated = [entry, ...existing].slice(0, 50);
  try {
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  return entry;
}

export function deletePrescriptionRecord(id: string): SavedPrescriptionRecord[] {
  const updated = loadSavedPrescriptions().filter((r) => r.id !== id);
  try {
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  return updated;
}
