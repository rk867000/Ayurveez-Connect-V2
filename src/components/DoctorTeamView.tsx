import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Edit3,
  Trash2,
  FileText,
  Download,
  MessageCircle,
  Bell,
  CheckCircle2,
  AlertCircle,
  IndianRupee,
  X,
  Save,
  Loader2,
  History,
  Landmark,
  Smartphone,
  Banknote,
  List,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  ShieldCheck,
  Link2,
} from 'lucide-react';
import {
  deleteDoctorTeamMember,
  deleteDoctorTeamPayment,
  getDoctorPrivate,
  listDoctorTeamMembers,
  listDoctorTeamPayments,
  recordDoctorTeamPayment,
  saveDoctorTeamMember,
} from '../lib/firestoreService';
import {
  buildTeamAppointmentWhatsAppUrl,
  buildTeamPortalWhatsAppUrl,
  buildTeamSalaryPaidWhatsAppUrl,
  formatDisplayDate,
  formatMonthKeyLabel,
  getCurrentMonthKey,
  getTeamMemberDueStatus,
  getTodayIso,
  TEAM_PERMISSION_OPTIONS,
  type DoctorPublic,
  type TeamMember,
  type TeamPayment,
  type TeamPaymentMode,
  type TeamPayoutPreference,
  type TeamPermission,
} from '../lib/types';

interface DoctorTeamViewProps {
  doctor: DoctorPublic;
}

const ROLE_PRESETS = [
  'Panchkarma Therapist',
  'Compounder / Dispenser',
  'Receptionist',
  'Clinic Assistant',
  'Pharmacist',
  'Nurse',
  'Clinic Manager',
] as const;

interface MemberFormState {
  memberId?: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  whatsappNumber: string;
  whatsappSameAsPhone: boolean;
  age: string;
  gender: '' | 'Female' | 'Male' | 'Other';
  address: string;
  joiningDate: string;
  paymentDay: string;
  salaryInr: string;
  payoutMethod: TeamPayoutPreference;
  bankAccountName: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfscCode: string;
  upiId: string;
  permissions: TeamPermission[];
  previousEmail?: string;
  notes: string;
  active: boolean;
}

function createEmptyForm(): MemberFormState {
  return {
    name: '',
    role: 'Clinic Assistant',
    email: '',
    phone: '',
    whatsappNumber: '',
    whatsappSameAsPhone: true,
    age: '',
    gender: '',
    address: '',
    joiningDate: getTodayIso(),
    paymentDay: '1',
    salaryInr: '',
    payoutMethod: 'bank',
    bankAccountName: '',
    bankName: '',
    bankAccountNumber: '',
    bankIfscCode: '',
    upiId: '',
    permissions: [],
    notes: '',
    active: true,
  };
}

function memberToForm(m: TeamMember): MemberFormState {
  return {
    memberId: m.memberId,
    name: m.name,
    role: m.role,
    email: m.email || '',
    phone: m.phone,
    whatsappNumber: m.whatsappNumber || m.phone,
    whatsappSameAsPhone: m.whatsappSameAsPhone ?? m.whatsappNumber === m.phone,
    age: m.age !== undefined ? String(m.age) : '',
    gender: m.gender || '',
    address: m.address || '',
    joiningDate: m.joiningDate || getTodayIso(),
    paymentDay: String(m.paymentDay || 1),
    salaryInr: String(m.salaryInr ?? ''),
    payoutMethod: m.payoutMethod || 'bank',
    bankAccountName: m.bankAccountName || '',
    bankName: m.bankName || '',
    bankAccountNumber: m.bankAccountNumber || '',
    bankIfscCode: m.bankIfscCode || '',
    upiId: m.upiId || '',
    permissions: Array.isArray(m.permissions) ? [...m.permissions] : [],
    previousEmail: m.email || '',
    notes: m.notes || '',
    active: m.active,
  };
}

