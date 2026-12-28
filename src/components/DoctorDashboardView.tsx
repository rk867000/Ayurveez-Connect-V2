import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Check,
  Share2,
  Clock,
  Users,
  Video,
  Stethoscope,
  Lock,
  Search,
  MessageCircle,
  CalendarDays,
  FileText,
  User,
  Filter,
  ArrowUpDown,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  getDoctorPrivate,
  listDoctorAppointments,
  listDoctorPrescriptions,
  listDoctorTeamMembers,
  listDoctorTeamPayments,
  updateAppointmentByDoctor,
  updatePrescriptionFollowUp,
} from '../lib/firestoreService';
import {
  buildPatientFollowUpWhatsAppUrl,
  computeFollowUpDateIso,
  daysUntilDate,
  formatConsultationModeLabel,
  formatDisplayDate,
  formatInr,
  getCurrentMonthKey,
  getDoctorFacingStatusLabel,
  getTeamMemberDueStatus,
  getTodayIso,
  isAppointmentConfirmed,
  stripSampleDraftLabel,
  type Appointment,
  type AppointmentStatus,
  type Prescription,
} from '../lib/types';
import type { AppRoute } from './ShellHeader';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';

interface DoctorDashboardViewProps {
  tab: 'dashboard' | 'queue' | 'prescriptions' | 'clinics' | 'link';
  navigate: (next: AppRoute) => void;
  onOpenConsultation: (appointment: Appointment, allForPatient: Appointment[]) => void;
}

interface TreatedPatientRow {
  key: string;
  appointmentId?: string;
  patientName: string;
  patientPhone: string;
  patientAge?: number;
  patientGender?: string;
  bookingId?: string;
  visitDate: string;
  diagnosis: string;
  complaint: string;
  rx?: Prescription;
  followUpDays?: number;
  followUpDuration?: string;
  followUpDueIso?: string;
}

