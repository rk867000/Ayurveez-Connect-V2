import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  CalendarDays,
  Clock,
  FileText,
  Filter,
  Lock,
  MessageCircle,
  Package,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  getDoctorBySlug,
  getTeamAccessForCurrentUser,
  listDoctorAppointments,
  listDoctorPrescriptions,
} from '../lib/firestoreService';
import {
  buildPatientFollowUpWhatsAppUrl,
  computeFollowUpDateIso,
  daysUntilDate,
  formatConsultationModeLabel,
  formatDisplayDate,
  getDoctorFacingStatusLabel,
  getTodayIso,
  isAppointmentConfirmed,
  stripSampleDraftLabel,
  type Appointment,
  type DoctorPublic,
  type Prescription,
  type TeamAccessRecord,
  type TeamPermission,
} from '../lib/types';
import { DoctorInventoryView } from './DoctorInventoryView';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';

interface TeamPortalViewProps {
  slug: string;
}

interface TreatedPatientRow {
  key: string;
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

const TAB_LABELS: Record<TeamPermission, string> = {
  inventory: 'Inventory & Billing',
  patients_rx: 'Patients & Prescription',
  queue: "Today's Queue",
};

export const TeamPortalView: React.FC<TeamPortalViewProps> = ({ slug }) => {
  const { user, authReady, signInWithGoogle } = useAuth();
  const authLoading = !authReady;
  const [doctor, setDoctor] = useState<DoctorPublic | null>(null);
  const [access, setAccess] = useState<TeamAccessRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TeamPermission | null>(null);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [patientSearch, setPatientSearch] = useState('');
  const [patientFilter, setPatientFilter] = useState<
    'all' | 'overdue' | 'due_today' | 'due_7d' | 'no_timer' | 'rx_approved' | 'rx_saved' | 'consulted'
  >('all');
  const [patientSort, setPatientSort] = useState<
    'latest' | 'oldest' | 'due_soonest' | 'name_asc' | 'name_desc'
  >('latest');
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  // Load doctor public profile by slug
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getDoctorBySlug(slug)
      .then((docData) => {
        if (!active) return;
        if (!docData) {
          setDoctor(null);
          setError('Doctor clinic portal link was not found.');
        } else {
          setDoctor(docData);
        }
      })
      .catch(() => {
        if (active) setError('Could not load clinic portal details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  // Verify signed-in user's team_access permissions
  useEffect(() => {
    if (!doctor || authLoading) return;
    if (!user || !user.email) {
      setAccess(null);
      setActiveTab(null);
      return;
    }
    let active = true;
    setLoading(true);
    getTeamAccessForCurrentUser(doctor.doctorId, user.email)
      .then((rec) => {
        if (!active) return;
        if (rec && rec.active && Array.isArray(rec.permissions) && rec.permissions.length > 0) {
          setAccess(rec);
          setActiveTab((prev) =>
            prev && rec.permissions.includes(prev) ? prev : rec.permissions[0]
          );
        } else {
          setAccess(null);
          setActiveTab(null);
        }
      })
      .catch(() => {
        if (active) {
          setAccess(null);
          setActiveTab(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctor, user, authLoading]);

  // Load read-only clinical records strictly matching assigned permissions
  useEffect(() => {
    if (!doctor || !access) return;
    const canSeeQueue = access.permissions.includes('queue');
    const canSeePatients = access.permissions.includes('patients_rx');
    if (!canSeeQueue && !canSeePatients) return;

    let active = true;
    setDataLoading(true);
    Promise.all([
      canSeeQueue || canSeePatients ? listDoctorAppointments(doctor.doctorId) : Promise.resolve([]),
      canSeePatients ? listDoctorPrescriptions(doctor.doctorId) : Promise.resolve([]),
    ])
      .then(([apts, rxs]) => {
        if (!active) return;
        setAppointments(apts);
        setPrescriptions(rxs);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load assigned clinic data.');
        }
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctor, access]);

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

  const filteredPatients = useMemo(() => {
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
      if (patientSort === 'oldest') return a.visitDate.localeCompare(b.visitDate);
      if (patientSort === 'due_soonest') {
        if (!a.followUpDueIso && !b.followUpDueIso) return b.visitDate.localeCompare(a.visitDate);
        if (!a.followUpDueIso) return 1;
        if (!b.followUpDueIso) return -1;
        return a.followUpDueIso.localeCompare(b.followUpDueIso);
      }
      if (patientSort === 'name_asc') return a.patientName.localeCompare(b.patientName);
      if (patientSort === 'name_desc') return b.patientName.localeCompare(a.patientName);
      return b.visitDate.localeCompare(a.visitDate);
    });
  }, [treatedPatients, patientSearch, patientFilter, patientSort]);

  if (loading || authLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-14 space-y-4">
        <div className="h-32 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
        <div className="h-56 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      </div>
    );
  }

  if (!doctor) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-700 mx-auto" />
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">Portal Not Found</h1>
        <p className="text-sm text-[#4A645B]">{error || 'This team panel link is invalid.'}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-4 shadow-sm">
          <ShieldCheck className="w-10 h-10 text-[#1B6650] mx-auto" />
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#9E7420]">
            {doctor.clinics?.[0]?.name || doctor.name}
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            Clinic Team Panel
          </h1>
          <p className="text-sm text-[#355248] max-w-md mx-auto">
            Sign in with Google using the email address registered by{' '}
            <strong>{doctor.name}</strong> to access your assigned clinic sections.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle('patient')}
            className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
          >
            Continue with Google
          </button>
        </div>
      </div>
    );
  }

  if (!access) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-4">
          <Lock className="w-10 h-10 text-[#9E7420] mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            Access Not Assigned
          </h1>
          <p className="text-sm text-[#355248]">
            Your signed-in email (<strong>{user.email}</strong>) is not currently active in{' '}
            <strong>{doctor.name}</strong>&apos;s Team Manage portal. Ask the doctor to register
            this email and assign your role permissions.
          </p>
        </div>
      </div>
    );
  }

  const today = getTodayIso();
  const todayApts = appointments.filter((a) => a.date === today && a.status !== 'cancelled');
  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Staff Portal Header */}
      <header className="rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D8B45F] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Team Portal · {access.role}</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold">
            {doctor.clinics?.[0]?.name || doctor.name}
          </h1>
          <p className="text-xs text-[#D6E4DE]">
            Signed in as <strong>{access.name}</strong> ({access.email}) · Doctor: {doctor.name}
          </p>
        </div>

