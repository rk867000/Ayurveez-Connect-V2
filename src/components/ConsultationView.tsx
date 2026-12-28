import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Printer,
  History,
  User,
  CalendarDays,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  listDoctorPrescriptions,
  savePrescriptionRecord,
  triggerPrescriptionEmail,
  updatePrescriptionFollowUp,
} from '../lib/firestoreService';
import {
  computeFollowUpDateIso,
  formatConsultationModeLabel,
  formatDisplayDate,
  isAppointmentConfirmed,
  type Appointment,
  type DoctorPublic,
  type MedicosPrescriptionSnapshot,
  type MedicineItem,
  type Prescription,
} from '../lib/types';
import type { MedicalAnalysisResult } from '../services/geminiMedical';
import {
  RaviAssistantView,
  type MedicosInitialSnapshot,
  type MedicosPrescriptionActionPayload,
} from './RaviAssistantView';
import { PrescriptionPadView } from './PrescriptionPadView';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';

interface ConsultationViewProps {
  appointment: Appointment;
  pastVisits: Appointment[];
  doctor: DoctorPublic;
  onBack: () => void;
  onApproved: () => void;
}

function buildCompactMedicosSnapshot(
  payload: MedicosPrescriptionActionPayload
): MedicosPrescriptionSnapshot {
  const activeProto =
    payload.result.ayurvedicAnalysis.acharyaProtocols?.[payload.selectedAcharya];
  const compactResult: MedicalAnalysisResult = {
    ...payload.result,
    ayurvedicAnalysis: {
      ...payload.result.ayurvedicAnalysis,
      acharyaProtocols: activeProto
        ? { [payload.selectedAcharya]: activeProto }
        : undefined,
    },
  };

  return {
    result: compactResult,
    patientAddress: payload.patientAddress || '',
    patientContact: payload.patientContact || '',
    diseaseInput: payload.diseaseInput || '',
    selectedAcharya: payload.selectedAcharya || 'charaka',
    confirmedMedicines: payload.confirmedMedicines || {},
    confirmedShodhana: payload.confirmedShodhana || {},
    confirmedInvestigations: payload.confirmedInvestigations || {},
    confirmedModernMedicines: payload.confirmedModernMedicines || {},
  };
}