export const DoctorDashboardView: React.FC<DoctorDashboardViewProps> = ({
  tab,
  navigate,
  onOpenConsultation,
}) => {
  const { doctorProfile } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [doctorWhatsApp, setDoctorWhatsApp] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkInputs, setLinkInputs] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);
  const [patientSearch, setPatientSearch] = useState('');
  const [patientFilter, setPatientFilter] = useState<
    'all' | 'overdue' | 'due_today' | 'due_7d' | 'no_timer' | 'rx_approved' | 'rx_saved' | 'consulted'
  >('all');
  const [patientSort, setPatientSort] = useState<
    'latest' | 'oldest' | 'due_soonest' | 'name_asc' | 'name_desc'
  >('latest');
  const [savingTimerRxId, setSavingTimerRxId] = useState<string | null>(null);
  const [teamDueCount, setTeamDueCount] = useState(0);
  const [teamDueTotal, setTeamDueTotal] = useState(0);

  useEffect(() => {
    if (!doctorProfile || doctorProfile.approvalStatus !== 'approved') {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      listDoctorAppointments(doctorProfile.doctorId),
      listDoctorPrescriptions(doctorProfile.doctorId),
      getDoctorPrivate(doctorProfile.doctorId).catch(() => null),
      listDoctorTeamMembers(doctorProfile.doctorId).catch(() => []),
      listDoctorTeamPayments(doctorProfile.doctorId).catch(() => []),
    ])
      .then(([apts, rxs, priv, team, payments]) => {
        if (!active) return;
        setAppointments(apts);
        setPrescriptions(rxs);
        setDoctorWhatsApp(priv?.whatsappNumber || priv?.mobile || '');
        const monthKey = getCurrentMonthKey();
        const dueMembers = team
          .map((m) => getTeamMemberDueStatus(m, payments, monthKey))
          .filter(
            (s) => s.status === 'overdue' || s.status === 'due_today' || s.status === 'due_soon'
          );
        setTeamDueCount(dueMembers.length);
        setTeamDueTotal(dueMembers.reduce((sum, s) => sum + s.remainingAmount, 0));
        const initLinks: Record<string, string> = {};
        apts.forEach((a) => {
          initLinks[a.appointmentId] = a.consultationLink || '';
        });
        setLinkInputs(initLinks);
        setError(null);
      })
      .catch(() => {
        if (active) setError('Could not load clinic queue right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctorProfile]);

  const treatedPatients = useMemo<TreatedPatientRow[]>(() => {
    const aptById = new Map<string, Appointment>();
    appointments.forEach((a) => aptById.set(a.appointmentId, a));
    const seenAptIds = new Set<string>();
    const rows: TreatedPatientRow[] = [];

    prescriptions.forEach((rx) => {
      const apt = aptById.get(rx.appointmentId);
      if (rx.appointmentId) seenAptIds.add(rx.appointmentId);
      const followUpDueIso =
        rx.followUpDays && rx.followUpDays > 0
          ? computeFollowUpDateIso(rx.date, rx.followUpDays)
          : undefined;
      rows.push({
        key: `rx_${rx.prescriptionId}`,
        appointmentId: rx.appointmentId,
        patientName: rx.patientName,
        patientPhone: apt?.whatsappNumber || apt?.patientMobile || '',
        patientAge: rx.patientAge ?? apt?.patientAge,
        patientGender: rx.patientGender || apt?.patientGender,
        bookingId: apt?.bookingId,
        visitDate: rx.date,
        diagnosis: rx.diagnosis || '',
        complaint: apt?.symptoms || '',
        rx,
        followUpDays: rx.followUpDays,
        followUpDuration: rx.followUpDuration,
        followUpDueIso: followUpDueIso || undefined,
      });
    });

    appointments.forEach((apt) => {
      if (seenAptIds.has(apt.appointmentId)) return;
      if (apt.status === 'done' || apt.status === 'in_consultation') {
        rows.push({
          key: `apt_${apt.appointmentId}`,
          appointmentId: apt.appointmentId,
          patientName: apt.patientName,
          patientPhone: apt.whatsappNumber || apt.patientMobile || '',
          patientAge: apt.patientAge,
          patientGender: apt.patientGender,
          bookingId: apt.bookingId,
          visitDate: apt.date,
          diagnosis: '',
          complaint: apt.symptoms || '',
        });
      }
    });

    return rows.sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  }, [appointments, prescriptions]);

  const filteredTreatedPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    const filtered = treatedPatients.filter((p) => {
      if (q) {
        const hay = [
          p.patientName,
          p.patientPhone,
          p.diagnosis,
          p.complaint,
          p.bookingId || '',
          p.visitDate,
          p.followUpDuration || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const daysLeft = p.followUpDueIso ? daysUntilDate(p.followUpDueIso) : null;
      switch (patientFilter) {
        case 'overdue':
          return daysLeft !== null && daysLeft < 0;
        case 'due_today':
          return daysLeft !== null && daysLeft === 0;
        case 'due_7d':
          return daysLeft !== null && daysLeft >= 0 && daysLeft <= 7;
        case 'no_timer':
          return !p.followUpDueIso;
        case 'rx_approved':
          return p.rx?.status === 'approved';
        case 'rx_saved':
          return p.rx?.status === 'draft';
        case 'consulted':
          return !p.rx;
        default:
          return true;
      }
    });

    return [...filtered].sort((a, b) => {
      if (patientSort === 'oldest') {
        return a.visitDate.localeCompare(b.visitDate);
      }
      if (patientSort === 'due_soonest') {
        if (!a.followUpDueIso && !b.followUpDueIso) {
          return b.visitDate.localeCompare(a.visitDate);
        }
        if (!a.followUpDueIso) return 1;
        if (!b.followUpDueIso) return -1;
        return a.followUpDueIso.localeCompare(b.followUpDueIso);
      }
      if (patientSort === 'name_asc') {
        return a.patientName.localeCompare(b.patientName);
      }
      if (patientSort === 'name_desc') {
        return b.patientName.localeCompare(a.patientName);
      }
      return b.visitDate.localeCompare(a.visitDate);
    });
  }, [treatedPatients, patientSearch, patientFilter, patientSort]);

  if (!doctorProfile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
          Complete doctor registration
        </h1>
        <p className="text-sm text-[#355248]">
          Submit your BAMS credentials and clinic details to activate your doctor dashboard.
        </p>
        <button
          type="button"
          onClick={() => navigate({ view: 'join_doctor' })}
          className="px-6 py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          Start 3-Step Registration
        </button>
      </div>
    );
  }

  if (doctorProfile.approvalStatus !== 'approved') {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center space-y-4">
        <Clock className="w-10 h-10 text-[#C49A3B] mx-auto" />
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
          {doctorProfile.approvalStatus === 'pending'
            ? 'Approval pending'
            : 'Application needs attention'}
        </h1>
        <p className="text-sm text-[#355248]">
          {doctorProfile.approvalStatus === 'pending'
            ? 'Unapproved doctors cannot view patients or appear publicly. Once an admin approves your certificate, your dashboard and booking link will open automatically.'
            : doctorProfile.rejectionReason || 'Please update and resubmit your doctor registration.'}
        </p>
        {doctorProfile.approvalStatus === 'rejected' && (
          <button
            type="button"
            onClick={() => navigate({ view: 'join_doctor' })}
            className="px-6 py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
          >
            Update Application
          </button>
        )}
      </div>
    );
  }

  const today = getTodayIso();
  const todayApts = appointments.filter((a) => a.date === today && a.status !== 'cancelled');
  const waitingCount = todayApts.filter((a) => a.status === 'waiting').length;
  const bookingUrl = `${window.location.origin}/dr/${doctorProfile.slug}`;

  const copyLink = () => {
    navigator.clipboard?.writeText(bookingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareLink = async () => {
    if (navigator.share) {
      await navigator
        .share({
          title: `${doctorProfile.name} — Ayurveez Connect`,
          text: `Book an Ayurvedic teleconsultation with ${doctorProfile.name}`,
          url: bookingUrl,
        })
        .catch(() => copyLink());
    } else {
      copyLink();
    }
  };

  const handleStatusChange = async (aptId: string, status: AppointmentStatus) => {
    setSavingId(aptId);
    try {
      await updateAppointmentByDoctor(aptId, { status });
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === aptId ? { ...a, status } : a))
      );
    } catch {
      setError('Could not update status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveLink = async (aptId: string) => {
    setSavingId(aptId);
    try {
      const link = (linkInputs[aptId] || '').trim();
      await updateAppointmentByDoctor(aptId, { consultationLink: link });
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === aptId ? { ...a, consultationLink: link } : a))
      );
      setSavedMsg('Consultation link saved for patient.');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch {
      setError('Could not save consultation link.');
    } finally {
      setSavingId(null);
    }
  };

  const handleQuickFollowUp = async (rx: Prescription, days: number, label: string) => {
    setSavingTimerRxId(rx.prescriptionId);
    setError(null);
    try {
      await updatePrescriptionFollowUp(rx.prescriptionId, days, label);
      setPrescriptions((prev) =>
        prev.map((item) =>
          item.prescriptionId === rx.prescriptionId
            ? { ...item, followUpDays: days, followUpDuration: label }
            : item
        )
      );
      setSavedMsg(`Revisit reminder set to ${label} for ${rx.patientName}.`);
      setTimeout(() => setSavedMsg(null), 2500);
    } catch {
      setError('Could not update revisit reminder timer.');
    } finally {
      setSavingTimerRxId(null);
    }
  };

  const queueToShow =
    tab === 'queue' ? todayApts : appointments.filter((a) => a.status !== 'cancelled');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
          {doctorProfile.name} · {doctorProfile.degree}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
          {tab === 'dashboard'
            ? 'Doctor Dashboard'
            : tab === 'queue'
              ? "Today's queue"
              : tab === 'prescriptions'
                ? 'Patients & Prescription'
                : tab === 'clinics'
                  ? 'My Clinics'
                  : 'My booking link'}
        </h1>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium">
          {savedMsg}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Dashboard KPIs & Booking Link */}
      {(tab === 'dashboard' || tab === 'link') && (
        <div className="space-y-5">
          {tab === 'dashboard' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-6 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE]">
                  <div className="text-xs uppercase tracking-wider text-[#D8B45F] font-semibold">
                    Today's total
                  </div>
                  <div className="font-display text-5xl font-semibold tabular-nums mt-1">
                    {todayApts.length}
                  </div>
                </div>
                <div className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E]">
                  <div className="text-xs uppercase tracking-wider text-[#9E7420] font-semibold">
                    Waiting now
                  </div>
                  <div className="font-display text-5xl font-semibold tabular-nums mt-1">
                    {waitingCount}
                  </div>
                </div>
              </div>

              {teamDueCount > 0 && (
                <button
                  type="button"
                  onClick={() => navigate({ view: 'doctor_team' })}
                  className="w-full p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer hover:bg-amber-100/70 transition-colors"
                >
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-900">
                      Team Salary Due Reminder
                    </div>
                    <p className="text-sm text-amber-950 font-medium mt-0.5">
                      {teamDueCount} team {teamDueCount === 1 ? 'member has' : 'members have'} salary due or overdue ({formatInr(teamDueTotal)} pending).
                    </p>
                  </div>
                  <span className="px-4 py-2 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold shrink-0">
                    Open Team Manage
                  </span>
                </button>
              )}
            </div>
          )}

          <section className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                Your unique booking link
              </div>
              <p className="font-mono text-sm sm:text-base text-[#0D3B2E] break-all">
                {bookingUrl}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C]"
              >
                {copied ? <Check className="w-4 h-4 text-[#D8B45F]" /> : <Copy className="w-4 h-4 text-[#D8B45F]" />}
                <span>{copied ? 'Copied' : 'Copy link'}</span>
              </button>
              <button
                type="button"
                onClick={() => void shareLink()}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-sm font-semibold cursor-pointer hover:bg-[#0D3B2E]/5"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Queue List */}
      {(tab === 'dashboard' || tab === 'queue') && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h2 className="font-display text-2xl font-semibold text-[#0D3B2E] inline-flex items-center gap-2">
              <Users className="w-5 h-5 text-[#9E7420]" />
              {tab === 'queue' ? `Queue for ${today}` : 'Upcoming & recent queue'}
            </h2>
            <p className="text-[11px] text-[#5A736A]">
              View only · Payment verification is managed by Ayurveez admin
            </p>
          </div>

          {loading ? (
            <div className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ) : queueToShow.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center text-sm text-[#4A645B]">
              No appointments booked yet. Share your booking link with patients.
            </div>
          ) : (
            <div className="space-y-3">
              {queueToShow.map((apt) => {
                const confirmed = isAppointmentConfirmed(apt);
                const statusBadge = getDoctorFacingStatusLabel(apt);
                return (
                  <article
                    key={apt.appointmentId}
                    className={`p-5 rounded-2xl border space-y-4 ${
                      confirmed
                        ? 'bg-[#FDFBF6] border-[#E4D9BE]'
                        : 'bg-[#FDFBF6]/80 border-[#C49A3B]/40'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[#0D3B2E]">
                            {apt.patientName}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
                              confirmed
                                ? 'bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30'
                                : 'bg-[#FDF4DF] text-[#9E7420] border-[#C49A3B]/40'
                            }`}
                          >
                            {statusBadge}
                          </span>
                          <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-white text-[#0D3B2E] border-[#E4D9BE]">
                            {apt.visitType === 'follow_up' ? 'Follow-up' : 'New'}
                          </span>
                          <span className="text-xs text-[#4A645B] tabular-nums">
                            {apt.patientAge}y · {apt.patientGender}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[#1B6650] tabular-nums">
                          {apt.bookingId ? (
                            <span className="font-mono text-[#0D3B2E] mr-1.5">{apt.bookingId} ·</span>
                          ) : null}
                          {apt.date} · {apt.slot} ·{' '}
                          {apt.consultationMode === 'online'
                            ? `Online (${apt.onlineCallType === 'phone' ? 'Phone Call' : 'Video Call'})`
                            : formatConsultationModeLabel(apt.consultationMode)}
                          {apt.consultationFee !== undefined && apt.consultationFee > 0
                            ? ` · Fee: ${formatInr(apt.consultationFee)}`
                            : ''}
                        </div>
                        {(apt.patientBmi || apt.patientWeightKg || apt.patientHeightCm) && (
                          <p className="text-[11px] text-[#5A736A] tabular-nums">
                            {apt.patientWeightKg ? `${apt.patientWeightKg} kg` : ''}
                            {apt.patientWeightKg && apt.patientHeightCm ? ' / ' : ''}
                            {apt.patientHeightCm ? `${apt.patientHeightCm} cm` : ''}
                            {apt.patientBmi ? ` · BMI ${apt.patientBmi}` : ''}
                          </p>
                        )}
                        <p className="text-xs text-[#4A645B]">
                          <span className="font-semibold text-[#0D3B2E]">
                            Chief complaint:{' '}
                          </span>
                          {apt.symptoms}
                          {apt.symptomDuration ? (
                            <span className="font-semibold text-[#9E7420]">
                              {' '}
                              · Duration: {apt.symptomDuration}
                            </span>
                          ) : null}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {confirmed ? (
                          <>
                            <select
                              value={apt.status === 'booked' ? 'confirmed' : apt.status}
                              disabled={savingId === apt.appointmentId || apt.status === 'done'}
                              onChange={(e) =>
                                void handleStatusChange(
                                  apt.appointmentId,
                                  e.target.value as AppointmentStatus
                                )
                              }
                              className="px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer"
                            >
                              <option value="confirmed">Confirmed</option>
                              <option value="waiting">Waiting</option>
                              <option value="in_consultation">In consultation</option>
                              <option value="done">Done</option>
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                onOpenConsultation(
                                  apt,
                                  appointments.filter((a) => a.patientId === apt.patientId)
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                            >
                              <Stethoscope className="w-3.5 h-3.5 text-[#D8B45F]" />
                              <span>Consult / Rx</span>
                            </button>
                          </>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F2EBD9] border border-[#E4D9BE] text-xs font-semibold text-[#7A570F] cursor-not-allowed">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Locked until confirmed</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {confirmed ? (
                      <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#E4D9BE]">
                        <div className="relative flex-1">
                          <Video className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={linkInputs[apt.appointmentId] || ''}
                            onChange={(e) =>
                              setLinkInputs((prev) => ({
                                ...prev,
                                [apt.appointmentId]: e.target.value,
                              }))
                            }
                            placeholder="Add video call link (Meet/Zoom) or phone number..."
                            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs text-[#102A22]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={savingId === apt.appointmentId}
                          onClick={() => void handleSaveLink(apt.appointmentId)}
                          className="px-4 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-xs font-semibold cursor-pointer hover:bg-[#0D3B2E]/5 shrink-0"
                        >
                          Save link
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#7A570F] pt-3 border-t border-[#E4D9BE]/80">
                        Payment verification is pending with Ayurveez admin. Consultation and
                        prescription open automatically once confirmed.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Patients & Prescription Tab */}
      {tab === 'prescriptions' && (
        <section className="space-y-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#9E7420] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Search patients by name, phone, diagnosis, complaint, or booking ID..."
                className="w-full pl-11 pr-4 py-3 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]"
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              <label className="relative inline-flex items-center flex-1 sm:flex-initial">
                <Filter className="w-3.5 h-3.5 text-[#9E7420] absolute left-3 pointer-events-none" />
                <span className="sr-only">Filter patients</span>
                <select
                  value={patientFilter}
                  onChange={(e) =>
                    setPatientFilter(
                      e.target.value as
                        | 'all'
                        | 'overdue'
                        | 'due_today'
                        | 'due_7d'
                        | 'no_timer'
                        | 'rx_approved'
                        | 'rx_saved'
                        | 'consulted'
                    )
                  }
                  className="w-full sm:w-auto pl-8 pr-7 py-3 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50"
                >
                  <option value="all">Filter: All ({treatedPatients.length})</option>
                  <option value="overdue">Overdue Revisit</option>
                  <option value="due_today">Due Today</option>
                  <option value="due_7d">Due in 7 Days</option>
                  <option value="no_timer">No Timer Set</option>
                  <option value="rx_approved">Rx Approved</option>
                  <option value="rx_saved">Rx Saved</option>
                  <option value="consulted">Consulted (No Rx)</option>
                </select>
              </label>

              <label className="relative inline-flex items-center flex-1 sm:flex-initial">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#9E7420] absolute left-3 pointer-events-none" />
                <span className="sr-only">Sort patients</span>
                <select
                  value={patientSort}
                  onChange={(e) =>
                    setPatientSort(
                      e.target.value as
                        | 'latest'
                        | 'oldest'
                        | 'due_soonest'
                        | 'name_asc'
                        | 'name_desc'
                    )
                  }
                  className="w-full sm:w-auto pl-8 pr-7 py-3 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50"
                >
                  <option value="latest">Sort: Latest Visit First</option>
                  <option value="oldest">Oldest Visit First</option>
                  <option value="due_soonest">Due Date Soonest</option>
                  <option value="name_asc">Name A–Z</option>
                  <option value="name_desc">Name Z–A</option>
                </select>
              </label>

              {(patientFilter !== 'all' || patientSort !== 'latest' || patientSearch.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setPatientFilter('all');
                    setPatientSort('latest');
                    setPatientSearch('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-3 rounded-xl border border-[#E4D9BE] bg-[#FAF6EE] text-[#0D3B2E] text-xs font-semibold cursor-pointer hover:bg-[#F2EBD9]"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-[#5A736A]">
            <span className="tabular-nums">
              Showing <strong className="text-[#0D3B2E]">{filteredTreatedPatients.length}</strong> of{' '}
              {treatedPatients.length} patient records
            </span>
            {patientFilter !== 'all' && (
              <span className="px-2 py-0.5 rounded-md bg-[#E3EFEA] text-[#1B6650] font-semibold">
                Filter active
              </span>
            )}
          </div>

          {loading ? (
            <div className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ) : filteredTreatedPatients.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center text-sm text-[#4A645B]">
              {patientSearch.trim() || patientFilter !== 'all'
                ? 'No patients match your current search or filter.'
                : 'No checked patients or prescriptions saved yet. Open a patient from your queue to consult.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTreatedPatients.map((row) => {
                const daysLeft = row.followUpDueIso ? daysUntilDate(row.followUpDueIso) : null;
                const dueSoonOrOverdue = daysLeft !== null && daysLeft <= 3;
                const timerBadgeText =
                  daysLeft === null
                    ? null
                    : daysLeft < 0
                      ? `Overdue by ${Math.abs(daysLeft)}d`
                      : daysLeft === 0
                        ? 'Due today'
                        : `Due in ${daysLeft}d`;
                const origin =
                  typeof window !== 'undefined' && window.location?.origin
                    ? window.location.origin
                    : '';
                const cleanDx = stripSampleDraftLabel(row.diagnosis);
                const waUrl = row.patientPhone
                  ? buildPatientFollowUpWhatsAppUrl({
                      patientPhone: row.patientPhone,
                      patientName: row.patientName,
                      doctorName: doctorProfile.name,
                      doctorWhatsApp,
                      clinicName: doctorProfile.clinics?.[0]?.name || '',
                      visitDate: row.visitDate,
                      diagnosis: cleanDx || row.complaint,
                      followUpDuration: row.followUpDuration,
                      followUpDateIso: row.followUpDueIso,
                      bookingSlug: doctorProfile.slug,
                      origin,
                    })
                  : '';

                return (
                  <article
                    key={row.key}
                    className="p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-3"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[#0D3B2E]">
                            {row.patientName}
                          </h3>
                          {row.rx ? (
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
                                row.rx.status === 'approved'
                                  ? 'bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30'
                                  : 'bg-[#FDF4DF] text-[#9E7420] border-[#C49A3B]/40'
                              }`}
                            >
                              {row.rx.status === 'approved' ? 'Rx Approved' : 'Rx Saved'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-[#F2EBD9] text-[#5A736A] border-[#E4D9BE]">
                              Consulted
                            </span>
                          )}
                          {timerBadgeText && (
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 tabular-nums ${
                                daysLeft !== null && daysLeft < 0
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : dueSoonOrOverdue
                                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                                    : 'bg-[#E3EFEA] text-[#0D3B2E] border-[#1B6650]/30'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              <span>{timerBadgeText}</span>
                            </span>
                          )}
                          {row.followUpDuration && (
                            <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 bg-white text-[#0D3B2E] border-[#E4D9BE]">
                              <CalendarDays className="w-3 h-3" />
                              <span>
                                Revisit: {row.followUpDuration}
                                {row.followUpDueIso
                                  ? ` · ${formatDisplayDate(row.followUpDueIso)}`
                                  : ''}
                              </span>
                            </span>
                          )}
                        </div>

                        <p className="text-sm text-[#355248] font-medium">
                          {cleanDx || row.complaint || 'Ayurvedic consultation'}
                        </p>

                        <p className="text-xs text-[#4A645B] tabular-nums">
                          Visit: {formatDisplayDate(row.visitDate)}
                          {row.patientAge ? ` · ${row.patientAge} yrs` : ''}
                          {row.patientGender ? ` · ${row.patientGender}` : ''}
                          {row.patientPhone ? ` · +91 ${row.patientPhone}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {row.rx && (
                          <button
                            type="button"
                            onClick={() => setPrintRx(row.rx!)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#D8B45F]" />
                            <span>View / Print</span>
                          </button>
                        )}
                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#D8B45F]" />
                            <span>WhatsApp Reminder</span>
                          </a>
                        ) : (
                          <span className="text-[11px] text-[#789087] px-2">
                            No patient WhatsApp saved
                          </span>
                        )}
                      </div>
                    </div>

                    {row.rx && (
                      <div className="pt-3 border-t border-[#E4D9BE] flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5A736A] mr-1">
                          Revisit timer:
                        </span>
                        {(
                          [
                            { days: 7, label: '7 days' },
                            { days: 14, label: '14 days' },
                            { days: 30, label: '1 month' },
                            { days: 90, label: '3 months' },
                          ] as const
                        ).map((preset) => {
                          const active = row.followUpDays === preset.days;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              disabled={savingTimerRxId === row.rx!.prescriptionId}
                              onClick={() =>
                                void handleQuickFollowUp(row.rx!, preset.days, preset.label)
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors disabled:opacity-50 ${
                                active
                                  ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                                  : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Fallback if old clinics tab is ever rendered directly */}
      {tab === 'clinics' && (
        <section className="p-8 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] text-center space-y-4">
          <p className="text-sm text-[#355248]">
            My Clinics &amp; Available Slots have moved to your Doctor Profile page.
          </p>
          <button
            type="button"
            onClick={() => navigate({ view: 'profile' })}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
          >
            <User className="w-4 h-4 text-[#D8B45F]" />
            <span>Open Profile Page</span>
          </button>
        </section>
      )}

      {printRx && (
        <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />
      )}
    </div>
  );
};
