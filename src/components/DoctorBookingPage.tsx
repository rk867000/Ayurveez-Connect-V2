import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  AlertCircle,
  Video,
  Phone,
  Building2,
  Copy,
  Check,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  bookAppointmentAtomic,
  getBookedSlotsForDate,
  getDoctorBySlug,
  getPlatformSettings,
  requestServerPaymentQuote,
} from '../lib/firestoreService';
import {
  AYURVEEZ_PAY_CONFIG,
  buildAyurveezPayCheckoutUrl,
  calculateBmi,
  formatConsultationModeLabel,
  formatDisplayDate,
  formatInr,
  getMaxBookingIso,
  getScheduleForMode,
  getTodayIso,
  getWeekdayShort,
  isAfterMaxBookingDate,
  isPastDate,
  isSlotBookable,
  isSlotInPast,
  isSlotWithinLeadWindow,
  MIN_BOOKING_LEAD_HOURS,
  toIsoDate,
  type Appointment,
  type ConsultationMode,
  type DoctorPublic,
  type OnlineCallType,
  type PaymentQuote,
  type PlatformSettings,
} from '../lib/types';
import type { AppRoute } from './ShellHeader';

interface DoctorBookingPageProps {
  slug: string;
  navigate: (next: AppRoute) => void;
}

interface CheckoutDraft {
  selectedDate: string;
  selectedSlot: string;
  consultationMode: ConsultationMode;
  onlineCallType?: OnlineCallType;
  selectedClinicIdx: number;
  patientName: string;
  patientEmail: string;
  whatsappNumber: string;
  patientAge: string;
  heightUnit: 'cm' | 'ft';
  patientHeightCm: string;
  patientHeightFt: string;
  patientHeightIn: string;
  patientWeightKg: string;
  patientGender: 'Female' | 'Male' | 'Other';
  visitType?: 'new' | 'follow_up';
  symptomDuration?: string;
  symptoms: string;
  medicalHistory: string;
  consentGiven: boolean;
  messageConsent: boolean;
  paymentQuote: PaymentQuote;
}

function getDraftStorageKey(slug: string): string {
  return `avz_pending_checkout_${slug}`;
}

function formatBookingError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const trimmed = raw.trim();
  if (!trimmed) return 'Unable to submit booking payment. Please try again.';
  let extracted = trimmed;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        extracted = parsed.error.trim();
      }
    } catch {
      // Keep raw message
    }
  }
  const lower = extracted.toLowerCase();
  if (lower.includes('offline') || lower.includes('network')) {
    return 'Network connection interrupted while starting checkout. Please check your internet and click "Pay Now" again.';
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'Your payment quote or session could not be verified. Please refresh your booking step and try again, or contact ayurveez@gmail.com.';
  }
  if (lower.includes('timed out')) {
    return 'Checkout request took too long. Please check your connection and click "Pay Now" again.';
  }
  return extracted;
}