function mapMedicosPayloadToPrescriptionFields(
  payload: MedicosPrescriptionActionPayload
): {
  diagnosis: string;
  medicines: MedicineItem[];
  dietAdvice: string;
  lifestyleAdvice: string;
  notes: string;
  medicosData: string;
} {
  const acharyaProto =
    payload.result.ayurvedicAnalysis.acharyaProtocols?.[payload.selectedAcharya];
  const allShamana =
    acharyaProto?.shamanaChikitsa && acharyaProto.shamanaChikitsa.length > 0
      ? acharyaProto.shamanaChikitsa
      : payload.result.ayurvedicAnalysis.shamanaChikitsa;
  const activeShamana = allShamana.filter(
    (m) => payload.confirmedMedicines[m.medicineName] !== false
  );

  const medicines: MedicineItem[] = activeShamana.slice(0, 20).map((m) => ({
    name: m.medicineName.slice(0, 120),
    dose: (m.dosage || '').slice(0, 80),
    timing: [m.timing, m.anupana ? `with ${m.anupana}` : '']
      .filter(Boolean)
      .join(' ')
      .slice(0, 80),
    duration: (m.category || 'As directed').slice(0, 80),
  }));

  const cleanDiagnosis = (
    payload.result.ayurvedicAnalysis.vyadhiVinischaya ||
    payload.diseaseInput ||
    'Clinical Evaluation'
  )
    .replace(/\s*[-–—•]?\s*Samprapti Evaluation for[^[\n]*/gi, '')
    .trim()
    .slice(0, 400);

  const pathya = payload.result.ayurvedicAnalysis.pathyaApathya?.pathyaAhara || [];
  const apathya = payload.result.ayurvedicAnalysis.pathyaApathya?.apathyaAhara || [];
  const vihara = payload.result.ayurvedicAnalysis.pathyaApathya?.viharaRules || [];

  const dietParts = [
    pathya.length ? `Pathya (Take): ${pathya.slice(0, 6).join('; ')}` : '',
    apathya.length ? `Apathya (Avoid): ${apathya.slice(0, 6).join('; ')}` : '',
  ].filter(Boolean);

  const dietAdvice = dietParts.join('\n').slice(0, 1500);
  const lifestyleAdvice = vihara.slice(0, 6).join('; ').slice(0, 1500);

  const allShodhana =
    acharyaProto?.shodhanaChikitsa && acharyaProto.shodhanaChikitsa.length > 0
      ? acharyaProto.shodhanaChikitsa
      : payload.result.ayurvedicAnalysis.shodhanaChikitsa;
  const activeShodhana = allShodhana
    .filter((s) => payload.confirmedShodhana[s.procedure] !== false)
    .map((s) => s.procedure);

  const activeInvestigations =
    payload.result.modernMedicineAnalysis.recommendedInvestigations
      .filter((inv) => {
        const key = typeof inv === 'string' ? inv : inv.testName;
        return payload.confirmedInvestigations[key] !== false;
      })
      .map((inv) => (typeof inv === 'string' ? inv : inv.testName));

  const noteLines = [
    `Prakriti: ${payload.patientPrakriti} | Agni: ${payload.patientAgni} | Kostha: ${payload.patientKostha}`,
    acharyaProto?.acharyaName ? `Protocol Authority: ${acharyaProto.acharyaName}` : '',
    activeShodhana.length ? `Shodhana / Panchakarma: ${activeShodhana.join(', ')}` : '',
    activeInvestigations.length
      ? `Investigations Ordered: ${activeInvestigations.join(', ')}`
      : '',
  ].filter(Boolean);

  const snapshot = buildCompactMedicosSnapshot(payload);
  let medicosData = JSON.stringify(snapshot);
  if (medicosData.length > 118000) {
    // Strip heavy optional modern text only if an exceptionally large AI response exceeds Firestore field limit
    const slimSnapshot: MedicosPrescriptionSnapshot = {
      ...snapshot,
      result: {
        ...payload.result,
        ayurvedicAnalysis: {
          ...payload.result.ayurvedicAnalysis,
          acharyaProtocols: acharyaProto
            ? { [payload.selectedAcharya]: acharyaProto }
            : undefined,
          differentialDiagnosis: [],
        },
        modernMedicineAnalysis: {
          ...payload.result.modernMedicineAnalysis,
          differentialDiagnosis: [],
          competingConditions: [],
        },
      },
    };
    medicosData = JSON.stringify(slimSnapshot);
  }

  return {
    diagnosis: cleanDiagnosis || 'Clinical Evaluation',
    medicines,
    dietAdvice,
    lifestyleAdvice,
    notes: noteLines.join('\n').slice(0, 2500),
    medicosData: medicosData.length <= 120000 ? medicosData : '',
  };
}

function parseInitialSnapshot(rx: Prescription | null): MedicosInitialSnapshot | null {
  if (!rx?.medicosData) return null;
  try {
    const parsed = JSON.parse(rx.medicosData) as MedicosPrescriptionSnapshot;
    if (!parsed || typeof parsed !== 'object' || !parsed.result) return null;
    const result = parsed.result as MedicalAnalysisResult;
    if (!result.ayurvedicAnalysis || !result.modernMedicineAnalysis) return null;
    return {
      result,
      patientAddress: parsed.patientAddress || '',
      patientContact: parsed.patientContact || '',
      diseaseInput: parsed.diseaseInput || rx.diagnosis || '',
      selectedAcharya: parsed.selectedAcharya || rx.selectedAcharya || 'charaka',
      confirmedMedicines: parsed.confirmedMedicines || {},
      confirmedShodhana: parsed.confirmedShodhana || {},
      confirmedInvestigations: parsed.confirmedInvestigations || {},
      confirmedModernMedicines: parsed.confirmedModernMedicines || {},
      prakriti: rx.prakriti || 'Vata-Pitta',
      agni: rx.agni || 'Vishamagni',
      kostha: rx.kostha || 'Krura Kostha',
      openPadInitially: rx.status === 'approved',
    };
  } catch {
    return null;
  }
}

export const ConsultationView: React.FC<ConsultationViewProps> = ({
  appointment,
  pastVisits,
  doctor,
  onBack,
  onApproved,
}) => {
  const [loading, setLoading] = useState(true);
  const [existingRx, setExistingRx] = useState<Prescription | null>(null);
  const [patientMessage, setPatientMessage] = useState('');
  const [followUpAmount, setFollowUpAmount] = useState<string>('');
  const [followUpUnit, setFollowUpUnit] = useState<'days' | 'weeks' | 'months'>('days');
  const [savingFollowUp, setSavingFollowUp] = useState(false);
  const [savingMode, setSavingMode] = useState<'draft' | 'approved' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showPastVisits, setShowPastVisits] = useState(false);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  const previousVisits = pastVisits.filter(
    (v) => v.appointmentId !== appointment.appointmentId
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    listDoctorPrescriptions(doctor.doctorId)
      .then((list) => {
        if (!active) return;
        const match = list.find((rx) => rx.appointmentId === appointment.appointmentId) || null;
        if (match) {
          setExistingRx(match);
          if (match.followUpDays && match.followUpDays > 0) {
            if (match.followUpDays % 30 === 0) {
              setFollowUpAmount(String(match.followUpDays / 30));
              setFollowUpUnit('months');
            } else if (match.followUpDays % 7 === 0) {
              setFollowUpAmount(String(match.followUpDays / 7));
              setFollowUpUnit('weeks');
            } else {
              setFollowUpAmount(String(match.followUpDays));
              setFollowUpUnit('days');
            }
          }
        }
      })
      .catch(() => {
        if (active) setError('Could not check existing prescription for this visit.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctor.doctorId, appointment.appointmentId]);

  const computedFollowUp = useMemo(() => {
    const n = Number(followUpAmount);
    if (!Number.isFinite(n) || n <= 0) return { days: 0, label: '', dueIso: '' };
    const mult = followUpUnit === 'months' ? 30 : followUpUnit === 'weeks' ? 7 : 1;
    const days = Math.min(365, Math.round(n * mult));
    const unitLabel =
      n === 1 ? followUpUnit.replace(/s$/, '') : followUpUnit;
    const label = `${Math.round(n)} ${unitLabel}`;
    const dueIso = computeFollowUpDateIso(existingRx?.date || appointment.date, days);
    return { days, label, dueIso };
  }, [followUpAmount, followUpUnit, existingRx?.date, appointment.date]);

  const handleSaveApprovedFollowUp = async () => {
    if (!existingRx) return;
    setSavingFollowUp(true);
    setError(null);
    try {
      await updatePrescriptionFollowUp(
        existingRx.prescriptionId,
        computedFollowUp.days,
        computedFollowUp.label
      );
      setExistingRx((prev) =>
        prev
          ? {
              ...prev,
              followUpDays: computedFollowUp.days,
              followUpDuration: computedFollowUp.label,
            }
          : null
      );
      setNotice(
        computedFollowUp.days > 0
          ? `Re-consultation reminder saved: after ${computedFollowUp.label}.`
          : 'Re-consultation duration cleared.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update follow-up duration.');
    } finally {
      setSavingFollowUp(false);
    }
  };

  const isApproved = existingRx?.status === 'approved';
  const initialSnapshot = useMemo(() => parseInitialSnapshot(existingRx), [existingRx]);

  const doctorInfo = useMemo(
    () => ({
      name: doctor.name,
      degree: doctor.degree,
      regNumber: doctor.registrationNumber,
      clinicName: appointment.clinicName || doctor.clinics[0]?.name || '',
      clinicAddress: appointment.clinicAddress || doctor.clinics[0]?.address || '',
      clinicPhone: appointment.clinicPhone || doctor.clinics[0]?.phone || '',
    }),
    [doctor, appointment]
  );

  const handleMedicosSave = async (
    payload: MedicosPrescriptionActionPayload,
    status: 'draft' | 'approved'
  ) => {
    setError(null);
    setNotice(null);

    const mapped = mapMedicosPayloadToPrescriptionFields(payload);

    if (status === 'approved' && !mapped.diagnosis.trim()) {
      setError('Please select or enter a diagnosis before approving and sending to the patient.');
      return;
    }

    if (status === 'approved' && mapped.medicines.length === 0) {
      setError('Please keep at least one medicine ticked before approving the prescription.');
      return;
    }

    setSavingMode(status);
    try {
      const saved = await savePrescriptionRecord({
        existingId: existingRx?.prescriptionId,
        appointment,
        doctor,
        notes: mapped.notes,
        diagnosis: mapped.diagnosis,
        medicines: mapped.medicines,
        dietAdvice: mapped.dietAdvice,
        lifestyleAdvice: mapped.lifestyleAdvice,
        aiDraftUsed: true,
        prakriti: payload.patientPrakriti,
        agni: payload.patientAgni,
        kostha: payload.patientKostha,
        selectedAcharya: payload.selectedAcharya,
        medicosData: mapped.medicosData,
        followUpDays: computedFollowUp.days > 0 ? computedFollowUp.days : undefined,
        followUpDuration: computedFollowUp.label || undefined,
        status,
      });
      setExistingRx(saved);

      if (status === 'draft') {
        setNotice('Draft saved privately. It is not visible to the patient yet.');
      } else {
        onApproved();
        const recipient = (appointment.patientEmail || '').trim();
        if (!recipient) {
          setNotice(
            'Prescription approved and saved in patient portal. No email address was found on this appointment.'
          );
        } else {
          const emailResult = await triggerPrescriptionEmail(recipient, saved, patientMessage);
          if (emailResult.sent) {
            setNotice(
              `Prescription approved, saved, and emailed to ${recipient} from ayurveez@gmail.com.`
            );
          } else if (!emailResult.configured) {
            setNotice(
              'Prescription approved and saved for the patient in the app. Email delivery requires SMTP_APP_PASSWORD to be configured on the server.'
            );
          } else {
            setNotice(
              `Prescription approved and saved in the app, but email could not be sent: ${emailResult.message}`
            );
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save prescription.');
    } finally {
      setSavingMode(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-4">
        <div className="h-10 w-40 rounded-xl bg-[#F2EBD9] animate-pulse" />
        <div className="h-44 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
        <div className="h-72 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      </div>
    );
  }

  if (!isAppointmentConfirmed(appointment)) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
          Booking not confirmed yet
        </h1>
        <p className="text-sm text-[#355248]">
          Consultation and prescription open only after payment is verified by the Ayurveez admin team.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          Back to queue
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Header & Back */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6650] hover:text-[#0D3B2E] cursor-pointer mb-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to queue</span>
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            Consultation &amp; Prescription
          </h1>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9E7420]">
            {isApproved
              ? 'Approved & visible to patient'
              : existingRx
                ? 'Draft (private)'
                : 'Medicos Assistant Checkup'}
          </p>
        </div>

        {existingRx && (
          <button
            type="button"
            onClick={() => setPrintRx(existingRx)}
            className="self-start inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print / Download PDF</span>
          </button>
        )}
      </div>

      {/* Patient Details Card */}
      <section className="p-6 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#134E3C] border border-[#C49A3B]/50 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-[#D8B45F]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-semibold">{appointment.patientName}</h2>
                <span className="px-2 py-0.5 rounded-md bg-[#134E3C] border border-[#C49A3B]/40 text-[10px] font-bold uppercase tracking-wider text-[#D8B45F]">
                  {appointment.visitType === 'follow_up' ? 'Follow-up' : 'New Registration'}
                </span>
              </div>
              <p className="text-xs text-[#D8B45F] tabular-nums">
                {appointment.patientAge} yrs · {appointment.patientGender}
                {appointment.whatsappNumber || appointment.patientMobile
                  ? ` · +91 ${appointment.whatsappNumber || appointment.patientMobile}`
                  : ''}
                {` · ${formatConsultationModeLabel(appointment.consultationMode)}`}
              </p>
              {(appointment.patientWeightKg || appointment.patientHeightCm || appointment.patientBmi) && (
                <p className="text-[11px] text-[#FAF6EE]/85 tabular-nums mt-0.5">
                  {appointment.patientWeightKg ? `Weight: ${appointment.patientWeightKg} kg` : ''}
                  {appointment.patientWeightKg && appointment.patientHeightCm ? ' · ' : ''}
                  {appointment.patientHeightCm ? `Height: ${appointment.patientHeightCm} cm` : ''}
                  {appointment.patientBmi ? ` · BMI: ${appointment.patientBmi}` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FAF6EE]/90 tabular-nums">
            <CalendarDays className="w-4 h-4 text-[#D8B45F]" />
            <span>
              {appointment.date} · {appointment.slot}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#FAF6EE]/15 text-sm">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D8B45F]">
              Chief complaint / symptoms
            </div>
            <p className="mt-1 text-[#FAF6EE]/95 leading-relaxed">{appointment.symptoms}</p>
            {appointment.symptomDuration && (
              <p className="mt-1.5 text-xs text-[#D8B45F] font-semibold">
                Duration: {appointment.symptomDuration}
              </p>
            )}
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D8B45F]">
              Medical History
            </div>
            <p className="mt-1 text-[#FAF6EE]/85 leading-relaxed">
              {appointment.medicalHistory || 'None provided'}
            </p>
          </div>
        </div>
      </section>

      {/* Past Visits with this Doctor */}
      <section className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPastVisits((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAF6EE]"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D3B2E]">
            <History className="w-4 h-4 text-[#9E7420]" />
            <span>Past visits with you ({previousVisits.length})</span>
          </span>
          {showPastVisits ? (
            <ChevronUp className="w-4 h-4 text-[#4A645B]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#4A645B]" />
          )}
        </button>
        {showPastVisits && (
          <div className="px-5 pb-4 pt-1 border-t border-[#E4D9BE] space-y-2.5">
            {previousVisits.length === 0 ? (
              <p className="text-xs text-[#4A645B] py-2">
                First recorded visit for this patient with you.
              </p>
            ) : (
              previousVisits.map((visit) => (
                <div
                  key={visit.appointmentId}
                  className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] text-xs space-y-1"
                >
                  <div className="font-semibold text-[#0D3B2E] tabular-nums">
                    {visit.date} · {visit.slot} · {visit.status}
                  </div>
                  <p className="text-[#355248]">{visit.symptoms}</p>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Re-consultation / Follow-up Duration Box */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0D3B2E]">
              Re-consultation / Follow-up Duration
            </h3>
            <p className="text-xs text-[#4A645B]">
              Set after how long the patient should revisit (shown in Patients &amp; Prescription for WhatsApp reminders).
            </p>
          </div>
          {computedFollowUp.dueIso && (
            <span className="px-2.5 py-1 rounded-lg bg-[#E3EFEA] border border-[#1B6650]/30 text-xs font-semibold text-[#1B6650] tabular-nums">
              Due: {formatDisplayDate(computedFollowUp.dueIso)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: '7 days', n: '7', u: 'days' as const },
            { label: '14 days', n: '14', u: 'days' as const },
            { label: '1 month', n: '1', u: 'months' as const },
            { label: '3 months', n: '3', u: 'months' as const },
          ].map((preset) => {
            const active = followUpAmount === preset.n && followUpUnit === preset.u;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setFollowUpAmount(preset.n);
                  setFollowUpUnit(preset.u);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                    : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={365}
              value={followUpAmount}
              onChange={(e) => setFollowUpAmount(e.target.value)}
              placeholder="Custom"
              className="w-24 px-3 py-1.5 rounded-lg bg-white border border-[#E4D9BE] text-sm text-[#102A22] tabular-nums"
            />
            <select
              value={followUpUnit}
              onChange={(e) => setFollowUpUnit(e.target.value as 'days' | 'weeks' | 'months')}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E]"
            >
              <option value="days">Days</option>
              <option value="weeks">Weeks</option>
              <option value="months">Months</option>
            </select>
          </div>

          {isApproved && existingRx && (
            <button
              type="button"
              disabled={savingFollowUp}
              onClick={() => void handleSaveApprovedFollowUp()}
              className="px-4 py-1.5 rounded-lg bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingFollowUp ? 'Saving...' : 'Save Reminder'}
            </button>
          )}
        </div>
      </section>

      {/* Optional Personal Email Message */}
      {!isApproved && (
        <section className="p-4 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-xs font-semibold text-[#0D3B2E] shrink-0">
            Email note for patient (optional)
          </label>
          <input
            type="text"
            value={patientMessage}
            onChange={(e) => setPatientMessage(e.target.value)}
            placeholder={`Sent to ${appointment.patientEmail || 'patient'} with the approved prescription...`}
            className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]"
          />
        </section>
      )}

      {/* Status & Error Banners */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-4 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1B6650] shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Approved Read-only Prescription Pad View */}
      {isApproved && existingRx && initialSnapshot ? (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium">
              This prescription is approved and visible in {appointment.patientName}&apos;s portal.
            </span>
            <button
              type="button"
              onClick={() => setPrintRx(existingRx)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
          </div>
          <PrescriptionPadView
            result={initialSnapshot.result}
            patientName={existingRx.patientName}
            patientAddress={initialSnapshot.patientAddress || ''}
            patientContact={initialSnapshot.patientContact || appointment.patientMobile || ''}
            patientAge={existingRx.patientAge}
            patientGender={existingRx.patientGender}
            patientPrakriti={initialSnapshot.prakriti || existingRx.prakriti || 'Vata-Pitta'}
            patientAgni={initialSnapshot.agni || existingRx.agni || 'Vishamagni'}
            patientKostha={initialSnapshot.kostha || existingRx.kostha || 'Krura Kostha'}
            diseaseInput={initialSnapshot.diseaseInput}
            confirmedMedicines={initialSnapshot.confirmedMedicines}
            confirmedShodhana={initialSnapshot.confirmedShodhana}
            confirmedInvestigations={initialSnapshot.confirmedInvestigations}
            confirmedModernMedicines={initialSnapshot.confirmedModernMedicines}
            selectedAcharya={initialSnapshot.selectedAcharya}
            onBack={onBack}
            backLabel="Back to queue"
            dateOverride={existingRx.date}
            doctorInfo={doctorInfo}
            customFooterNote="Official Ayurvedic teleconsultation prescription verified and approved by the consulting physician. In case of emergency, please visit the nearest hospital."
            isEmbedded
          />
        </div>
      ) : isApproved && existingRx ? (
        <div className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                {existingRx.diagnosis}
              </h2>
              <p className="text-xs text-[#4A645B] mt-0.5">
                Approved prescription · {existingRx.medicines.length} medicine(s)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPrintRx(existingRx)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#D8B45F]" />
              <span>View / Print Prescription Pad</span>
            </button>
          </div>
        </div>
      ) : (
        /* Full Exact Medicos Assistant Clinical Checkup Flow */
        <RaviAssistantView
          key={appointment.appointmentId}
          initialPatient={{
            name: appointment.patientName,
            contact: appointment.patientMobile || appointment.whatsappNumber || '',
            age: appointment.patientAge,
            gender: appointment.patientGender,
            symptoms: appointment.symptoms,
            notes: appointment.medicalHistory || '',
          }}
          initialSnapshot={initialSnapshot}
          doctorInfo={doctorInfo}
          dateOverride={appointment.date}
          customFooterNote="Official Ayurvedic teleconsultation prescription verified and approved by the consulting physician. In case of emergency, please visit the nearest hospital."
          onSaveDraftPrescription={(p) => handleMedicosSave(p, 'draft')}
          saveDraftBusy={savingMode === 'draft'}
          onApprovePrescription={(p) => handleMedicosSave(p, 'approved')}
          approveBusy={savingMode === 'approved'}
          approveLabel="Approve & Send to Patient"
          hideHeading
        />
      )}

      {printRx && (
        <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />
      )}
    </div>
  );
};
