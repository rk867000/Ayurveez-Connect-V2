import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  X,
  Loader2,
  Phone,
  MapPin,
  HeartPulse,
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { getDoctorPublicById } from '../lib/firestoreService';
import {
  stripSampleDraftLabel,
  type MedicosPrescriptionSnapshot,
  type Prescription,
} from '../lib/types';
import type { MedicalAnalysisResult } from '../services/geminiMedical';
import { PrescriptionPadView } from './PrescriptionPadView';

interface PrescriptionPrintModalProps {
  prescription: Prescription;
  onClose: () => void;
}

const createColorSanitizer = () => {
  const cache = new Map<string, string>();
  const pxCanvas = document.createElement('canvas');
  pxCanvas.width = 1;
  pxCanvas.height = 1;
  const pxCtx = pxCanvas.getContext('2d', { willReadFrequently: true });

  const toRgbString = (rawColor: string): string => {
    const trimmed = rawColor.trim();
    if (cache.has(trimmed)) return cache.get(trimmed)!;
    if (!pxCtx) return 'rgb(15, 23, 42)';
    try {
      pxCtx.clearRect(0, 0, 1, 1);
      pxCtx.fillStyle = 'rgba(0,0,0,0)';
      pxCtx.fillStyle = trimmed;
      pxCtx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pxCtx.getImageData(0, 0, 1, 1).data;
      const res =
        a === 0
          ? 'rgba(0, 0, 0, 0)'
          : a === 255
            ? `rgb(${r}, ${g}, ${b})`
            : `rgba(${r}, ${g}, ${b}, ${+(a / 255).toFixed(3)})`;
      cache.set(trimmed, res);
      return res;
    } catch {
      return 'rgb(15, 23, 42)';
    }
  };

  const sanitizeCssString = (val: string): string => {
    if (!val || !/(oklch|oklab|color-mix|lch|lab)\(/i.test(val)) return val;
    return val.replace(
      /(?:oklch|oklab|lch|lab)\([^()]*\)/gi,
      (match) => toRgbString(match)
    );
  };

  return { sanitizeCssString };
};

function parseMedicosSnapshot(rx: Prescription): (MedicosPrescriptionSnapshot & { result: MedicalAnalysisResult }) | null {
  if (!rx.medicosData) return null;
  try {
    const parsed = JSON.parse(rx.medicosData) as MedicosPrescriptionSnapshot;
    const result = parsed?.result as MedicalAnalysisResult | undefined;
    if (!result?.ayurvedicAnalysis || !result?.modernMedicineAnalysis) return null;
    return { ...parsed, result };
  } catch {
    return null;
  }
}

export const PrescriptionPrintModal: React.FC<PrescriptionPrintModalProps> = ({
  prescription,
  onClose,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const medicosWrapperRef = useRef<HTMLDivElement | null>(null);
  const [busyMode, setBusyMode] = useState<'image' | 'pdf' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNote, setActionNote] = useState<string | null>(null);
  const [fallbackClinic, setFallbackClinic] = useState<{
    name?: string;
    address?: string;
    phone?: string;
  } | null>(null);

  const medicosSnapshot = useMemo(() => parseMedicosSnapshot(prescription), [prescription]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (
      !prescription.doctorId ||
      (prescription.clinicName && prescription.clinicAddress && prescription.clinicPhone)
    ) {
      return;
    }
    let active = true;
    getDoctorPublicById(prescription.doctorId)
      .then((docData) => {
        if (!active || !docData || !docData.clinics?.length) return;
        const matched =
          docData.clinics.find((c) => c.name === prescription.clinicName) || docData.clinics[0];
        if (matched) {
          setFallbackClinic({
            name: matched.name,
            address: matched.address,
            phone: matched.phone,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [
    prescription.doctorId,
    prescription.clinicName,
    prescription.clinicAddress,
    prescription.clinicPhone,
  ]);

  const clinicBrandName =
    prescription.clinicName || fallbackClinic?.name || 'AYURVEEZ HEALTHCARE';
  const clinicAddr = prescription.clinicAddress || fallbackClinic?.address || '';
  const clinicContact = prescription.clinicPhone || fallbackClinic?.phone || '';

  const safeFileId = prescription.prescriptionId.replace(/[^a-zA-Z0-9_-]/g, '') || 'prescription';

  const renderCanvas = async (): Promise<HTMLCanvasElement> => {
    const node = medicosSnapshot
      ? (medicosWrapperRef.current?.querySelector('[data-medicos-rx-sheet="true"]') as HTMLElement | null)
      : sheetRef.current;
    if (!node) throw new Error('Prescription sheet is not ready.');
    if (document.fonts?.ready) {
      await document.fonts.ready.catch(() => undefined);
    }

    const { sanitizeCssString } = createColorSanitizer();
    const origGetComputedStyle = window.getComputedStyle.bind(window);
    const wrapComputedStyle = (cs: CSSStyleDeclaration): CSSStyleDeclaration =>
      new Proxy(cs, {
        get(target, prop) {
          if (prop === 'getPropertyValue') {
            return (name: string) => sanitizeCssString(target.getPropertyValue(name));
          }
          const value = (target as unknown as Record<PropertyKey, unknown>)[prop];
          if (typeof value === 'function') return value.bind(target);
          if (typeof value === 'string') return sanitizeCssString(value);
          return value;
        },
      });

    window.getComputedStyle = ((elt: Element, pseudoElt?: string | null) =>
      wrapComputedStyle(origGetComputedStyle(elt, pseudoElt))) as typeof window.getComputedStyle;

    try {
      return await html2canvas(node, {
        scale: 2,
        backgroundColor: '#FFFFFF',
        useCORS: true,
        logging: false,
        windowWidth: Math.max(900, node.scrollWidth),
        onclone: (clonedDoc, clonedElement) => {
          const clonedWin = clonedDoc.defaultView as (Window & typeof globalThis) | null;
          if (clonedWin && clonedWin.getComputedStyle) {
            const origCloneGcs = clonedWin.getComputedStyle.bind(clonedWin);
            clonedWin.getComputedStyle = ((elt: Element, pseudoElt?: string | null) =>
              wrapComputedStyle(origCloneGcs(elt, pseudoElt))) as typeof window.getComputedStyle;
          }
          if (medicosSnapshot && clonedElement?.parentElement) {
            clonedElement.parentElement.style.transform = 'none';
            clonedElement.parentElement.style.width = '840px';
            clonedElement.parentElement.style.marginBottom = '0px';
          } else {
            const clonedSheet = clonedDoc.querySelector('[data-rx-sheet="true"]') as HTMLElement | null;
            if (clonedSheet) {
              clonedSheet.style.width = '794px';
              clonedSheet.style.backgroundColor = '#FFFFFF';
            }
          }
          clonedDoc.querySelectorAll('style').forEach((s) => {
            if (s.textContent) s.textContent = sanitizeCssString(s.textContent);
          });
        },
      });
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }
  };

  const handleDownloadImage = async () => {
    setBusyMode('image');
    setActionError(null);
    setActionNote(null);
    try {
      const canvas = await renderCanvas();
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const link = document.createElement('a');
      link.download = `Ayurveez-Prescription-${safeFileId}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setActionNote('Prescription image (PNG) downloaded.');
    } catch (err) {
      console.error('Prescription PNG download failed:', err);
      setActionError('Could not generate image. Please try again.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleDownloadPdf = async () => {
    setBusyMode('pdf');
    setActionError(null);
    setActionNote(null);
    try {
      const canvas = await renderCanvas();
      const imgData = canvas.toDataURL('image/jpeg', 0.96);
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const maxW = pageWidth - margin * 2;
      const maxH = pageHeight - margin * 2;

      const imgRatio = canvas.width / canvas.height;
      const renderW = maxW;
      const renderH = renderW / imgRatio;

      if (renderH <= maxH) {
        pdf.addImage(imgData, 'JPEG', margin, margin, renderW, renderH, undefined, 'FAST');
      } else {
        const pxPerMm = canvas.width / maxW;
        const slicePxHeight = Math.floor(maxH * pxPerMm);
        let yOffset = 0;
        let pageIndex = 0;

        while (yOffset < canvas.height) {
          const currentSliceH = Math.min(slicePxHeight, canvas.height - yOffset);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = currentSliceH;
          const ctx = sliceCanvas.getContext('2d');
          if (!ctx) break;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            yOffset,
            canvas.width,
            currentSliceH,
            0,
            0,
            canvas.width,
            currentSliceH
          );
          const sliceData = sliceCanvas.toDataURL('image/jpeg', 0.96);
          const sliceMmH = currentSliceH / pxPerMm;
          if (pageIndex > 0) pdf.addPage();
          pdf.addImage(sliceData, 'JPEG', margin, margin, maxW, sliceMmH, undefined, 'FAST');
          yOffset += currentSliceH;
          pageIndex += 1;
        }
      }

      pdf.save(`Ayurveez-Prescription-${safeFileId}.pdf`);
      setActionNote('Prescription PDF downloaded.');
    } catch (err) {
      console.error('Prescription PDF download failed:', err);
      setActionError('Could not generate PDF. Try Download Image instead.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-950/75 p-3 sm:p-6 backdrop-blur-xs print:static print:bg-white print:p-0 print:block"
      role="dialog"
      aria-modal="true"
      aria-label="Prescription Preview"
    >
      <div className="relative w-full max-w-4xl bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden print:max-w-none print:rounded-none print:shadow-none print:border-0">
        {/* Top Action Bar */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-[#065f46] text-white border-b border-[#047857]">
          <div className="flex items-center gap-2 min-w-0">
            <HeartPulse className="w-4 h-4 text-emerald-200 shrink-0" />
            <span className="text-sm font-semibold truncate">
              Official Ayurvedic Prescription
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={() => void handleDownloadImage()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#047857] hover:bg-[#059669] text-white text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
            >
              {busyMode === 'image' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              <span>Download PNG</span>
            </button>
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-emerald-50 text-[#065f46] text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
            >
              {busyMode === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close prescription preview"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#047857] text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Status Messages */}
        {(actionError || actionNote) && (
          <div className="no-print px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs">
            {actionError ? (
              <span className="text-rose-800 font-medium">{actionError}</span>
            ) : (
              <span className="text-[#065f46] font-medium">{actionNote}</span>
            )}
          </div>
        )}

        {/* Exact Medicos Area Prescription Pad when snapshot exists */}
        {medicosSnapshot ? (
          <div ref={medicosWrapperRef} className="p-2 sm:p-4 bg-slate-100/70">
            <PrescriptionPadView
              result={medicosSnapshot.result}
              patientName={prescription.patientName}
              patientAddress={medicosSnapshot.patientAddress || ''}
              patientContact={medicosSnapshot.patientContact || ''}
              patientAge={prescription.patientAge}
              patientGender={prescription.patientGender}
              patientPrakriti={prescription.prakriti || 'Vata-Pitta'}
              patientAgni={prescription.agni || 'Vishamagni'}
              patientKostha={prescription.kostha || 'Krura Kostha'}
              diseaseInput={medicosSnapshot.diseaseInput || prescription.diagnosis}
              confirmedMedicines={medicosSnapshot.confirmedMedicines || {}}
              confirmedShodhana={medicosSnapshot.confirmedShodhana || {}}
              confirmedInvestigations={medicosSnapshot.confirmedInvestigations || {}}
              confirmedModernMedicines={medicosSnapshot.confirmedModernMedicines || {}}
              selectedAcharya={medicosSnapshot.selectedAcharya || prescription.selectedAcharya || 'charaka'}
              onBack={onClose}
              dateOverride={prescription.date}
              doctorInfo={{
                name: prescription.doctorName,
                degree: prescription.doctorDegree,
                regNumber: prescription.doctorRegNumber,
                clinicName: clinicBrandName,
                clinicAddress: clinicAddr,
                clinicPhone: clinicContact,
              }}
              customFooterNote="Official Ayurvedic teleconsultation prescription verified and approved by the consulting physician. In case of emergency, please visit the nearest hospital."
              isEmbedded
              hideActionBar
            />
          </div>
        ) : (
          /* Fallback Medicos Area-styled Prescription Sheet for earlier saved prescriptions */
          <div
            ref={sheetRef}
            data-rx-sheet="true"
            className="p-5 sm:p-9 bg-[#FFFFFF] text-[#0f172a] relative overflow-hidden"
            style={{ fontFamily: '"Merriweather", "Georgia", serif' }}
          >
            {/* Subtle Watermark */}
            <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none select-none">
              <span className="text-[72px] sm:text-[110px] font-black tracking-widest text-[#0f172a] uppercase">
                AYURVEEZ
              </span>
            </div>

            {/* Clinical Letterhead Header matching Medicos Area */}
            <div className="border-b-2 border-[#047857] pb-4 font-sans">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-[#047857] text-[#FFFFFF] flex items-center justify-center shrink-0">
                      <HeartPulse className="w-5 h-5" />
                    </div>
                    <div>
                      <h1 className="text-lg sm:text-2xl font-black tracking-wide text-[#065f46] uppercase leading-tight">
                        {clinicBrandName}
                      </h1>
                      <p className="text-[10px] sm:text-[11px] font-semibold text-[#475569] tracking-wider uppercase">
                        Classical Ayurvedic Clinic, Panchakarma &amp; Research Center
                      </p>
                    </div>
                  </div>
                  {(clinicAddr || clinicContact) && (
                    <div className="pt-1.5 text-[10px] sm:text-[11px] text-[#475569] space-y-0.5">
                      {clinicAddr && (
                        <p className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#047857] shrink-0" />
                          <span>{clinicAddr}</span>
                        </p>
                      )}
                      {clinicContact && (
                        <p className="flex items-center gap-1 font-bold text-[#1e293b]">
                          <Phone className="w-3 h-3 text-[#047857] shrink-0" />
                          <span>Contact / Appointment: {clinicContact}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-right space-y-0.5 shrink-0">
                  <h2 className="text-sm sm:text-base font-black text-[#0f172a]">
                    {prescription.doctorName}
                  </h2>
                  <p className="text-[11px] sm:text-xs font-bold text-[#065f46]">
                    {prescription.doctorDegree}
                  </p>
                  <p className="text-[10px] font-semibold text-[#64748b] tabular-nums">
                    Reg: {prescription.doctorRegNumber}
                  </p>
                </div>
              </div>
            </div>

            {/* Patient Demographics Bar */}
            <div className="my-3.5 py-2.5 px-3.5 rounded-xl bg-[#ecfdf5] border border-[#6ee7b7] font-sans text-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[9px] uppercase font-bold text-[#065f46] block">
                  Patient Details
                </span>
                <span className="font-extrabold text-[#0f172a]">
                  {prescription.patientName} • {prescription.patientAge} Yrs / {prescription.patientGender}
                </span>
              </div>
              {prescription.prakriti && (
                <div>
                  <span className="text-[9px] uppercase font-bold text-[#065f46] block">
                    Prakriti
                  </span>
                  <span className="font-extrabold text-[#0f172a]">{prescription.prakriti}</span>
                </div>
              )}
              <div>
                <span className="text-[9px] uppercase font-bold text-[#065f46] block">
                  Rx ID
                </span>
                <span className="font-mono text-[10px] font-bold text-[#334155]">
                  {prescription.prescriptionId}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[9px] uppercase font-bold text-[#065f46] block">
                  Date
                </span>
                <span className="font-extrabold text-[#0f172a] whitespace-nowrap">
                  {prescription.date}
                </span>
              </div>
            </div>

            {/* Diagnosis Box */}
            <div className="mb-3.5 py-2.5 px-3.5 rounded-xl bg-[#fffbeb] border-2 border-[#059669] font-sans flex flex-wrap items-baseline gap-2">
              <span className="text-xs font-black tracking-wider uppercase text-[#064e3b] shrink-0">
                DIAGNOSIS :
              </span>
              <h3 className="font-black text-base text-[#0f172a] leading-snug">
                {stripSampleDraftLabel(prescription.diagnosis) || '—'}
              </h3>
            </div>

            {/* Rx Symbol */}
            <div className="mb-2">
              <span className="text-3xl font-serif font-black text-[#065f46] leading-none">
                ℞
              </span>
            </div>

            {/* Medicines Table */}
            <div className="mb-4 space-y-1.5 font-sans">
              <h4 className="text-xs font-black text-[#065f46] uppercase tracking-wider pb-1 border-b border-[#d1fae5]">
                1. Prescribed Ayurvedic Formulations
              </h4>
              {prescription.medicines.length === 0 ? (
                <p className="text-xs text-[#64748b] italic">No medicines listed.</p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#cbd5e1] text-[10px] font-black text-[#64748b] uppercase tracking-wider">
                      <th className="py-1.5 pr-1.5 w-6">#</th>
                      <th className="py-1.5 pr-2">Medicine / Yoga Name</th>
                      <th className="py-1.5 pr-2">Dosage</th>
                      <th className="py-1.5 pr-2">Timing / Anupana</th>
                      <th className="py-1.5 pr-1">Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prescription.medicines.map((med, idx) => (
                      <tr key={`${med.name}-${idx}`} className="border-b border-[#f1f5f9]">
                        <td className="py-2 pr-1.5 font-bold text-[#94a3b8]">{idx + 1}.</td>
                        <td className="py-2 pr-2 font-bold text-[#0f172a]">{med.name}</td>
                        <td className="py-2 pr-2 font-semibold text-[#1e293b]">{med.dose || '—'}</td>
                        <td className="py-2 pr-2 font-bold text-[#064e3b]">{med.timing || '—'}</td>
                        <td className="py-2 pr-1 text-[#334155]">{med.duration || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Clinical Notes */}
            {prescription.notes && (
              <div className="mb-4 p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] font-sans text-xs space-y-1">
                <h4 className="text-[10px] font-black uppercase tracking-wider text-[#065f46]">
                  Clinical Notes
                </h4>
                <p className="text-[#334155] whitespace-pre-line leading-relaxed">
                  {prescription.notes}
                </p>
              </div>
            )}

            {/* Pathya / Vihara Grid */}
            {(prescription.dietAdvice || prescription.lifestyleAdvice) && (
              <div className="mb-4 space-y-1.5 font-sans">
                <h4 className="text-xs font-black text-[#1e293b] uppercase tracking-wider pb-1 border-b border-[#e2e8f0]">
                  Dietary Rules &amp; Lifestyle Regimen (Pathya - Apathya &amp; Vihara)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {prescription.dietAdvice && (
                    <div className="p-2.5 rounded-xl bg-[#ecfdf5] border border-[#a7f3d0]">
                      <span className="text-[10px] font-extrabold text-[#065f46] uppercase block mb-0.5">
                        ✓ Pathya / Apathya (Diet)
                      </span>
                      <p className="text-[11px] text-[#334155] whitespace-pre-line leading-snug">
                        {prescription.dietAdvice}
                      </p>
                    </div>
                  )}
                  {prescription.lifestyleAdvice && (
                    <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#cbd5e1]">
                      <span className="text-[10px] font-extrabold text-[#334155] uppercase block mb-0.5">
                        Vihara (Lifestyle Habits)
                      </span>
                      <p className="text-[11px] text-[#334155] whitespace-pre-line leading-snug">
                        {prescription.lifestyleAdvice}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Signature Footer matching Medicos Area */}
            <div className="mt-5 pt-3 border-t-2 border-[#e2e8f0] font-sans flex items-end justify-between gap-4">
              <div className="max-w-md">
                <p className="text-[9.5px] text-[#64748b] leading-tight">
                  <strong>Clinical Note:</strong> Follow regular follow-up in 14 days or as advised.
                </p>
                <p className="text-[9px] text-[#94a3b8] mt-1 font-mono leading-tight">
                  Official Ayurvedic teleconsultation prescription verified and approved by the consulting physician. In case of emergency, please visit the nearest hospital.
                </p>
              </div>
              <div className="text-right space-y-0.5 shrink-0">
                <div className="w-36 h-8 border-b border-dashed border-[#94a3b8] ml-auto" />
                <p className="font-extrabold text-xs text-[#0f172a]">{prescription.doctorName}</p>
                <p className="text-[9.5px] font-semibold text-[#065f46]">
                  {prescription.doctorDegree}
                </p>
                <p className="text-[8.5px] text-[#64748b]">Reg: {prescription.doctorRegNumber}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