export const DoctorBookingPage: React.FC<DoctorBookingPageProps> = ({ slug, navigate }) => {
  const { user, profile, signInWithGoogle } = useAuth();
  const [doctor, setDoctor] = useState<DoctorPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const datePickerRef = useRef<HTMLDivElement | null>(null);
  const initializedDefaultDateRef = useRef(false);
  const [takenSlots, setTakenSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [consultationMode, setConsultationMode] = useState<ConsultationMode>('online');
  const [onlineCallType, setOnlineCallType] = useState<OnlineCallType>('video');
  const [selectedClinicIdx, setSelectedClinicIdx] = useState(0);

  const [patientName, setPatientName] = useState(profile?.displayName || user?.displayName || '');
  const [patientEmail, setPatientEmail] = useState(profile?.email || user?.email || '');
  const [whatsappNumber, setWhatsappNumber] = useState(() =>
    (profile?.mobile || '').replace(/\D/g, '').slice(-10)
  );
  const [patientAge, setPatientAge] = useState(profile?.age ? String(profile.age) : '');
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>('cm');
  const [patientHeightCm, setPatientHeightCm] = useState('');
  const [patientHeightFt, setPatientHeightFt] = useState('');
  const [patientHeightIn, setPatientHeightIn] = useState('');
  const [patientWeightKg, setPatientWeightKg] = useState('');
  const [patientGender, setPatientGender] = useState<'Female' | 'Male' | 'Other'>(
    (profile?.gender as 'Female' | 'Male' | 'Other') || 'Female'
  );
  const [visitType, setVisitType] = useState<'new' | 'follow_up'>('new');
  const [symptomDuration, setSymptomDuration] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [messageConsent, setMessageConsent] = useState(false);

  // Payment step state
  const [step, setStep] = useState<'form' | 'payment'>('form');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [paymentQuote, setPaymentQuote] = useState<PaymentQuote | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [booking, setBooking] = useState(false);
  const [submittedApt, setSubmittedApt] = useState<Appointment | null>(null);
  const submittingPaidRef = useRef(false);
  const restoredSlotRef = useRef<string | null>(null);
  const restoredDraftRef = useRef(false);
  const paymentErrorRef = useRef<HTMLDivElement | null>(null);

  const saveCheckoutDraft = () => {
    if (!paymentQuote) return;
    try {
      const draft: CheckoutDraft = {
        selectedDate,
        selectedSlot,
        consultationMode,
        onlineCallType,
        selectedClinicIdx,
        patientName,
        patientEmail,
        whatsappNumber,
        patientAge,
        heightUnit,
        patientHeightCm,
        patientHeightFt,
        patientHeightIn,
        patientWeightKg,
        patientGender,
        visitType,
        symptomDuration,
        symptoms,
        medicalHistory,
        consentGiven,
        messageConsent,
        paymentQuote,
      };
      window.sessionStorage.setItem(getDraftStorageKey(slug), JSON.stringify(draft));
    } catch {
      // Ignore storage quota/privacy mode failures
    }
  };

  const clearCheckoutDraft = () => {
    try {
      window.sessionStorage.removeItem(getDraftStorageKey(slug));
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDoctorBySlug(slug)
      .then((d) => {
        if (!active) return;
        if (!d || d.approvalStatus !== 'approved') {
          setDoctor(null);
          setError('This doctor profile is not currently accepting public bookings.');
        } else {
          setDoctor(d);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError('Could not load doctor profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!doctor || restoredDraftRef.current) return;
    restoredDraftRef.current = true;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('step') !== 'payment') return;
      const raw = window.sessionStorage.getItem(getDraftStorageKey(slug));
      if (!raw) return;
      const draft = JSON.parse(raw) as Partial<CheckoutDraft>;
      if (
        !draft.paymentQuote ||
        typeof draft.paymentQuote.expiresAtMs !== 'number' ||
        draft.paymentQuote.expiresAtMs <= Date.now() ||
        typeof draft.paymentQuote.discountAmount !== 'number'
      ) {
        clearCheckoutDraft();
        return;
      }
      initializedDefaultDateRef.current = true;
      if (draft.selectedDate) setSelectedDate(draft.selectedDate);
      if (draft.selectedSlot) {
        restoredSlotRef.current = draft.selectedSlot;
        setSelectedSlot(draft.selectedSlot);
      }
      if (
        draft.consultationMode === 'clinic' ||
        draft.consultationMode === 'online' ||
        draft.consultationMode === 'panchkarma'
      ) {
        setConsultationMode(draft.consultationMode);
      }
      if (draft.onlineCallType === 'video' || draft.onlineCallType === 'phone') {
        setOnlineCallType(draft.onlineCallType);
      }
      if (typeof draft.selectedClinicIdx === 'number') setSelectedClinicIdx(draft.selectedClinicIdx);
      if (draft.patientName) setPatientName(draft.patientName);
      if (draft.patientEmail) setPatientEmail(draft.patientEmail);
      if (draft.whatsappNumber) setWhatsappNumber(draft.whatsappNumber);
      if (draft.patientAge) setPatientAge(draft.patientAge);
      if (draft.heightUnit === 'cm' || draft.heightUnit === 'ft') setHeightUnit(draft.heightUnit);
      if (draft.patientHeightCm) setPatientHeightCm(draft.patientHeightCm);
      if (draft.patientHeightFt) setPatientHeightFt(draft.patientHeightFt);
      if (draft.patientHeightIn) setPatientHeightIn(draft.patientHeightIn);
      if (draft.patientWeightKg) setPatientWeightKg(draft.patientWeightKg);
      if (draft.patientGender) setPatientGender(draft.patientGender);
      if (draft.visitType === 'new' || draft.visitType === 'follow_up') {
        setVisitType(draft.visitType);
      }
      if (draft.symptomDuration) setSymptomDuration(draft.symptomDuration);
      if (draft.symptoms) setSymptoms(draft.symptoms);
      if (draft.medicalHistory) setMedicalHistory(draft.medicalHistory);
      if (typeof draft.consentGiven === 'boolean') setConsentGiven(draft.consentGiven);
      if (typeof draft.messageConsent === 'boolean') setMessageConsent(draft.messageConsent);
      setPaymentQuote(draft.paymentQuote);
      setStep('payment');
    } catch {
      // Ignore malformed draft
    }
  }, [doctor, slug]);

  useEffect(() => {
    if (!doctor) return;
    let active = true;
    setLoadingSlots(true);
    if (restoredSlotRef.current) {
      setSelectedSlot(restoredSlotRef.current);
      restoredSlotRef.current = null;
    } else {
      setSelectedSlot('');
    }
    getBookedSlotsForDate(doctor.doctorId, selectedDate)
      .then((slots) => {
        if (active) setTakenSlots(slots);
      })
      .catch(() => {
        if (active) setTakenSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [doctor, selectedDate]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const modeClinics = React.useMemo(() => {
    if (!doctor) return [];
    const base = [...(doctor.clinics || [])];
    if (
      consultationMode === 'panchkarma' &&
      doctor.runsPanchkarmaClinic &&
      !doctor.panchkarmaClinicSameAsMain &&
      doctor.panchkarmaClinic?.name?.trim()
    ) {
      const exists = base.some(
        (c) => c.name.trim().toLowerCase() === doctor.panchkarmaClinic!.name.trim().toLowerCase()
      );
      if (!exists) base.unshift(doctor.panchkarmaClinic);
    }
    return base;
  }, [doctor, consultationMode]);

  useEffect(() => {
    if (!doctor) return;
    if (consultationMode !== 'clinic' && consultationMode !== 'panchkarma') return;
    const preferredName = doctor.scheduleByMode?.[consultationMode]?.clinicName?.trim().toLowerCase();
    if (!preferredName) return;
    const matchIdx = modeClinics.findIndex((c) => c.name.trim().toLowerCase() === preferredName);
    if (matchIdx >= 0 && matchIdx !== selectedClinicIdx) {
      setSelectedClinicIdx(matchIdx);
    }
  }, [doctor, consultationMode, modeClinics, selectedClinicIdx]);

  useEffect(() => {
    if (!calendarOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [calendarOpen]);

  // Automatically pick the first upcoming date with a slot at least 6 hours ahead
  useEffect(() => {
    if (!doctor) return;
    const schedule = getScheduleForMode(doctor, consultationMode);
    const currentNow = new Date();
    const maxIso = getMaxBookingIso(currentNow);
    const currentWd = getWeekdayShort(selectedDate);
    const currentDateOk =
      initializedDefaultDateRef.current &&
      !isPastDate(selectedDate, currentNow) &&
      !isAfterMaxBookingDate(selectedDate, currentNow) &&
      (!schedule.availableDays.length || schedule.availableDays.includes(currentWd)) &&
      schedule.timeSlots.some((s) => isSlotBookable(selectedDate, s, currentNow));
    if (currentDateOk) return;
    initializedDefaultDateRef.current = true;
    for (let offset = 0; offset < 32; offset++) {
      const candidate = new Date(
        currentNow.getFullYear(),
        currentNow.getMonth(),
        currentNow.getDate() + offset
      );
      const iso = toIsoDate(candidate.getFullYear(), candidate.getMonth(), candidate.getDate());
      if (iso > maxIso) break;
      const wd = getWeekdayShort(iso);
      const dayOk = !schedule.availableDays.length || schedule.availableDays.includes(wd);
      if (!dayOk) continue;
      const hasOpenSlot = schedule.timeSlots.some((s) => isSlotBookable(iso, s, currentNow));
      if (hasOpenSlot) {
        setSelectedDate(iso);
        setCalendarMonth({ year: candidate.getFullYear(), month: candidate.getMonth() });
        break;
      }
    }
  }, [doctor, consultationMode]);

  useEffect(() => {
    if (step === 'form' && selectedSlot && !isSlotBookable(selectedDate, selectedSlot, now)) {
      setSelectedSlot('');
    }
  }, [now, selectedDate, selectedSlot, step]);

  useEffect(() => {
    if (profile?.displayName && !patientName) setPatientName(profile.displayName);
    if ((profile?.email || user?.email) && !patientEmail) {
      setPatientEmail(profile?.email || user?.email || '');
    }
    if (profile?.mobile && !whatsappNumber) {
      setWhatsappNumber(profile.mobile.replace(/\D/g, '').slice(-10));
    }
    if (profile?.age && !patientAge) setPatientAge(String(profile.age));
  }, [profile, user, patientName, patientEmail, whatsappNumber, patientAge]);

  // Load live Ayurveez Connect payment settings and persist checkout draft on Step 2
  useEffect(() => {
    if (step !== 'payment') return;
    if (paymentQuote && !submittedApt) {
      saveCheckoutDraft();
    }
    let active = true;
    getPlatformSettings()
      .then((settings) => {
        if (active) setPlatformSettings(settings);
      })
      .catch(() => {
        // Fallback to default AYURVEEZ_PAYMENT_DETAILS constants
      });
    return () => {
      active = false;
    };
  }, [step, paymentQuote, submittedApt]);

  const switchHeightUnit = (next: 'cm' | 'ft') => {
    if (next === heightUnit) return;
    if (next === 'ft') {
      const cm = Number(patientHeightCm);
      if (Number.isFinite(cm) && cm > 0) {
        const totalInches = cm / 2.54;
        const ft = Math.floor(totalInches / 12);
        const inches = Math.round((totalInches - ft * 12) * 10) / 10;
        setPatientHeightFt(String(ft));
        setPatientHeightIn(inches > 0 ? String(inches) : '0');
      } else {
        setPatientHeightFt('');
        setPatientHeightIn('');
      }
    } else {
      const ft = Number(patientHeightFt) || 0;
      const inches = Number(patientHeightIn) || 0;
      if (ft > 0 || inches > 0) {
        const cm = Math.round((ft * 12 + inches) * 2.54 * 10) / 10;
        setPatientHeightCm(String(cm));
      } else {
        setPatientHeightCm('');
      }
    }
    setHeightUnit(next);
  };

  const getEffectiveHeightCm = (): string => {
    if (heightUnit === 'cm') return patientHeightCm;
    const ft = patientHeightFt.trim() ? Number(patientHeightFt) : 0;
    const inches = patientHeightIn.trim() ? Number(patientHeightIn) : 0;
    if (!Number.isFinite(ft) || !Number.isFinite(inches) || (ft <= 0 && inches <= 0)) return '';
    return String(Math.round((ft * 12 + inches) * 2.54 * 10) / 10);
  };

  const copyValue = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const validateForm = (): string | null => {
    const freshNow = new Date();
    if (isPastDate(selectedDate, freshNow)) {
      return 'Cannot book a date in the past. Please choose an upcoming date.';
    }
    if (isAfterMaxBookingDate(selectedDate, freshNow)) {
      return 'Bookings are only open up to 1 upcoming month.';
    }
    if (!selectedSlot) {
      return 'Please pick an available time slot.';
    }
    if (isSlotInPast(selectedDate, selectedSlot, freshNow)) {
      setNow(freshNow);
      setSelectedSlot('');
      return 'That time slot has already passed. Please pick an upcoming time slot.';
    }
    if (isSlotWithinLeadWindow(selectedDate, selectedSlot, freshNow, MIN_BOOKING_LEAD_HOURS)) {
      setNow(freshNow);
      setSelectedSlot('');
      return `Only slots at least ${MIN_BOOKING_LEAD_HOURS} hours ahead can be booked. Please pick a later time slot.`;
    }
    if (!patientName.trim() || !patientAge || Number(patientAge) <= 0) {
      return 'Please enter your name and valid age.';
    }
    const cleanEmail = patientEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return 'Please enter a valid email address to receive your booking ID and meeting link.';
    }
    const cleanWhatsapp = whatsappNumber.replace(/\D/g, '');
    if (cleanWhatsapp.length !== 10) {
      return 'Please enter a valid 10-digit WhatsApp number so the doctor can send your consultation updates and revisit reminders.';
    }
    if (symptoms.trim().length < 2) {
      return 'Please describe your chief complaint / symptoms.';
    }
    if (!symptomDuration.trim()) {
      return 'Please enter the duration of your disease or symptoms (e.g., 2 weeks, 3 months).';
    }
    if (!consentGiven) {
      return 'Please confirm teleconsultation consent before continuing.';
    }
    if (!messageConsent) {
      return 'Please give consent to receive your booking ID and meeting link via email and WhatsApp.';
    }
    return null;
  };

  const fetchQuoteAndProceed = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!doctor || !user) return;
    const validationErr = validateForm();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setQuoteLoading(true);
    setError(null);
    try {
      const videoFee = doctor.videoConsultationFee ?? doctor.consultationFee ?? 0;
      const phoneFee = doctor.phoneConsultationFee ?? doctor.consultationFee ?? 0;
      const feeEstimate =
        consultationMode === 'online'
          ? onlineCallType === 'phone'
            ? phoneFee
            : videoFee
          : (doctor.consultationFee ?? 0);
      const quote = await requestServerPaymentQuote({
        doctorId: doctor.doctorId,
        consultationFeeEstimate: feeEstimate,
        consultationMode,
        onlineCallType: consultationMode === 'online' ? onlineCallType : undefined,
        date: selectedDate,
        slot: selectedSlot,
      });
      setPaymentQuote(quote);
      setStep('payment');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to calculate payment amount right now.'
      );
    } finally {
      setQuoteLoading(false);
    }
  };

  const handlePayNow = async () => {
    if (!doctor || !user || !paymentQuote || submittingPaidRef.current) return;
    submittingPaidRef.current = true;
    setBooking(true);
    setError(null);
    try {
      const isClinicVisit = consultationMode === 'clinic' || consultationMode === 'panchkarma';
      const clinic = isClinicVisit
        ? modeClinics[selectedClinicIdx] || modeClinics[0] || null
        : null;
      const effectiveHeightStr = getEffectiveHeightCm();
      const computedBmi = calculateBmi(patientWeightKg, effectiveHeightStr);
      const parsedHeight = effectiveHeightStr.trim() ? Number(effectiveHeightStr) : undefined;
      const parsedWeight = patientWeightKg.trim() ? Number(patientWeightKg) : undefined;
      const cleanWhatsapp = whatsappNumber.replace(/\D/g, '').slice(-10);

      await bookAppointmentAtomic({
        doctor,
        clinic,
        consultationMode,
        onlineCallType: consultationMode === 'online' ? onlineCallType : undefined,
        patientId: user.uid,
        patientName: patientName.trim(),
        patientEmail: patientEmail.trim().toLowerCase(),
        patientMobile: cleanWhatsapp,
        whatsappNumber: cleanWhatsapp,
        messageConsent: true,
        patientAge: Number(patientAge),
        patientHeightCm: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : undefined,
        patientWeightKg: parsedWeight && Number.isFinite(parsedWeight) ? parsedWeight : undefined,
        patientBmi: computedBmi ? computedBmi.value : undefined,
        patientGender,
        visitType,
        symptomDuration: symptomDuration.trim(),
        symptoms: symptoms.trim(),
        medicalHistory: medicalHistory.trim(),
        date: selectedDate,
        slot: selectedSlot,
        consentGiven: true,
        paymentQuote,
      });

      clearCheckoutDraft();

      const returnUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}/my-appointments`
          : AYURVEEZ_PAY_CONFIG.defaultReturnUrl;

      const checkoutUrl = buildAyurveezPayCheckoutUrl({
        title: `${doctor.name} Consultation (${paymentQuote.bookingId})`,
        amount: paymentQuote.totalPayable,
        gatewayBaseUrl: platformSettings?.gatewayBaseUrl,
        returnUrl,
      });

      // Replace the current history entry with My Appointments so pressing Back from checkout goes there
      window.history.replaceState({}, '', '/my-appointments');
      window.location.assign(checkoutUrl);
    } catch (err) {
      const friendlyMsg = formatBookingError(err);
      setError(friendlyMsg);
      if (friendlyMsg.includes('just been booked')) {
        const refreshed = await getBookedSlotsForDate(doctor.doctorId, selectedDate).catch(() => []);
        setTakenSlots(refreshed);
        setStep('form');
        if (window.location.search.includes('step=payment')) {
          window.history.replaceState({}, '', `/dr/${slug}`);
        }
      } else {
        window.setTimeout(() => {
          paymentErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      }
      submittingPaidRef.current = false;
      setBooking(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="h-64 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      </div>
    );
  }

  if (!doctor) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">Doctor unavailable</h1>
        <p className="text-sm text-[#4A645B]">{error || 'No verified doctor matches this link.'}</p>
        <button
          type="button"
          onClick={() => navigate({ view: 'find_doctor' })}
          className="px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          Browse verified doctors
        </button>
      </div>
    );
  }

  if (submittedApt) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-[#FDF4DF] border border-[#C49A3B]/50 flex items-center justify-center mx-auto">
            <Clock className="w-7 h-7 text-[#9E7420]" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            Payment submitted
          </h1>
          <p className="text-sm text-[#2C4A3F] leading-relaxed bg-[#E3EFEA] border border-[#1B6650]/30 p-4 rounded-xl font-medium">
            We are verifying your payment. This generally takes 3-4 hours. Your booking ID and
            meeting link will be sent to your email and WhatsApp.
          </p>

          <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-sm text-[#2C4A3F] space-y-1.5 text-left">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E4D9BE]">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                Booking ID
              </span>
              <span className="font-mono font-bold text-[#0D3B2E]">
                {submittedApt.bookingId || submittedApt.appointmentId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Doctor</span>
              <span className="font-semibold text-[#0D3B2E]">{submittedApt.doctorName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Date &amp; Time</span>
              <span className="tabular-nums font-medium">
                {formatDisplayDate(submittedApt.date)} · {submittedApt.slot}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Mode</span>
              <span className="font-semibold text-[#1B6650]">
                {formatConsultationModeLabel(submittedApt.consultationMode)}
              </span>
            </div>
            {(submittedApt.consultationMode === 'clinic' ||
              submittedApt.consultationMode === 'panchkarma') &&
              submittedApt.clinicName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#4A645B]">Clinic</span>
                  <span className="text-right font-medium">{submittedApt.clinicName}</span>
                </div>
              )}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E4D9BE]">
              <span className="text-xs font-semibold text-[#0D3B2E]">Total Paid</span>
              <span className="font-mono font-bold text-[#0D3B2E] tabular-nums">
                {formatInr(submittedApt.totalPayable)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Updates sent to</span>
              <span className="text-xs text-right text-[#0D3B2E]">
                {submittedApt.patientEmail} · +91 {submittedApt.whatsappNumber}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate({ view: 'my_appointments' })}
            className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer"
          >
            View My Appointments
          </button>
        </div>
      </div>
    );
  }

  const todayIso = getTodayIso(now);
  const maxBookingIso = getMaxBookingIso(now);
  const [maxYear, maxMonth] = maxBookingIso.split('-').map((n) => Number(n));
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const canGoPrevMonth =
    calendarMonth.year > currentYear ||
    (calendarMonth.year === currentYear && calendarMonth.month > currentMonth);
  const canGoNextMonth =
    calendarMonth.year < maxYear ||
    (calendarMonth.year === maxYear && calendarMonth.month < maxMonth - 1);

  const monthLabel = new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString(
    'en-IN',
    { month: 'long', year: 'numeric' }
  );

  const firstDay = new Date(calendarMonth.year, calendarMonth.month, 1).getDay();
  const daysInMonth = new Date(calendarMonth.year, calendarMonth.month + 1, 0).getDate();
  const calendarCells: ({ iso: string; day: number } | null)[] = [];
  for (let i = 0; i < firstDay; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push({ iso: toIsoDate(calendarMonth.year, calendarMonth.month, d), day: d });
  }

  const activeSchedule = getScheduleForMode(doctor, consultationMode);
  const activeAvailableDays = activeSchedule.availableDays;
  const activeTimeSlots = activeSchedule.timeSlots;
  const weekday = getWeekdayShort(selectedDate);
  const isDayAvailable = !activeAvailableDays.length || activeAvailableDays.includes(weekday);
  const noBookableSlotsToday =
    selectedDate === todayIso &&
    activeTimeSlots.length > 0 &&
    activeTimeSlots.every((slot) => !isSlotBookable(selectedDate, slot, now));

  const goPrevMonth = () => {
    if (!canGoPrevMonth) return;
    setCalendarMonth((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goNextMonth = () => {
    if (!canGoNextMonth) return;
    setCalendarMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const inputCls =
    'w-full px-4 py-3 rounded-xl bg-white border border-[#E4D9BE] text-base text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';
  const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5';

  const videoFeeDisplay = doctor.videoConsultationFee ?? doctor.consultationFee ?? 0;
  const phoneFeeDisplay = doctor.phoneConsultationFee ?? doctor.consultationFee ?? 0;

  return (
    <div
      className={`${
        step === 'payment' ? 'max-w-5xl' : 'max-w-3xl'
      } mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6 transition-all`}
    >
      <button
        type="button"
        onClick={() => {
          if (step === 'payment') {
            setStep('form');
            if (window.location.search.includes('step=payment')) {
              window.history.replaceState({}, '', `/dr/${slug}`);
            }
          } else {
            navigate({ view: 'find_doctor' });
          }
        }}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D3B2E] hover:underline cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        {step === 'payment' ? 'Back to booking details' : 'All verified doctors'}
      </button>

      {/* Doctor Profile Card */}
      <section className="rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] p-6 sm:p-8 flex flex-col sm:flex-row gap-5 items-start">
        {doctor.photoURL ? (
          <img
            src={doctor.photoURL}
            alt={doctor.name}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-[#C49A3B] shrink-0"
          />
        ) : (
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-[#134E3C] text-[#D8B45F] flex items-center justify-center font-display text-4xl font-semibold shrink-0 border border-[#C49A3B]/50">
            {doctor.name.charAt(0)}
          </div>
        )}
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#D8B45F]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Verified Ayurvedic Doctor
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold">{doctor.name}</h1>
          <p className="text-sm text-[#D6E4DE]">
            {doctor.degree}
            {doctor.specialization ? ` · ${doctor.specialization}` : ''}
          </p>
          <p className="text-xs text-[#B6CFC5] tabular-nums">
            {doctor.experienceYears} years exp · Reg: {doctor.registrationNumber} ({doctor.stateCouncil})
          </p>
          {doctor.bio && (
            <p className="text-sm text-[#E9F2EE] pt-2 leading-relaxed">{doctor.bio}</p>
          )}
        </div>
      </section>

      {/* Sign-in gate */}
      {!user ? (
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-4">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0D3B2E]">
            Sign in to book your consultation
          </h2>
          <p className="text-sm text-[#355248] max-w-md mx-auto">
            Use your Google account to reserve a private time slot with {doctor.name} and receive your digital prescription.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle('patient')}
            className="w-full sm:w-auto px-8 py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer"
          >
            Continue with Google
          </button>
        </div>
      ) : step === 'payment' && paymentQuote ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Payment Checkout Section */}
          <div className="lg:col-span-7 rounded-2xl overflow-hidden bg-white border border-[#D8CEB3] shadow-lg">
            <div className="bg-[#0D3B2E] text-[#FAF6EE] px-5 sm:px-6 py-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#134E3C] border border-[#D8B45F]/50 flex items-center justify-center font-display text-xl font-bold text-[#D8B45F] shrink-0">
                    A
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8B45F]">
                      {AYURVEEZ_PAY_CONFIG.businessName}
                    </p>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold leading-tight truncate">
                      Payment Checkout
                    </h2>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] uppercase tracking-wider text-[#B6CFC5]">Amount Due</div>
                  <div className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-[#FAF6EE]">
                    {formatInr(paymentQuote.totalPayable)}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-[#FAF6EE]/15 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#B6CFC5]">Order / Booking ID</span>
                <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#FAF6EE] bg-[#134E3C] px-2.5 py-1 rounded-lg border border-[#FAF6EE]/15">
                  <span>{paymentQuote.bookingId}</span>
                  <button
                    type="button"
                    onClick={() => copyValue('bookingId', paymentQuote.bookingId)}
                    aria-label="Copy booking ID"
                    className="text-[#D8B45F] cursor-pointer"
                  >
                    {copiedKey === 'bookingId' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </span>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-5 bg-[#FDFBF6]">
              <div className="rounded-xl bg-white border border-[#E4D9BE] p-4 sm:p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9E7420]">
                    Exact Payable Amount
                  </p>
                  <p className="text-xs text-[#5A736A] mt-0.5">
                    Includes a disclosed {formatInr(paymentQuote.discountAmount ?? paymentQuote.matchingAmount)} unique-payment discount for faster verification
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-2xl font-bold text-[#0D3B2E] tabular-nums">
                    {formatInr(paymentQuote.totalPayable)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue('amount', paymentQuote.totalPayable.toFixed(2))}
                    aria-label="Copy exact amount"
                    className="p-2 rounded-lg bg-[#F2EBD9] text-[#0D3B2E] hover:bg-[#E4D9BE] cursor-pointer"
                  >
                    {copiedKey === 'amount' ? (
                      <Check className="w-4 h-4 text-[#1B6650]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FDF4DF] border border-[#C49A3B]/40 flex items-start gap-2.5 text-xs text-[#5E440C]">
                <ShieldCheck className="w-4 h-4 text-[#9E7420] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  A unique discount of{' '}
                  <strong>−{formatInr(paymentQuote.discountAmount ?? paymentQuote.matchingAmount)}</strong>{' '}
                  has been subtracted so your final payable amount (
                  <strong>{formatInr(paymentQuote.totalPayable)}</strong>) is unique across all active
                  orders for instant bank verification. Going back from checkout takes you straight to{' '}
                  <strong>My Appointments</strong>.
                </p>
              </div>

              {error && (
                <div
                  ref={paymentErrorRef}
                  role="alert"
                  className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  disabled={booking || quoteLoading}
                  onClick={() => void handlePayNow()}
                  className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors shadow-sm"
                >
                  <Lock className="w-4 h-4 text-[#D8B45F]" />
                  <span>{booking ? 'Opening checkout...' : 'Pay Now'}</span>
                </button>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A736A]">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1B6650]" />
                    256-bit secured checkout
                  </span>
                  <span>Redirects back to My Appointments</span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Order Summary & Price Breakout */}
          <aside className="lg:col-span-5 rounded-2xl bg-white border border-[#D8CEB3] shadow-sm p-5 sm:p-6 space-y-5 lg:sticky lg:top-24">
            <div className="pb-3 border-b border-[#E4D9BE] flex items-center justify-between gap-2">
              <h3 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                Order Summary
              </h3>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9E7420]">
                Step 2 of 2
              </span>
            </div>

            {/* Order Details */}
            <div className="divide-y divide-[#F0E9D8] text-sm">
              <div className="py-2.5 flex items-start justify-between gap-3">
                <span className="text-xs text-[#5A736A] shrink-0">Doctor</span>
                <span className="font-semibold text-[#0D3B2E] text-right">
                  {doctor.name}
                  {doctor.degree ? (
                    <span className="block text-xs font-normal text-[#4A645B]">{doctor.degree}</span>
                  ) : null}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-xs text-[#5A736A]">Consultation Type</span>
                <span className="font-medium text-[#1B6650] text-right">
                  {consultationMode === 'online'
                    ? `Online · ${onlineCallType === 'phone' ? 'Phone Call' : 'Video Call'}`
                    : formatConsultationModeLabel(consultationMode)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-xs text-[#5A736A]">Visit Type</span>
                <span className="font-medium text-[#0D3B2E] text-right">
                  {visitType === 'follow_up' ? 'Follow-up' : 'New Registration'}
                </span>
              </div>
              {(consultationMode === 'clinic' || consultationMode === 'panchkarma') &&
                modeClinics[selectedClinicIdx] && (
                  <div className="py-2.5 flex items-start justify-between gap-3">
                    <span className="text-xs text-[#5A736A] shrink-0">Clinic</span>
                    <span className="font-medium text-[#0D3B2E] text-right">
                      {modeClinics[selectedClinicIdx].name}
                    </span>
                  </div>
                )}
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-xs text-[#5A736A]">Date &amp; Slot</span>
                <span className="font-semibold text-[#0D3B2E] tabular-nums text-right">
                  {formatDisplayDate(selectedDate)} · {selectedSlot}
                </span>
              </div>
              <div className="py-2.5 flex items-start justify-between gap-3">
                <span className="text-xs text-[#5A736A] shrink-0">Patient</span>
                <span className="font-medium text-[#0D3B2E] text-right">
                  {patientName.trim()} ({patientAge} yrs · {patientGender})
                  <span className="block text-xs font-normal text-[#5A736A] break-all">
                    {patientEmail.trim()} · +91 {whatsappNumber}
                  </span>
                </span>
              </div>
            </div>

            {/* Price Breakout */}
            <div className="rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] p-4 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#9E7420]">
                Price Breakout
              </div>
              <div className="space-y-2 text-sm text-[#2C4A3F]">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    Consultation fee
                    {consultationMode === 'online'
                      ? ` (${onlineCallType === 'phone' ? 'Phone' : 'Video'})`
                      : ''}
                  </span>
                  <span className="font-mono font-medium text-[#0D3B2E] tabular-nums">
                    {formatInr(paymentQuote.consultationFee)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Platform fee ({paymentQuote.platformFeePct}%)</span>
                  <span className="font-mono font-medium text-[#0D3B2E] tabular-nums">
                    {formatInr(paymentQuote.platformFee)}
                  </span>
                </div>
                {(paymentQuote.discountAmount ?? paymentQuote.matchingAmount ?? 0) > 0 && (
                  <div className="flex items-center justify-between gap-2 text-[#1B6650]">
                    <span>
                      Unique payment discount{' '}
                      <span className="text-[11px] text-[#4A645B]">
                        (
                        {paymentQuote.discountPaise ??
                          Math.round(
                            (paymentQuote.discountAmount ?? paymentQuote.matchingAmount ?? 0) * 100
                          )}{' '}
                        paise off)
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-[#1B6650] tabular-nums">
                      −{formatInr(paymentQuote.discountAmount ?? paymentQuote.matchingAmount)}
                    </span>
                  </div>
                )}
                <div className="pt-3 mt-1 border-t border-dashed border-[#D8CEB3] flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#0D3B2E]">Total Payable</span>
                  <span className="font-mono text-xl font-bold text-[#0D3B2E] tabular-nums">
                    {formatInr(paymentQuote.totalPayable)}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <form
          onSubmit={fetchQuoteAndProceed}
          className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
              Reserve your slot
            </h2>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9E7420]">
              Step 1 of 2
            </span>
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Consultation Type Dropdown */}
          <div>
            <label htmlFor="consultation-mode-select" className={labelCls}>
              Consultation type
            </label>
            <div className="relative">
              <select
                id="consultation-mode-select"
                value={consultationMode}
                onChange={(e) => {
                  const nextMode = e.target.value as ConsultationMode;
                  setError(null);
                  setConsultationMode(nextMode);
                  setSelectedSlot('');
                }}
                className={`${inputCls} font-semibold text-[#0D3B2E] appearance-none pr-10 cursor-pointer`}
              >
                <option value="online">Online Consultation (Video / Phone call)</option>
                <option value="clinic" disabled={!doctor.clinics.length && !doctor.scheduleByMode?.clinic?.timeSlots?.length}>
                  Clinic Visit{!doctor.clinics.length && !doctor.scheduleByMode?.clinic?.timeSlots?.length ? ' (No clinic listed)' : ' (In-person)'}
                </option>
                <option value="panchkarma">Panchkarma Slot (Therapy booking)</option>
              </select>
              <ChevronRight className="w-4 h-4 text-[#0D3B2E] rotate-90 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
            </div>
            <p className="text-xs text-[#4A645B] mt-1.5 inline-flex items-center gap-1.5">
              {consultationMode === 'online' ? (
                <>
                  <Video className="w-3.5 h-3.5 text-[#1B6650]" />
                  <span>Video or phone call from home · showing online schedule</span>
                </>
              ) : consultationMode === 'clinic' ? (
                <>
                  <Building2 className="w-3.5 h-3.5 text-[#1B6650]" />
                  <span>In-person consultation at the doctor&apos;s clinic</span>
                </>
              ) : (
                <>
                  <CalendarDays className="w-3.5 h-3.5 text-[#9E7420]" />
                  <span>Dedicated Panchkarma therapy slot · choose your clinic and preferred timing</span>
                </>
              )}
            </p>
          </div>

          {/* Online Consultation Call Type Choice (Video vs Phone with doctor-set prices) */}
          {consultationMode === 'online' && (
            <div className="space-y-2">
              <label className={labelCls}>Choose online consultation mode</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setOnlineCallType('video')}
                  className={`p-4 rounded-xl border text-left cursor-pointer transition-all flex items-center justify-between gap-3 ${
                    onlineCallType === 'video'
                      ? 'bg-[#E3EFEA] border-[#0D3B2E] ring-1 ring-[#0D3B2E]/20'
                      : 'bg-white border-[#E4D9BE] hover:border-[#C49A3B]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        onlineCallType === 'video'
                          ? 'bg-[#0D3B2E] text-[#D8B45F]'
                          : 'bg-[#FAF6EE] text-[#0D3B2E] border border-[#E4D9BE]'
                      }`}
                    >
                      <Video className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0D3B2E]">Video Call</div>
                      <div className="text-[11px] text-[#4A645B]">Face-to-face consultation</div>
                    </div>
                  </div>
                  <span className="font-mono text-base font-bold text-[#0D3B2E] tabular-nums shrink-0">
                    ₹{videoFeeDisplay}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setOnlineCallType('phone')}
                  className={`p-4 rounded-xl border text-left cursor-pointer transition-all flex items-center justify-between gap-3 ${
                    onlineCallType === 'phone'
                      ? 'bg-[#E3EFEA] border-[#0D3B2E] ring-1 ring-[#0D3B2E]/20'
                      : 'bg-white border-[#E4D9BE] hover:border-[#C49A3B]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        onlineCallType === 'phone'
                          ? 'bg-[#0D3B2E] text-[#D8B45F]'
                          : 'bg-[#FAF6EE] text-[#0D3B2E] border border-[#E4D9BE]'
                      }`}
                    >
                      <Phone className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0D3B2E]">Phone Call</div>
                      <div className="text-[11px] text-[#4A645B]">Audio consultation call</div>
                    </div>
                  </div>
                  <span className="font-mono text-base font-bold text-[#0D3B2E] tabular-nums shrink-0">
                    ₹{phoneFeeDisplay}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Clinic Selection — for Clinic Visit or Panchkarma Slot */}
          {(consultationMode === 'clinic' || consultationMode === 'panchkarma') &&
            modeClinics.length > 0 && (
              <div>
                <label className={labelCls}>Choose clinic / location</label>
                <div className="space-y-2">
                  {modeClinics.map((c, idx) => (
                    <button
                      key={`${c.name}-${idx}`}
                      type="button"
                      onClick={() => setSelectedClinicIdx(idx)}
                      className={`w-full text-left p-4 rounded-xl border cursor-pointer transition-colors ${
                        selectedClinicIdx === idx
                          ? 'bg-[#E3EFEA] border-[#0D3B2E]'
                          : 'bg-white border-[#E4D9BE]'
                      }`}
                    >
                      <div className="text-sm font-semibold text-[#0D3B2E]">{c.name}</div>
                      <div className="text-xs text-[#4A645B] inline-flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 shrink-0" />
                        {c.address} {c.timings ? `· ${c.timings}` : ''}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

          {/* Date Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div ref={datePickerRef} className="relative">
              <label className={labelCls}>
                <CalendarDays className="w-3.5 h-3.5 inline mr-1" />
                Pick date
              </label>
              <button
                type="button"
                aria-expanded={calendarOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  const [sy, sm] = selectedDate.split('-').map(Number);
                  if (!calendarOpen && sy && sm) {
                    setCalendarMonth({ year: sy, month: sm - 1 });
                  }
                  setCalendarOpen((prev) => !prev);
                }}
                className={`${inputCls} tabular-nums flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#0D3B2E]`}
              >
                <span className="font-medium text-[#0D3B2E]">
                  {formatDisplayDate(selectedDate)}
                </span>
                <CalendarDays className="w-4 h-4 text-[#1B6650] shrink-0" />
              </button>

              {calendarOpen && (
                <div
                  role="dialog"
                  aria-label="Choose appointment date"
                  className="absolute left-0 top-full mt-2 z-30 w-[300px] sm:w-[320px] max-w-[calc(100vw-3rem)] rounded-2xl bg-white border border-[#E4D9BE] shadow-xl p-4"
                >
                  <div className="flex items-center justify-between mb-3">
                    <button
                      type="button"
                      onClick={goPrevMonth}
                      disabled={!canGoPrevMonth}
                      aria-label="Previous month"
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                        canGoPrevMonth
                          ? 'border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#FAF6EE] cursor-pointer'
                          : 'border-[#ECE6D8] text-[#B8B1A2] opacity-40 cursor-not-allowed'
                      }`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-sm font-semibold text-[#0D3B2E]">{monthLabel}</span>
                    <button
                      type="button"
                      onClick={goNextMonth}
                      disabled={!canGoNextMonth}
                      aria-label="Next month"
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                        canGoNextMonth
                          ? 'border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#FAF6EE] cursor-pointer'
                          : 'border-[#ECE6D8] text-[#B8B1A2] opacity-40 cursor-not-allowed'
                      }`}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 mb-1 text-center">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                      <div
                        key={d}
                        className="text-[11px] font-semibold uppercase tracking-wide text-[#5A736A] py-1"
                      >
                        {d}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {calendarCells.map((cell, idx) => {
                      if (!cell) return <div key={`empty-${idx}`} />;
                      const past = isPastDate(cell.iso, now);
                      const beyondMax = isAfterMaxBookingDate(cell.iso, now);
                      const wd = getWeekdayShort(cell.iso);
                      const doctorOff =
                        activeAvailableDays.length > 0 && !activeAvailableDays.includes(wd);
                      const isToday = cell.iso === todayIso;
                      const isSelected = cell.iso === selectedDate;
                      const disabled = past || beyondMax || doctorOff;

                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setError(null);
                            setSelectedDate(cell.iso);
                            setCalendarOpen(false);
                          }}
                          title={
                            past
                              ? 'Past date (unavailable)'
                              : beyondMax
                                ? 'Bookings open up to 1 upcoming month only'
                                : doctorOff
                                  ? `Doctor unavailable on ${wd}`
                                  : formatDisplayDate(cell.iso)
                          }
                          className={`h-9 rounded-lg text-xs tabular-nums transition-all border ${
                            past
                              ? 'bg-[#F2EDE1] text-[#9A9385] border-transparent opacity-35 blur-[0.45px] line-through cursor-not-allowed'
                              : beyondMax
                                ? 'bg-[#F5F2EA] text-[#A8A194] border-transparent opacity-35 blur-[0.35px] cursor-not-allowed'
                                : doctorOff
                                  ? 'bg-[#FAF6EE] text-[#9E9789] border-dashed border-[#DFD8C8] opacity-45 cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E] font-bold ring-2 ring-[#C49A3B]/60 cursor-pointer'
                                    : isToday
                                      ? 'bg-[#FDF4DF] text-[#0D3B2E] border-[#C49A3B] font-bold hover:bg-[#0D3B2E]/10 cursor-pointer'
                                      : 'bg-white text-[#0D3B2E] border-[#E4D9BE] font-semibold hover:border-[#0D3B2E] hover:bg-[#E3EFEA] cursor-pointer'
                          }`}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-xs text-[#4A645B] mt-1">
                Available days ({formatConsultationModeLabel(consultationMode)}):{' '}
                {activeAvailableDays.join(', ') || 'All days'} · Up to{' '}
                {formatDisplayDate(maxBookingIso)}
              </p>
            </div>
          </div>

          {/* Slot Picker (strictly >= 6 hours ahead) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className={labelCls}>
                <Clock className="w-3.5 h-3.5 inline mr-1" />
                Pick time slot (at least {MIN_BOOKING_LEAD_HOURS} hours ahead)
              </label>
              <span className="text-[11px] font-medium text-[#5A736A] tabular-nums">
                Now: {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            {!isDayAvailable ? (
              <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-sm text-[#7A3E1D]">
                Doctor is not available on {weekday}. Please choose another day.
              </div>
            ) : loadingSlots ? (
              <div className="h-12 rounded-xl bg-[#F2EBD9] animate-pulse" />
            ) : (
              <>
                {noBookableSlotsToday && (
                  <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-xs font-medium text-[#7A3E1D]">
                    No slots remain at least {MIN_BOOKING_LEAD_HOURS} hours ahead today. Please choose tomorrow or an upcoming date.
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {activeTimeSlots.map((slot) => {
                    const taken = takenSlots.includes(slot);
                    const past = isSlotInPast(selectedDate, slot, now);
                    const tooSoon = !past && isSlotWithinLeadWindow(selectedDate, slot, now, MIN_BOOKING_LEAD_HOURS);
                    const disabled = taken || past || tooSoon;
                    const active = !disabled && selectedSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setError(null);
                          setSelectedSlot(slot);
                        }}
                        title={
                          past
                            ? 'This time slot has already passed'
                            : tooSoon
                              ? `Requires at least ${MIN_BOOKING_LEAD_HOURS} hours notice`
                              : taken
                                ? 'Already booked'
                                : `Select ${slot}`
                        }
                        className={`py-2.5 px-2 rounded-xl border tabular-nums transition-all flex flex-col items-center justify-center ${
                          past || tooSoon
                            ? 'bg-[#EFEBE0] text-[#9A9385] border-[#DED7C6] opacity-40 blur-[0.4px] cursor-not-allowed'
                            : taken
                              ? 'bg-[#EAE4D6] text-[#7D7668] border-[#DCD4C2] opacity-60 cursor-not-allowed'
                              : active
                                ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E] cursor-pointer shadow-xs'
                                : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E] cursor-pointer'
                        }`}
                      >
                        <span className={`text-sm font-semibold ${disabled ? 'line-through' : ''}`}>
                          {slot}
                        </span>
                        {past && (
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">Passed</span>
                        )}
                        {tooSoon && (
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">&lt; 6h notice</span>
                        )}
                        {!past && !tooSoon && taken && (
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">Booked</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Patient Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Patient name *</label>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Email ID *</label>
              <input
                type="email"
                value={patientEmail}
                onChange={(e) => setPatientEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>WhatsApp number (10 digits) *</label>
              <div className="flex items-center">
                <span className="px-3 py-3 rounded-l-xl bg-[#F2EBD9] border border-r-0 border-[#E4D9BE] text-sm font-semibold text-[#0D3B2E]">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  className={`${inputCls} rounded-l-none tabular-nums`}
                  required
                />
              </div>
              <p className="text-[11px] text-[#5A736A] mt-1">
                Required &amp; saved to your profile for booking confirmation and follow-up reminders.
              </p>
            </div>
            <div>
              <label className={labelCls}>Age (years) *</label>
              <input
                type="number"
                min={0}
                max={120}
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Gender</label>
              <select
                value={patientGender}
                onChange={(e) => setPatientGender(e.target.value as 'Female' | 'Male' | 'Other')}
                className={inputCls}
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Weight (kg)</label>
                <input
                  type="number"
                  min={1}
                  max={400}
                  step="0.1"
                  value={patientWeightKg}
                  onChange={(e) => setPatientWeightKg(e.target.value)}
                  placeholder="68"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#355248]">
                    Height ({heightUnit})
                  </label>
                  <div className="inline-flex rounded-lg border border-[#E4D9BE] bg-[#F2EBD9] p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => switchHeightUnit('cm')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                        heightUnit === 'cm'
                          ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                          : 'text-[#355248] hover:text-[#0D3B2E]'
                      }`}
                    >
                      cm
                    </button>
                    <button
                      type="button"
                      onClick={() => switchHeightUnit('ft')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                        heightUnit === 'ft'
                          ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                          : 'text-[#355248] hover:text-[#0D3B2E]'
                      }`}
                    >
                      ft
                    </button>
                  </div>
                </div>
                {heightUnit === 'cm' ? (
                  <input
                    type="number"
                    min={30}
                    max={300}
                    step="0.1"
                    value={patientHeightCm}
                    onChange={(e) => setPatientHeightCm(e.target.value)}
                    placeholder="170"
                    className={`${inputCls} tabular-nums`}
                  />
                ) : (
                  <div className="space-y-1">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="relative">
                        <input
                          type="number"
                          min={1}
                          max={9}
                          step="1"
                          value={patientHeightFt}
                          onChange={(e) => setPatientHeightFt(e.target.value)}
                          placeholder="5"
                          aria-label="Height in feet"
                          className={`${inputCls} pr-8 tabular-nums`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#5A736A]">
                          ft
                        </span>
                      </div>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={11.9}
                          step="0.5"
                          value={patientHeightIn}
                          onChange={(e) => setPatientHeightIn(e.target.value)}
                          placeholder="7"
                          aria-label="Height in inches"
                          className={`${inputCls} pr-8 tabular-nums`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#5A736A]">
                          in
                        </span>
                      </div>
                    </div>
                    {getEffectiveHeightCm() && (
                      <div className="text-[10px] text-[#5A736A] tabular-nums">
                        = {getEffectiveHeightCm()} cm
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {(() => {
            const bmi = calculateBmi(patientWeightKg, getEffectiveHeightCm());
            if (!bmi) return null;
            return (
              <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0D3B2E]">
                  Calculated BMI: <span className="text-sm tabular-nums">{bmi.value}</span> kg/m²
                </span>
                <span className="font-semibold text-[#1B6650]">{bmi.category}</span>
              </div>
            );
          })()}

          {/* Visit Type: New Registration vs Follow-up */}
          <div>
            <label className={labelCls}>Visit type *</label>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  { id: 'new', label: 'New Registration', desc: 'First consultation with this doctor' },
                  { id: 'follow_up', label: 'Follow-up Visit', desc: 'Re-consultation / review visit' },
                ] as const
              ).map((opt) => {
                const active = visitType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVisitType(opt.id)}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#E3EFEA] border-[#0D3B2E] ring-1 ring-[#0D3B2E]'
                        : 'bg-white border-[#E4D9BE] hover:border-[#0D3B2E]/60'
                    }`}
                  >
                    <div className="text-sm font-semibold text-[#0D3B2E]">{opt.label}</div>
                    <div className="text-[11px] text-[#5A736A] mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={labelCls}>Chief complaint / symptoms *</label>
              <textarea
                rows={3}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="Describe your main complaints (e.g., knee pain and stiffness, acidity, hair fall)..."
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Duration of disease / symptoms *</label>
              <input
                type="text"
                maxLength={120}
                value={symptomDuration}
                onChange={(e) => setSymptomDuration(e.target.value)}
                placeholder="e.g., 2 weeks, 3 months, 1 year"
                className={inputCls}
                required
              />
              <p className="text-[11px] text-[#5A736A] mt-1">
                How long have you had these symptoms?
              </p>
            </div>
          </div>

          <div>
            <label className={labelCls}>Past medical history &amp; allergies (optional)</label>
            <textarea
              rows={2}
              value={medicalHistory}
              onChange={(e) => setMedicalHistory(e.target.value)}
              placeholder="Ongoing medicines, diabetes, BP, allergies..."
              className={inputCls}
            />
          </div>

          <div className="space-y-3">
            <label className="flex items-start gap-3 p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] cursor-pointer text-xs text-[#2C4A3F] leading-relaxed">
              <input
                type="checkbox"
                checked={messageConsent}
                onChange={(e) => setMessageConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#0D3B2E] cursor-pointer"
              />
              <span>
                I consent to receive my booking ID, payment verification status, and consultation
                meeting link on my email and WhatsApp number.
              </span>
            </label>

            <label className="flex items-start gap-3 p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] cursor-pointer text-xs text-[#2C4A3F] leading-relaxed">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#0D3B2E] cursor-pointer"
              />
              <span>
                I consent to an Ayurvedic consultation with {doctor.name} and understand that
                emergency conditions require immediate in-person hospital care.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={quoteLoading || !selectedSlot}
            className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer disabled:opacity-50 transition-colors"
          >
            {quoteLoading ? 'Please wait...' : 'Continue to Payment'}
          </button>
        </form>
      )}
    </div>
  );
};