        <div className="flex gap-1.5 overflow-x-auto bg-[#134E3C] p-1 rounded-xl border border-[#FAF6EE]/15 w-full sm:w-auto">
          {access.permissions.map((perm) => (
            <button
              key={perm}
              type="button"
              onClick={() => setActiveTab(perm)}
              className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                activeTab === perm
                  ? 'bg-[#D8B45F] text-[#0D3B2E]'
                  : 'text-[#E9F2EE] hover:bg-[#FAF6EE]/10'
              }`}
            >
              {perm === 'inventory' ? (
                <Package className="w-3.5 h-3.5" />
              ) : perm === 'patients_rx' ? (
                <FileText className="w-3.5 h-3.5" />
              ) : (
                <Users className="w-3.5 h-3.5" />
              )}
              <span>{TAB_LABELS[perm]}</span>
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Inventory & Billing (Full access when assigned) */}
      {activeTab === 'inventory' && access.permissions.includes('inventory') && (
        <DoctorInventoryView doctor={doctor} />
      )}

      {/* Patients & Prescription Reminders (Read-Only) */}
      {activeTab === 'patients_rx' && access.permissions.includes('patients_rx') && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
              Patients &amp; Prescription Reminders
            </h2>
            <span className="px-2.5 py-1 rounded-lg bg-[#FDF4DF] border border-[#C49A3B]/40 text-[11px] font-semibold text-[#7A570F]">
              Read-only · Send WhatsApp follow-up reminders
            </span>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#9E7420] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Search patients by name, phone, diagnosis, or booking ID..."
                className="w-full pl-11 pr-4 py-3 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22]"
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              <label className="relative inline-flex items-center flex-1 sm:flex-initial">
                <Filter className="w-3.5 h-3.5 text-[#9E7420] absolute left-3 pointer-events-none" />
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
                  className="w-full sm:w-auto pl-8 pr-7 py-3 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E]"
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
                  className="w-full sm:w-auto pl-8 pr-7 py-3 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E]"
                >
                  <option value="latest">Sort: Latest Visit</option>
                  <option value="oldest">Oldest Visit</option>
                  <option value="due_soonest">Due Soonest</option>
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
                  className="inline-flex items-center gap-1 px-3 py-3 rounded-xl border border-[#E4D9BE] bg-[#FAF6EE] text-[#0D3B2E] text-xs font-semibold cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {dataLoading ? (
            <div className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ) : filteredPatients.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center text-sm text-[#4A645B]">
              No matching patient records found.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPatients.map((row) => {
                const daysLeft = row.followUpDueIso ? daysUntilDate(row.followUpDueIso) : null;
                const timerBadge =
                  daysLeft === null
                    ? null
                    : daysLeft < 0
                      ? `Overdue by ${Math.abs(daysLeft)}d`
                      : daysLeft === 0
                        ? 'Due today'
                        : `Due in ${daysLeft}d`;
                const cleanDx = stripSampleDraftLabel(row.diagnosis);
                const waUrl = row.patientPhone
                  ? buildPatientFollowUpWhatsAppUrl({
                      patientPhone: row.patientPhone,
                      patientName: row.patientName,
                      doctorName: doctor.name,
                      doctorWhatsApp: access.doctorWhatsApp || '',
                      clinicName: doctor.clinics?.[0]?.name || '',
                      visitDate: row.visitDate,
                      diagnosis: cleanDx || row.complaint,
                      followUpDuration: row.followUpDuration,
                      followUpDateIso: row.followUpDueIso,
                      bookingSlug: doctor.slug,
                      origin,
                    })
                  : '';

                return (
                  <article
                    key={row.key}
                    className="p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#0D3B2E]">{row.patientName}</h3>
                        {row.rx && (
                          <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30">
                            {row.rx.status === 'approved' ? 'Rx Approved' : 'Rx Saved'}
                          </span>
                        )}
                        {timerBadge && (
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase inline-flex items-center gap-1 tabular-nums ${
                              daysLeft !== null && daysLeft < 0
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : daysLeft !== null && daysLeft <= 3
                                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                                  : 'bg-[#E3EFEA] text-[#0D3B2E] border-[#1B6650]/30'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            <span>{timerBadge}</span>
                          </span>
                        )}
                        {row.followUpDuration && (
                          <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase inline-flex items-center gap-1 bg-white text-[#0D3B2E] border-[#E4D9BE]">
                            <CalendarDays className="w-3 h-3" />
                            <span>{row.followUpDuration}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-[#355248] font-medium">
                        {cleanDx || row.complaint || 'Ayurvedic consultation'}
                      </p>
                      <p className="text-xs text-[#4A645B] tabular-nums">
                        Visit: {formatDisplayDate(row.visitDate)}
                        {row.patientAge ? ` · ${row.patientAge} yrs` : ''}
                        {row.patientPhone ? ` · +91 ${row.patientPhone}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {row.rx && (
                        <button
                          type="button"
                          onClick={() => setPrintRx(row.rx!)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#D8B45F]" />
                          <span>View Rx</span>
                        </button>
                      )}
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#D8B45F]" />
                          <span>WhatsApp Reminder</span>
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Today's Queue (Strictly Read-Only) */}
      {activeTab === 'queue' && access.permissions.includes('queue') && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
              Today&apos;s Queue ({formatDisplayDate(today)})
            </h2>
            <span className="px-2.5 py-1 rounded-lg bg-[#FDF4DF] border border-[#C49A3B]/40 text-[11px] font-semibold text-[#7A570F]">
              Strictly read-only view
            </span>
          </div>

          {dataLoading ? (
            <div className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ) : todayApts.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center text-sm text-[#4A645B]">
              No appointments scheduled for today.
            </div>
          ) : (
            <div className="space-y-3">
              {todayApts.map((apt) => {
                const confirmed = isAppointmentConfirmed(apt);
                return (
                  <article
                    key={apt.appointmentId}
                    className="p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#0D3B2E]">{apt.patientName}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
                          confirmed
                            ? 'bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30'
                            : 'bg-[#FDF4DF] text-[#9E7420] border-[#C49A3B]/40'
                        }`}
                      >
                        {getDoctorFacingStatusLabel(apt)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase bg-white text-[#0D3B2E] border-[#E4D9BE]">
                        {apt.visitType === 'follow_up' ? 'Follow-up' : 'New'}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#1B6650] tabular-nums">
                      {apt.bookingId ? `${apt.bookingId} · ` : ''}
                      {apt.slot} ·{' '}
                      {apt.consultationMode === 'online'
                        ? `Online (${apt.onlineCallType === 'phone' ? 'Phone Call' : 'Video Call'})`
                        : formatConsultationModeLabel(apt.consultationMode)}
                    </p>
                    <p className="text-xs text-[#4A645B]">
                      {apt.patientAge}y · {apt.patientGender}
                      {apt.whatsappNumber ? ` · +91 ${apt.whatsappNumber}` : ''}
                      {apt.symptoms ? ` · ${apt.symptoms}` : ''}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {printRx && (
        <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />
      )}
    </div>
  );
};