export const DoctorTeamView: React.FC<DoctorTeamViewProps> = ({ doctor }) => {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [payments, setPayments] = useState<TeamPayment[]>([]);
  const [doctorWhatsApp, setDoctorWhatsApp] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [tab, setTab] = useState<'members' | 'salaries' | 'history'>('members');
  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthKey());
  const [viewMode, setViewMode] = useState<'list' | 'grid'>(() => {
    try {
      const saved = window.localStorage.getItem('avz_team_view_mode');
      return saved === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });
  const [gridViewAll, setGridViewAll] = useState(false);
  const [copiedPortalLink, setCopiedPortalLink] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const setAndPersistViewMode = (mode: 'list' | 'grid') => {
    setViewMode(mode);
    if (mode === 'grid') setGridViewAll(false);
    try {
      window.localStorage.setItem('avz_team_view_mode', mode);
    } catch {
      // Ignore storage error
    }
  };

  const scrollCarousel = (dir: -1 | 1) => {
    const el = carouselRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  // Add / Edit Member modal
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<MemberFormState>(() => createEmptyForm());
  const [savingMember, setSavingMember] = useState(false);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);

  // Appointment Letter Modal (NO Ayurveez watermark — strictly doctor + clinic branding only)
  const [letterMember, setLetterMember] = useState<TeamMember | null>(null);
  const [downloadingLetter, setDownloadingLetter] = useState(false);
  const letterRef = useRef<HTMLDivElement | null>(null);

  // Mark Paid Modal
  const [payingMember, setPayingMember] = useState<TeamMember | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => getTodayIso());
  const [payMode, setPayMode] = useState<TeamPaymentMode>('upi');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [lastPaidWaUrl, setLastPaidWaUrl] = useState<string | null>(null);
  const [lastPaidName, setLastPaidName] = useState<string>('');
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);

  const primaryClinic = doctor.clinics?.[0];
  const clinicName = primaryClinic?.name || `${doctor.name}'s Clinic`;
  const clinicAddress = primaryClinic?.address || '';
  const clinicPhone = primaryClinic?.phone || doctorWhatsApp || '';
  const teamPortalUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/team/${doctor.slug}`
      : `/team/${doctor.slug}`;

  const copyPortalLink = () => {
    navigator.clipboard?.writeText(teamPortalUrl);
    setCopiedPortalLink(true);
    window.setTimeout(() => setCopiedPortalLink(false), 2000);
  };

  const showNotice = (msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => setNotice(null), 3500);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      listDoctorTeamMembers(doctor.doctorId),
      listDoctorTeamPayments(doctor.doctorId),
      getDoctorPrivate(doctor.doctorId).catch(() => null),
    ])
      .then(([mList, pList, priv]) => {
        if (!active) return;
        setMembers(mList);
        setPayments(pList);
        setDoctorWhatsApp(priv?.whatsappNumber || priv?.mobile || '');
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load team records.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctor.doctorId]);

  const memberStatuses = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getTeamMemberDueStatus>>();
    members.forEach((m) => {
      map.set(m.memberId, getTeamMemberDueStatus(m, payments, selectedMonth));
    });
    return map;
  }, [members, payments, selectedMonth]);

  const dueAlerts = useMemo(() => {
    return members
      .map((member) => ({
        member,
        info: getTeamMemberDueStatus(member, payments, getCurrentMonthKey()),
      }))
      .filter(
        ({ info }) =>
          info.status === 'overdue' || info.status === 'due_today' || info.status === 'due_soon'
      );
  }, [members, payments]);

  const summary = useMemo(() => {
    const activeMembers = members.filter((m) => m.active);
    const monthlyPayroll = activeMembers.reduce((s, m) => s + (Number(m.salaryInr) || 0), 0);
    let paidThisMonth = 0;
    let pendingThisMonth = 0;
    activeMembers.forEach((m) => {
      const info = memberStatuses.get(m.memberId);
      if (!info) return;
      paidThisMonth += info.paidAmount;
      pendingThisMonth += info.remainingAmount;
    });
    return {
      activeCount: activeMembers.length,
      monthlyPayroll,
      paidThisMonth,
      pendingThisMonth,
      dueCount: dueAlerts.length,
    };
  }, [members, memberStatuses, dueAlerts.length]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      [m.name, m.role, m.phone, m.whatsappNumber, m.email || '', m.address || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [members, search]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = payments.filter((p) => !selectedMonth || p.monthKey === selectedMonth);
    if (!q) return list;
    return list.filter((p) =>
      [p.memberName, p.monthKey, p.paymentMode, p.reference || '', p.notes || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [payments, selectedMonth, search]);

  const openAddForm = () => {
    setForm(createEmptyForm());
    setError(null);
    setFormOpen(true);
  };

  const openEditForm = (m: TeamMember) => {
    setForm(memberToForm(m));
    setError(null);
    setFormOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.role.trim()) {
      setError('Please enter both name and role / designation.');
      return;
    }
    const cleanPhone = form.phone.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      setError('Please enter a valid 10-digit phone number.');
      return;
    }
    const cleanWa = form.whatsappSameAsPhone
      ? cleanPhone
      : form.whatsappNumber.replace(/\D/g, '').slice(-10);
    if (cleanWa.length !== 10) {
      setError('Please enter a valid 10-digit WhatsApp number.');
      return;
    }
    const salaryNum = Number(form.salaryInr);
    if (!Number.isFinite(salaryNum) || salaryNum < 0) {
      setError('Please enter a valid monthly salary amount.');
      return;
    }
    const dayNum = Math.max(1, Math.min(28, Number(form.paymentDay) || 1));

    const cleanEmail = form.email.trim().toLowerCase();
    if (form.permissions.length > 0 && (!cleanEmail || !cleanEmail.includes('@'))) {
      setError('Please enter a valid email address so this team member can sign in to their assigned portal.');
      return;
    }

    setSavingMember(true);
    setError(null);
    try {
      const saved = await saveDoctorTeamMember(doctor.doctorId, {
        memberId: form.memberId,
        name: form.name.trim(),
        role: form.role.trim(),
        email: form.email.trim(),
        phone: cleanPhone,
        whatsappNumber: cleanWa,
        whatsappSameAsPhone: form.whatsappSameAsPhone,
        age: form.age.trim() ? Number(form.age) : undefined,
        gender: form.gender,
        address: form.address.trim(),
        joiningDate: form.joiningDate || getTodayIso(),
        paymentDay: dayNum,
        salaryInr: salaryNum,
        payoutMethod: form.payoutMethod,
        bankAccountName: form.bankAccountName.trim(),
        bankName: form.bankName.trim(),
        bankAccountNumber: form.bankAccountNumber.trim(),
        bankIfscCode: form.bankIfscCode.trim().toUpperCase(),
        upiId: form.upiId.trim(),
        permissions: form.permissions,
        previousEmail: form.previousEmail,
        doctorWhatsApp,
        notes: form.notes.trim(),
        active: form.active,
      });
      setMembers((prev) => {
        const exists = prev.some((m) => m.memberId === saved.memberId);
        const next = exists
          ? prev.map((m) => (m.memberId === saved.memberId ? saved : m))
          : [saved, ...prev];
        return next.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
      });
      setFormOpen(false);
      showNotice(form.memberId ? 'Team member updated.' : `${saved.name} added to your team.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save team member.');
    } finally {
      setSavingMember(false);
    }
  };

  const handleDeleteMember = async (member: TeamMember) => {
    try {
      await deleteDoctorTeamMember(doctor.doctorId, member.memberId, member.email);
      setMembers((prev) => prev.filter((m) => m.memberId !== member.memberId));
      setConfirmDeleteMemberId(null);
      showNotice('Team member removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove team member.');
    }
  };

  const openPayModal = (m: TeamMember) => {
    const info = memberStatuses.get(m.memberId);
    setPayingMember(m);
    setPayAmount(String(info && info.remainingAmount > 0 ? info.remainingAmount : m.salaryInr));
    setPayDate(getTodayIso());
    setPayMode(m.payoutMethod === 'bank' ? 'bank' : m.payoutMethod === 'cash' ? 'cash' : 'upi');
    setPayRef('');
    setPayNotes('');
    setError(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingMember) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Please enter a valid payment amount greater than 0.');
      return;
    }
    setSavingPayment(true);
    setError(null);
    try {
      const payment = await recordDoctorTeamPayment(doctor.doctorId, {
        memberId: payingMember.memberId,
        memberName: payingMember.name,
        monthKey: selectedMonth,
        amountInr: amt,
        paymentDate: payDate || getTodayIso(),
        paymentMode: payMode,
        reference: payRef.trim(),
        notes: payNotes.trim(),
      });
      setPayments((prev) => [payment, ...prev]);
      const wa = buildTeamSalaryPaidWhatsAppUrl({
        member: payingMember,
        payment,
        doctorName: doctor.name,
        clinicName,
      });
      setLastPaidWaUrl(wa);
      setLastPaidName(payingMember.name);
      setPayingMember(null);
      showNotice(`Salary payment recorded for ${payingMember.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record salary payment.');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    try {
      await deleteDoctorTeamPayment(doctor.doctorId, paymentId);
      setPayments((prev) => prev.filter((p) => p.paymentId !== paymentId));
      setConfirmDeletePaymentId(null);
      showNotice('Payment entry deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete payment entry.');
    }
  };

  const handleDownloadAppointmentLetter = async () => {
    if (!letterRef.current || !letterMember) return;
    setDownloadingLetter(true);
    setError(null);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(letterRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const safeName = letterMember.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Team_Member';
      const link = document.createElement('a');
      link.download = `Appointment-Letter-${safeName}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showNotice('Appointment letter image (PNG) downloaded.');
    } catch {
      setError('Could not generate appointment letter image. Please try again.');
    } finally {
      setDownloadingLetter(false);
    }
  };

  const memberById = useMemo(() => {
    const map = new Map<string, TeamMember>();
    members.forEach((m) => map.set(m.memberId, m));
    return map;
  }, [members]);

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';
  const labelCls = 'block text-[11px] font-semibold uppercase tracking-wider text-[#355248] mb-1';

  const renderStatusBadge = (info: ReturnType<typeof getTeamMemberDueStatus> | undefined) => {
    if (!info) return null;
    if (info.status === 'inactive') {
      return (
        <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border-slate-200">
          Inactive
        </span>
      );
    }
    if (info.status === 'paid') {
      return (
        <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30">
          Paid
        </span>
      );
    }
    if (info.status === 'overdue') {
      return (
        <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-800 border-rose-200">
          Overdue {Math.abs(info.daysLeft || 0)}d
        </span>
      );
    }
    if (info.status === 'due_today') {
      return (
        <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-950 border-amber-400">
          Due Today
        </span>
      );
    }
    if (info.status === 'not_joined') {
      return (
        <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-slate-50 text-slate-600 border-slate-200">
          First due {formatDisplayDate(info.dueDateIso)}
        </span>
      );
    }
    if (info.status === 'due_soon') {
      return (
        <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-900 border-amber-300">
          Due in {info.daysLeft}d
        </span>
      );
    }
    const labelPrefix = info.dueDateIso.slice(0, 7) !== selectedMonth ? 'First due' : 'Due';
    return (
      <span className="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider bg-white text-[#4A645B] border-[#E4D9BE]">
        {labelPrefix} {formatDisplayDate(info.dueDateIso)}
      </span>
    );
  };

  const togglePermission = (perm: TeamPermission) => {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const getPermissionShortLabel = (perm: TeamPermission) => {
    if (perm === 'inventory') return 'Inventory & Billing';
    if (perm === 'patients_rx') return 'Patients & Rx';
    return "Today's Queue";
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
            {clinicName}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            Team Manage
          </h1>
          <p className="text-xs sm:text-sm text-[#4A645B] mt-0.5">
            Register clinic staff, download clean appointment letters, share via your WhatsApp, and track salary payments.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddForm}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold cursor-pointer shadow-xs shrink-0"
        >
          <Plus className="w-4 h-4 text-[#D8B45F]" />
          <span>Add Team Member</span>
        </button>
      </div>

      {/* Notifications */}
      {notice && (
        <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1B6650] shrink-0" />
            <span>{notice}</span>
          </span>
          {lastPaidWaUrl && (
            <a
              href={lastPaidWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setLastPaidWaUrl(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B6650] text-[#FAF6EE] text-xs font-semibold"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#D8B45F]" />
              <span>Send {lastPaidName} Receipt on WhatsApp</span>
            </a>
          )}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Salary Due Alert Banner */}
      {dueAlerts.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
              <Bell className="w-4 h-4 text-amber-700" />
              <span>Salary Payment Reminder ({formatMonthKeyLabel(getCurrentMonthKey())})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(getCurrentMonthKey());
                setTab('salaries');
              }}
              className="text-xs font-semibold text-[#0D3B2E] underline cursor-pointer"
            >
              Manage Salaries
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {dueAlerts.map(({ member, info }) => (
              <div
                key={member.memberId}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs text-amber-950"
              >
                <span className="font-semibold">{member.name}</span>
                <span className="tabular-nums text-amber-800">
                  ₹{info.remainingAmount.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] font-bold uppercase text-rose-700">
                  {info.status === 'overdue'
                    ? `Overdue ${Math.abs(info.daysLeft || 0)}d`
                    : info.status === 'due_today'
                      ? 'Due Today'
                      : `Due in ${info.daysLeft}d`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#D8B45F]">
            Active Staff
          </div>
          <div className="font-display text-3xl sm:text-4xl font-semibold tabular-nums mt-1">
            {summary.activeCount}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9E7420]">
            Monthly Payroll
          </div>
          <div className="font-display text-2xl sm:text-3xl font-semibold text-[#0D3B2E] tabular-nums mt-1">
            ₹{summary.monthlyPayroll.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#1B6650]">
            Paid ({selectedMonth})
          </div>
          <div className="font-display text-2xl sm:text-3xl font-semibold text-[#1B6650] tabular-nums mt-1">
            ₹{summary.paidThisMonth.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
            Pending ({selectedMonth})
          </div>
          <div className="font-display text-2xl sm:text-3xl font-semibold text-rose-800 tabular-nums mt-1">
            ₹{summary.pendingThisMonth.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Unique Team Panel Access Link Card */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#9E7420]">
            <Link2 className="w-3.5 h-3.5" />
            <span>Unique Team Panel Link</span>
          </div>
          <p className="font-mono text-xs sm:text-sm text-[#0D3B2E] break-all">
            {teamPortalUrl}
          </p>
          <p className="text-[11px] text-[#5A736A]">
            Staff sign in with Google using their registered email to access only the modules you assign (Inventory &amp; Billing, Patients &amp; Reminders, or Read-Only Queue).
          </p>
        </div>
        <button
          type="button"
          onClick={copyPortalLink}
          className="w-full md:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
        >
          {copiedPortalLink ? (
            <Check className="w-3.5 h-3.5 text-[#D8B45F]" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-[#D8B45F]" />
          )}
          <span>{copiedPortalLink ? 'Link Copied' : 'Copy Team Link'}</span>
        </button>
      </section>

      {/* Tabs & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex gap-1.5 overflow-x-auto bg-[#F2EBD9] p-1 rounded-xl border border-[#E4D9BE] w-full sm:w-auto">
          {(
            [
              { id: 'members', label: 'Team Members', icon: <Users className="w-3.5 h-3.5" /> },
              { id: 'salaries', label: 'Salary Due & Pay', icon: <IndianRupee className="w-3.5 h-3.5" /> },
              { id: 'history', label: 'Payment History', icon: <History className="w-3.5 h-3.5" /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                  : 'text-[#355248] hover:text-[#0D3B2E]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthKey())}
            aria-label="Filter by month"
            className="px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] tabular-nums"
          />
          <div className="relative flex-1 min-w-[160px] sm:w-56">
            <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, role, phone..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs text-[#102A22]"
            />
          </div>
          {tab === 'members' && (
            <div className="inline-flex rounded-xl bg-[#F2EBD9] border border-[#E4D9BE] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setAndPersistViewMode('list')}
                aria-label="List view"
                title="Horizontal List View"
                className={`p-2 rounded-lg cursor-pointer transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                    : 'text-[#355248] hover:text-[#0D3B2E]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAndPersistViewMode('grid')}
                aria-label="Grid view"
                title="Grid Carousel View"
                className={`p-2 rounded-lg cursor-pointer transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                    : 'text-[#355248] hover:text-[#0D3B2E]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="h-44 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      ) : tab === 'members' ? (
        filteredMembers.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-3">
            <Users className="w-9 h-9 text-[#9E7420] mx-auto" />
            <p className="font-display text-2xl font-semibold text-[#0D3B2E]">
              {search.trim() ? 'No matching team members' : 'No team members registered yet'}
            </p>
            <p className="text-sm text-[#4A645B] max-w-md mx-auto">
              Add your Panchkarma therapists, compounders, receptionists, or assistants to issue appointment letters and track salaries.
            </p>
            {!search.trim() && (
              <button
                type="button"
                onClick={openAddForm}
                className="px-5 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
              >
                Register First Team Member
              </button>
            )}
          </div>
        ) : viewMode === 'list' ? (
          /* Default Horizontal List View */
          <div className="space-y-3">
            {filteredMembers.map((m) => {
              const info = memberStatuses.get(m.memberId);
              const perms = m.permissions || [];
              const waApptUrl = buildTeamAppointmentWhatsAppUrl({
                member: m,
                doctorName: doctor.name,
                clinicName,
                doctorWhatsApp,
                portalUrl: teamPortalUrl,
              });
              const waPortalUrl =
                m.email && perms.length > 0
                  ? buildTeamPortalWhatsAppUrl({
                      member: m,
                      doctorName: doctor.name,
                      clinicName,
                      portalUrl: teamPortalUrl,
                    })
                  : null;
              return (
                <article
                  key={m.memberId}
                  className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base sm:text-lg font-semibold text-[#0D3B2E]">{m.name}</h3>
                      <span className="text-xs font-semibold text-[#9E7420]">{m.role}</span>
                      {renderStatusBadge(info)}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#355248] tabular-nums">
                      <span>
                        +91 <strong>{m.phone}</strong>
                        {m.whatsappNumber && m.whatsappNumber !== m.phone
                          ? ` (WA: ${m.whatsappNumber})`
                          : ''}
                      </span>
                      <span>
                        Salary: <strong className="text-[#0D3B2E]">₹{Number(m.salaryInr || 0).toLocaleString('en-IN')}/mo</strong>
                      </span>
                      <span>Pay day: {m.paymentDay}th</span>
                      <span>Joined: {formatDisplayDate(m.joiningDate)}</span>
                      {m.email && <span className="truncate max-w-[240px]">{m.email}</span>}
                    </div>
                    {perms.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#1B6650] shrink-0" />
                        {perms.map((p) => (
                          <span
                            key={p}
                            className="px-2 py-0.5 rounded-md bg-[#E3EFEA] border border-[#1B6650]/25 text-[10px] font-semibold text-[#1B6650]"
                          >
                            {getPermissionShortLabel(p)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setLetterMember(m)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#D8B45F]" />
                      <span>Letter</span>
                    </button>
                    {waApptUrl && (
                      <a
                        href={waApptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#D8B45F]" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {waPortalUrl && (
                      <a
                        href={waPortalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Send Team Panel link via WhatsApp"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#1B6650]/40 bg-white text-[#1B6650] hover:bg-[#E3EFEA] text-xs font-semibold"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Send Link</span>
                      </a>
                    )}
                    {m.active && info && info.status !== 'paid' && info.status !== 'not_joined' && (
                      <button
                        type="button"
                        onClick={() => openPayModal(m)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#C49A3B] bg-[#FDF4DF] text-[#7A570F] hover:bg-[#F7E8C3] text-xs font-semibold cursor-pointer"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        <span>Mark Paid</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditForm(m)}
                      aria-label={`Edit ${m.name}`}
                      className="p-2 rounded-xl border border-[#E4D9BE] bg-white text-[#0D3B2E] hover:border-[#0D3B2E] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteMemberId === m.memberId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteMember(m)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMemberId(null)}
                          className="px-2 py-1.5 rounded-lg border border-[#E4D9BE] bg-white text-[11px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMemberId(m.memberId)}
                        aria-label={`Delete ${m.name}`}
                        className="p-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* Grid View: Sliding Carousel with Left/Right Arrows + View All Toggle */
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#5A736A]">
                {gridViewAll
                  ? `Showing all ${filteredMembers.length} members`
                  : 'Swipe or use arrows to browse team cards'}
              </span>
              <div className="flex items-center gap-2">
                {!gridViewAll && filteredMembers.length > 1 && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => scrollCarousel(-1)}
                      aria-label="Previous team cards"
                      className="p-2 rounded-lg border border-[#E4D9BE] bg-white text-[#0D3B2E] hover:bg-[#FAF6EE] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollCarousel(1)}
                      aria-label="Next team cards"
                      className="p-2 rounded-lg border border-[#E4D9BE] bg-white text-[#0D3B2E] hover:bg-[#FAF6EE] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setGridViewAll((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-[#0D3B2E]/25 bg-white text-xs font-semibold text-[#0D3B2E] hover:bg-[#FAF6EE] cursor-pointer"
                >
                  {gridViewAll ? 'Slide View' : 'View All'}
                </button>
              </div>
            </div>

            <div
              ref={carouselRef}
              className={
                gridViewAll
                  ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
                  : 'flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory scroll-smooth'
              }
            >
              {filteredMembers.map((m) => {
                const info = memberStatuses.get(m.memberId);
                const perms = m.permissions || [];
                const waApptUrl = buildTeamAppointmentWhatsAppUrl({
                  member: m,
                  doctorName: doctor.name,
                  clinicName,
                  doctorWhatsApp,
                  portalUrl: teamPortalUrl,
                });
                const waPortalUrl =
                  m.email && perms.length > 0
                    ? buildTeamPortalWhatsAppUrl({
                        member: m,
                        doctorName: doctor.name,
                        clinicName,
                        portalUrl: teamPortalUrl,
                      })
                    : null;
                return (
                  <article
                    key={m.memberId}
                    className={`p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4 flex flex-col justify-between ${
                      gridViewAll ? '' : 'w-[86vw] sm:w-[360px] shrink-0 snap-start'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-lg font-semibold text-[#0D3B2E] truncate">{m.name}</h3>
                          <p className="text-xs font-semibold text-[#9E7420]">{m.role}</p>
                        </div>
                        {renderStatusBadge(info)}
                      </div>

                      <div className="text-xs text-[#355248] space-y-1">
                        <p className="tabular-nums">
                          Phone: <strong>+91 {m.phone}</strong>
                          {m.whatsappNumber && m.whatsappNumber !== m.phone
                            ? ` · WA: +91 ${m.whatsappNumber}`
                            : ''}
                        </p>
                        {m.email && <p className="truncate">Email: {m.email}</p>}
                      </div>

                      {perms.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {perms.map((p) => (
                            <span
                              key={p}
                              className="px-2 py-0.5 rounded-md bg-[#E3EFEA] border border-[#1B6650]/25 text-[10px] font-semibold text-[#1B6650]"
                            >
                              {getPermissionShortLabel(p)}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="p-3 rounded-xl bg-white border border-[#E4D9BE] grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] uppercase text-[#5A736A] block">Salary</span>
                          <span className="font-bold text-[#0D3B2E] tabular-nums">
                            ₹{Number(m.salaryInr || 0).toLocaleString('en-IN')}/mo
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-[#5A736A] block">Pay Day</span>
                          <span className="font-semibold text-[#0D3B2E] tabular-nums">
                            {m.paymentDay}th
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-[#5A736A] block">Joined</span>
                          <span className="font-medium text-[#0D3B2E] tabular-nums">
                            {m.joiningDate}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#E4D9BE] flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setLetterMember(m)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#D8B45F]" />
                        <span>Letter</span>
                      </button>
                      {waApptUrl && (
                        <a
                          href={waApptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#D8B45F]" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      {waPortalUrl && (
                        <a
                          href={waPortalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[#1B6650]/40 bg-white text-[#1B6650] text-xs font-semibold"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Link</span>
                        </a>
                      )}
                      {m.active && info && info.status !== 'paid' && info.status !== 'not_joined' && (
                        <button
                          type="button"
                          onClick={() => openPayModal(m)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#C49A3B] bg-[#FDF4DF] text-[#7A570F] text-xs font-semibold cursor-pointer"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>Pay</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditForm(m)}
                        aria-label={`Edit ${m.name}`}
                        className="p-2 rounded-xl border border-[#E4D9BE] bg-white text-[#0D3B2E] cursor-pointer ml-auto"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteMemberId === m.memberId ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteMember(m)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMemberId(null)}
                            className="px-2 py-1.5 rounded-lg border border-[#E4D9BE] bg-white text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMemberId(m.memberId)}
                          aria-label={`Delete ${m.name}`}
                          className="p-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )
      ) : tab === 'salaries' ? (
        <div className="space-y-3">
          {filteredMembers.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] text-center text-sm text-[#4A645B]">
              No team members found for salary tracking.
            </div>
          ) : (
            filteredMembers.map((m) => {
              const info = memberStatuses.get(m.memberId);
              if (!info) return null;
              return (
                <article
                  key={m.memberId}
                  className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#0D3B2E]">{m.name}</h3>
                      <span className="text-xs text-[#9E7420] font-semibold">{m.role}</span>
                      {renderStatusBadge(info)}
                    </div>
                    <p className="text-xs text-[#355248] tabular-nums">
                      Monthly Salary: <strong>₹{Number(m.salaryInr).toLocaleString('en-IN')}</strong> ·
                      Paid: <strong className="text-[#1B6650]">₹{info.paidAmount.toLocaleString('en-IN')}</strong> ·
                      Pending: <strong className="text-rose-800">₹{info.remainingAmount.toLocaleString('en-IN')}</strong>
                    </p>
                    <p className="text-[11px] text-[#5A736A]">
                      Due Date: {formatDisplayDate(info.dueDateIso)}
                      {m.payoutMethod === 'upi' && m.upiId
                        ? ` · UPI: ${m.upiId}`
                        : m.bankAccountNumber
                          ? ` · A/C: ${m.bankAccountNumber} (${m.bankIfscCode || ''})`
                          : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {m.active && (
                      <button
                        type="button"
                        onClick={() => openPayModal(m)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                      >
                        <IndianRupee className="w-3.5 h-3.5 text-[#D8B45F]" />
                        <span>{info.status === 'paid' ? 'Add Bonus / Partial' : 'Record Salary Paid'}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPayments.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] text-center text-sm text-[#4A645B]">
              No salary payments recorded for {formatMonthKeyLabel(selectedMonth)}.
            </div>
          ) : (
            filteredPayments.map((p) => {
              const member = memberById.get(p.memberId);
              const waPaidUrl = member
                ? buildTeamSalaryPaidWhatsAppUrl({
                    member,
                    payment: p,
                    doctorName: doctor.name,
                    clinicName,
                  })
                : null;
              return (
                <article
                  key={p.paymentId}
                  className="p-4 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#0D3B2E]">{p.memberName}</span>
                      <span className="px-2 py-0.5 rounded-md bg-[#E3EFEA] border border-[#1B6650]/30 text-[10px] font-bold uppercase text-[#1B6650]">
                        {p.paymentMode}
                      </span>
                      <span className="text-xs text-[#5A736A] tabular-nums">
                        {formatMonthKeyLabel(p.monthKey)}
                      </span>
                    </div>
                    <p className="text-xs text-[#4A645B] tabular-nums">
                      Paid on {formatDisplayDate(p.paymentDate)}
                      {p.reference ? ` · Ref: ${p.reference}` : ''}
                      {p.notes ? ` · ${p.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-base font-bold text-[#0D3B2E] tabular-nums mr-1">
                      ₹{Number(p.amountInr).toLocaleString('en-IN')}
                    </span>
                    {waPaidUrl && (
                      <a
                        href={waPaidUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1B6650] text-[#FAF6EE] text-[11px] font-semibold"
                      >
                        <MessageCircle className="w-3 h-3 text-[#D8B45F]" />
                        <span>Receipt</span>
                      </a>
                    )}
                    {confirmDeletePaymentId === p.paymentId ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDeletePayment(p.paymentId)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePaymentId(null)}
                          className="px-2 py-1.5 rounded-lg border border-[#E4D9BE] bg-white text-[11px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePaymentId(p.paymentId)}
                        aria-label="Delete payment record"
                        className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Add / Edit Team Member Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#09261E]/70 p-3 sm:p-6 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveMember}
            className="relative w-full max-w-2xl rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] shadow-2xl overflow-hidden my-4"
          >
            <div className="px-5 py-4 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold">
                {form.memberId ? 'Edit Team Member' : 'Register Team Member'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Full Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., Ramesh Kumar"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Role / Designation *</label>
                  <input
                    type="text"
                    list="team-role-presets"
                    required
                    value={form.role}
                    onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                    placeholder="e.g., Panchkarma Therapist"
                    className={inputCls}
                  />
                  <datalist id="team-role-presets">
                    {ROLE_PRESETS.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className={labelCls}>Email (optional)</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="staff@example.com"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Phone Number (10 digits) *</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={form.phone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setForm((p) => ({
                        ...p,
                        phone: digits,
                        whatsappNumber: p.whatsappSameAsPhone ? digits : p.whatsappNumber,
                      }));
                    }}
                    placeholder="9876543210"
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0D3B2E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.whatsappSameAsPhone}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setForm((p) => ({
                          ...p,
                          whatsappSameAsPhone: checked,
                          whatsappNumber: checked ? p.phone : p.whatsappNumber,
                        }));
                      }}
                      className="w-4 h-4 accent-[#0D3B2E]"
                    />
                    <span>WhatsApp number is same as phone number</span>
                  </label>
                  {!form.whatsappSameAsPhone && (
                    <div>
                      <label className={labelCls}>WhatsApp Number (10 digits) *</label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={form.whatsappNumber}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            whatsappNumber: e.target.value.replace(/\D/g, '').slice(0, 10),
                          }))
                        }
                        placeholder="9876543210"
                        className={`${inputCls} tabular-nums`}
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Age</label>
                  <input
                    type="number"
                    min={14}
                    max={100}
                    value={form.age}
                    onChange={(e) => setForm((p) => ({ ...p, age: e.target.value }))}
                    placeholder="28"
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Gender</label>
                  <select
                    value={form.gender}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        gender: e.target.value as '' | 'Female' | 'Male' | 'Other',
                      }))
                    }
                    className={inputCls}
                  >
                    <option value="">Select</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Full Address</label>
                  <textarea
                    rows={2}
                    value={form.address}
                    onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="House / Street, City, State, PIN"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Joining Date *</label>
                  <input
                    type="date"
                    required
                    value={form.joiningDate}
                    onChange={(e) => setForm((p) => ({ ...p, joiningDate: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Salary (₹/mo) *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.salaryInr}
                      onChange={(e) => setForm((p) => ({ ...p, salaryInr: e.target.value }))}
                      placeholder="15000"
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Pay Day (1–28) *</label>
                    <input
                      type="number"
                      min={1}
                      max={28}
                      required
                      value={form.paymentDay}
                      onChange={(e) => setForm((p) => ({ ...p, paymentDay: e.target.value }))}
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              {/* Payout Method */}
              <div className="pt-3 border-t border-[#E4D9BE] space-y-3">
                <label className={labelCls}>Salary Payment Details (Bank / UPI / Cash)</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'bank', label: 'Bank', icon: <Landmark className="w-3.5 h-3.5" /> },
                      { id: 'upi', label: 'UPI ID', icon: <Smartphone className="w-3.5 h-3.5" /> },
                      { id: 'cash', label: 'Cash', icon: <Banknote className="w-3.5 h-3.5" /> },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, payoutMethod: opt.id }))}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        form.payoutMethod === opt.id
                          ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                          : 'bg-white text-[#0D3B2E] border-[#E4D9BE]'
                      }`}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>

                {form.payoutMethod === 'bank' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={form.bankAccountName}
                      onChange={(e) => setForm((p) => ({ ...p, bankAccountName: e.target.value }))}
                      placeholder="Account Holder Name"
                      className={inputCls}
                    />
                    <input
                      type="text"
                      value={form.bankName}
                      onChange={(e) => setForm((p) => ({ ...p, bankName: e.target.value }))}
                      placeholder="Bank Name"
                      className={inputCls}
                    />
                    <input
                      type="text"
                      value={form.bankAccountNumber}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, bankAccountNumber: e.target.value }))
                      }
                      placeholder="Account Number"
                      className={`${inputCls} tabular-nums`}
                    />
                    <input
                      type="text"
                      value={form.bankIfscCode}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, bankIfscCode: e.target.value.toUpperCase() }))
                      }
                      placeholder="IFSC Code"
                      className={`${inputCls} uppercase tabular-nums`}
                    />
                  </div>
                )}

                {form.payoutMethod === 'upi' && (
                  <input
                    type="text"
                    value={form.upiId}
                    onChange={(e) => setForm((p) => ({ ...p, upiId: e.target.value }))}
                    placeholder="UPI ID (e.g., name@okaxis)"
                    className={inputCls}
                  />
                )}
              </div>

              {/* Staff Portal Role Permissions */}
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#1B6650]" />
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0D3B2E]">
                    Team Panel Access Permissions (Optional)
                  </p>
                </div>
                <p className="text-[11px] text-[#4A645B]">
                  Assign sections this team member can open via your unique Team Panel link after signing in with Google using their registered <strong>email address</strong>.
                </p>
                <div className="space-y-2 pt-1">
                  {TEAM_PERMISSION_OPTIONS.map((opt) => {
                    const checked = form.permissions.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#E3EFEA] border-[#1B6650]/40'
                            : 'bg-white border-[#E4D9BE] hover:border-[#C49A3B]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(opt.id)}
                          className="w-4 h-4 accent-[#0D3B2E] mt-0.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0D3B2E]">{opt.label}</div>
                          <div className="text-[11px] text-[#5A736A]">{opt.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0D3B2E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
                    className="w-4 h-4 accent-[#0D3B2E]"
                  />
                  <span>Active Team Member</span>
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] bg-white text-xs font-semibold text-[#355248] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingMember}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingMember ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 text-[#D8B45F]" />
                    )}
                    <span>{savingMember ? 'Saving...' : 'Save Member'}</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Record Salary Payment Modal */}
      {payingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#09261E]/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold">Record Salary Payment</h2>
                <p className="text-xs text-[#D8B45F]">
                  {payingMember.name} · {formatMonthKeyLabel(selectedMonth)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingMember(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className={labelCls}>Amount Paid (₹) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className={`${inputCls} tabular-nums font-bold`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Mode *</label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as TeamPaymentMode)}
                    className={inputCls}
                  >
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls}>UTR / Reference No. (optional)</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Transaction ID or receipt no."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Notes (optional)</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g., Full salary for month"
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingMember(null)}
                  className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] bg-white text-xs font-semibold text-[#355248] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPayment}
                  className="px-5 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPayment ? 'Saving...' : 'Confirm Paid'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Official Appointment Letter Modal (NO Ayurveez watermark — ONLY Doctor & Clinic Name!) */}
      {letterMember && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/75 p-3 sm:p-6 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl overflow-hidden my-4">
            <div className="px-4 sm:px-5 py-3 bg-[#0D3B2E] text-[#FAF6EE] flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Appointment Letter Preview</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingLetter}
                  onClick={() => void handleDownloadAppointmentLetter()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {downloadingLetter ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Download Image</span>
                </button>
                {(() => {
                  const waUrl = buildTeamAppointmentWhatsAppUrl({
                    member: letterMember,
                    doctorName: doctor.name,
                    clinicName,
                    doctorWhatsApp,
                  });
                  return waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6650] hover:bg-[#134E3C] text-white text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Send via WhatsApp</span>
                    </a>
                  ) : null;
                })()}
                <button
                  type="button"
                  onClick={() => setLetterMember(null)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-6 overflow-x-auto bg-[#f3f4f6]">
              {/* Pure RGB/hex white official letter — ZERO third-party or platform watermark */}
              <div
                ref={letterRef}
                style={{
                  backgroundColor: '#ffffff',
                  color: '#111827',
                  width: '100%',
                  minWidth: '620px',
                  padding: '44px 48px',
                  border: '1px solid #d1d5db',
                  fontFamily: 'Georgia, "Times New Roman", serif',
                }}
              >
                <div
                  style={{
                    borderBottom: '2px solid #111827',
                    paddingBottom: '18px',
                    marginBottom: '24px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '16px',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: '24px',
                        fontWeight: 700,
                        letterSpacing: '0.02em',
                        color: '#000000',
                        textTransform: 'uppercase',
                      }}
                    >
                      {clinicName}
                    </div>
                    {clinicAddress && (
                      <div style={{ fontSize: '12px', color: '#374151', marginTop: '4px' }}>
                        {clinicAddress}
                      </div>
                    )}
                    {clinicPhone && (
                      <div style={{ fontSize: '12px', color: '#111827', marginTop: '2px' }}>
                        Phone: {clinicPhone}
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: '#000000' }}>
                      {doctor.name}
                    </div>
                    {doctor.degree && (
                      <div style={{ fontSize: '12px', color: '#374151', marginTop: '2px' }}>
                        {doctor.degree}
                      </div>
                    )}
                    {doctor.registrationNumber && (
                      <div style={{ fontSize: '11px', color: '#4b5563', marginTop: '2px' }}>
                        Reg. No.: {doctor.registrationNumber}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '17px',
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    textDecoration: 'underline',
                    marginBottom: '22px',
                    color: '#000000',
                  }}
                >
                  Letter of Appointment
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '13px',
                    marginBottom: '20px',
                    color: '#111827',
                  }}
                >
                  <div>
                    <strong>To:</strong> {letterMember.name}
                    {letterMember.address ? (
                      <div style={{ fontSize: '12px', color: '#374151', marginTop: '2px', maxWidth: '340px' }}>
                        {letterMember.address}
                      </div>
                    ) : null}
                    <div style={{ fontSize: '12px', color: '#374151', marginTop: '2px' }}>
                      Phone: +91 {letterMember.phone}
                      {letterMember.email ? ` | Email: ${letterMember.email}` : ''}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <strong>Date:</strong> {formatDisplayDate(getTodayIso())}
                  </div>
                </div>

                <p style={{ fontSize: '13.5px', lineHeight: 1.7, marginBottom: '16px', color: '#111827' }}>
                  <strong>Subject:</strong> Appointment as <strong>{letterMember.role}</strong> at{' '}
                  <strong>{clinicName}</strong>
                </p>

                <p style={{ fontSize: '13.5px', lineHeight: 1.75, marginBottom: '16px', color: '#111827' }}>
                  Dear {letterMember.name},
                </p>

                <p style={{ fontSize: '13.5px', lineHeight: 1.75, marginBottom: '18px', color: '#111827' }}>
                  We are pleased to offer you the position of <strong>{letterMember.role}</strong> at{' '}
                  <strong>{clinicName}</strong>, effective from{' '}
                  <strong>{formatDisplayDate(letterMember.joiningDate)}</strong>. We welcome you to
                  our clinic team and look forward to your dedication, professionalism, and patient care.
                </p>

                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '13px',
                    marginBottom: '20px',
                    color: '#111827',
                  }}
                >
                  <tbody>
                    <tr>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px', fontWeight: 700, width: '38%' }}>
                        Designation
                      </td>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px' }}>
                        {letterMember.role}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px', fontWeight: 700 }}>
                        Date of Joining
                      </td>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px' }}>
                        {formatDisplayDate(letterMember.joiningDate)}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px', fontWeight: 700 }}>
                        Monthly Remuneration
                      </td>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px' }}>
                        ₹{Number(letterMember.salaryInr || 0).toLocaleString('en-IN')} per month
                      </td>
                    </tr>
                    <tr>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px', fontWeight: 700 }}>
                        Salary Payment Schedule
                      </td>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px' }}>
                        On or around the {letterMember.paymentDay}th day of every month
                      </td>
                    </tr>
                    <tr>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px', fontWeight: 700 }}>
                        Workplace
                      </td>
                      <td style={{ border: '1px solid #d1d5db', padding: '8px 12px' }}>
                        {clinicName}
                        {clinicAddress ? `, ${clinicAddress}` : ''}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ fontSize: '12.5px', lineHeight: 1.7, color: '#374151', marginBottom: '34px' }}>
                  <strong style={{ color: '#111827' }}>Key Terms:</strong>
                  <ol style={{ margin: '6px 0 0 18px', padding: 0 }}>
                    <li>Maintain strict confidentiality of all patient and clinic records at all times.</li>
                    <li>Follow clinic timings, hygiene standards, and duties assigned by the consulting doctor.</li>
                    <li>Provide reasonable prior notice before taking leave or ending employment.</li>
                  </ol>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end',
                    marginTop: '48px',
                    fontSize: '13px',
                    color: '#111827',
                  }}
                >
                  <div>
                    <div style={{ borderTop: '1px solid #111827', width: '190px', paddingTop: '6px' }}>
                      <strong>{letterMember.name}</strong>
                    </div>
                    <div style={{ fontSize: '11px', color: '#4b5563' }}>Employee Signature &amp; Date</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ borderTop: '1px solid #111827', width: '210px', paddingTop: '6px', marginLeft: 'auto' }}>
                      <strong>{doctor.name}</strong>
                    </div>
                    <div style={{ fontSize: '11px', color: '#4b5563' }}>
                      {clinicName}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
