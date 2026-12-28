import React from 'react';
import { Trash2, FileText, ArrowUpRight } from 'lucide-react';
import type { SavedPrescriptionRecord } from '../utils/prescriptionArchive';

interface SavedPrescriptionsViewProps {
  records: SavedPrescriptionRecord[];
  onOpenRecord: (record: SavedPrescriptionRecord) => void;
  onDeleteRecord: (id: string) => void;
  onNewCase: () => void;
}

const ACHARYA_LABELS: Record<string, string> = {
  charaka: 'Charaka',
  sushruta: 'Sushruta',
  vagbhata: 'Vagbhata',
  chakradatta: 'Chakradatta',
  sharangadhara: 'Sharangadhara',
};

export const SavedPrescriptionsView: React.FC<SavedPrescriptionsViewProps> = ({
  records,
  onOpenRecord,
  onDeleteRecord,
  onNewCase,
}) => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
            Clinic Archive
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Saved Prescriptions
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Prescriptions saved on this workstation are stored locally for quick review, reprinting, or PNG export.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewCase}
          className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          New Consultation
        </button>
      </div>

      {records.length === 0 ? (
        <div className="py-16 px-6 text-center border border-dashed border-slate-300 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900/40 space-y-3">
          <FileText className="w-7 h-7 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No saved prescriptions yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Generate a prescription pad from any clinical case and click Save to Archive to keep a local record here.
            </p>
          </div>
          <button
            type="button"
            onClick={onNewCase}
            className="mt-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            Go to Workspace
          </button>
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <div className="hidden md:grid grid-cols-12 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
            <div className="col-span-3">Patient</div>
            <div className="col-span-4">Diagnosis</div>
            <div className="col-span-2">Authority</div>
            <div className="col-span-2">Date</div>
            <div className="col-span-1 text-right">Actions</div>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {records.map((rec) => {
              const dateStr = new Date(rec.createdAt).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              });
              return (
                <div
                  key={rec.id}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 px-4 py-3.5 items-center hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="md:col-span-3">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {rec.patientName || 'Unnamed Patient'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {rec.patientAge ? `${rec.patientAge}Y` : 'Adult'} · {rec.patientGender || 'Unspecified'} · {rec.patientPrakriti}
                    </div>
                  </div>
                  <div className="md:col-span-4 text-xs font-medium text-slate-800 dark:text-slate-200">
                    {rec.diagnosisTitle || rec.diseaseInput}
                  </div>
                  <div className="md:col-span-2 text-xs text-slate-600 dark:text-slate-400">
                    {ACHARYA_LABELS[rec.selectedAcharya] || rec.selectedAcharya}
                  </div>
                  <div className="md:col-span-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {dateStr}
                  </div>
                  <div className="md:col-span-1 flex items-center md:justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenRecord(rec)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Open
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      aria-label="Delete prescription"
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
