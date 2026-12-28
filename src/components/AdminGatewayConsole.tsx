import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  FileText,
  IndianRupee,
  Link2,
  Mail,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Stethoscope,
  Trash2,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { auth } from '../lib/firebase';
import {
  adminDeleteCatalogProduct,
  adminRejectAppointmentPayment,
  adminResendPaymentEmail,
  adminSaveCatalogProduct,
  adminToggleCatalogProductActive,
  adminUpdateDoctorPayout,
  adminUpdatePlatformSettings,
  adminVerifyAppointmentPayment,
  getPlatformSettings,
  getPrescriptionByIdForAdmin,
  listAllAppointmentsForAdmin,
  listAllCatalogProductsForAdmin,
  listAllDoctorsForAdmin,
  listAllPrescriptionsForAdmin,
  listAllUsersForAdmin,
  listGatewayEventsForAdmin,
  pushGatewaySyncEvent,
  syncGatewayNow,
  type GatewayEventItem,
  type GatewayEventsResponse,
} from '../lib/firestoreService';
import {
  AYURVEEZ_PAY_CONFIG,
  AYURVEEZ_PAYMENT_DETAILS,
  buildAyurveezPayCheckoutUrl,
  buildWhatsAppVerifyUrl,
  formatConsultationModeLabel,
  formatDisplayDate,
  formatInr,
  formatTimestampDisplay,
  getTodayIso,
  type Appointment,
  type CatalogProduct,
  type CatalogProductCategory,
  type DoctorPublic,
  type PayoutStatus,
  type Prescription,
  type UserProfile,
} from '../lib/types';
import { AdminCatalogSyncPanel } from './AdminCatalogSyncPanel';
import { AdminOrdersPanel } from './AdminOrdersPanel';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';

export type GatewayTab = 'overview' | 'orders' | 'payments' | 'settings' | 'catalog';
type PaymentStatusTab = 'all' | 'pending' | 'verified' | 'rejected';
type MetricSectionId = 'payments' | 'doctors' | 'patients' | 'catalog';

interface AdminGatewayConsoleProps {
  activeTab: GatewayTab;
  onChangeTab: (tab: GatewayTab) => void;
  onOpenDoctors?: () => void;
  onOpenPendingDoctors?: () => void;
  onOpenPatients?: () => void;
  onOpenGoogleUsers?: () => void;
}

const EMPTY_PRODUCT_FORM = {
  productId: '',
  title: '',
  description: '',
  category: 'workshop' as CatalogProductCategory,
  priceInr: '',
  active: true,
  isNew: true,
};

interface SmallMetricBoxProps {
  label: string;
  value: string | number;
  tone?: 'default' | 'accent' | 'positive' | 'warn' | 'danger';
  onClick?: () => void;
}

const SmallMetricBox: React.FC<SmallMetricBoxProps> = ({
  label,
  value,
  tone = 'default',
  onClick,
}) => {
  const toneCls =
    tone === 'accent'
      ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E] hover:bg-[#134E3C]'
      : tone === 'positive'
        ? 'bg-[#E3EFEA] text-[#0D3B2E] border-[#1B6650]/25 hover:border-[#1B6650]'
        : tone === 'warn'
          ? 'bg-[#FDF4DF] text-[#0D3B2E] border-[#C49A3B]/40 hover:border-[#9E7420]'
          : tone === 'danger'
            ? 'bg-rose-50 text-rose-900 border-rose-200 hover:border-rose-400'
            : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]/50';
  const labelCls =
    tone === 'accent'
      ? 'text-[#D8B45F]'
      : tone === 'positive'
        ? 'text-[#1B6650]'
        : tone === 'warn'
          ? 'text-[#9E7420]'
          : tone === 'danger'
            ? 'text-rose-700'
            : 'text-[#5A736A]';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full text-left px-3 py-2.5 rounded-xl border ${toneCls} min-w-0 cursor-pointer transition-colors group`}
      >
        <div className={`flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider ${labelCls}`}>
          <span className="truncate">{label}</span>
          <ChevronRight className="w-3 h-3 opacity-60 group-hover:opacity-100 shrink-0" />
        </div>
        <div className="font-mono text-base sm:text-lg font-bold tabular-nums leading-tight mt-0.5 truncate">
          {value}
        </div>
      </button>
    );
  }

  return (
    <div className={`px-3 py-2.5 rounded-xl border ${toneCls} min-w-0`}>
      <div className={`text-[10px] font-semibold uppercase tracking-wider truncate ${labelCls}`}>
        {label}
      </div>
      <div className="font-mono text-base sm:text-lg font-bold tabular-nums leading-tight mt-0.5 truncate">
        {value}
      </div>
    </div>
  );
};

interface CollapsibleMetricSectionProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}

const CollapsibleMetricSection: React.FC<CollapsibleMetricSectionProps> = ({
  title,
  subtitle,
  icon,
  open,
  onToggle,
  actionLabel,
  onAction,
  children,
}) => (
  <section className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F2EBD9]/50 cursor-pointer transition-colors"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-8 h-8 rounded-lg bg-[#E3EFEA] text-[#0D3B2E] flex items-center justify-center shrink-0">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[#0D3B2E] truncate">{title}</div>
          <div className="text-[11px] text-[#5A736A] truncate tabular-nums">{subtitle}</div>
        </div>
      </div>
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9E7420] shrink-0">
        <span className="hidden sm:inline">{open ? 'Hide' : 'Show'}</span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </span>
    </button>
    {open && (
      <div className="px-4 pb-4 pt-2 border-t border-[#E4D9BE]/80 space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {children}
        </div>
        {actionLabel && onAction && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onAction}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B6650] hover:text-[#0D3B2E] cursor-pointer"
            >
              <span>{actionLabel}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    )}
  </section>
);

export const AdminGatewayConsole: React.FC<AdminGatewayConsoleProps> = ({
  activeTab,
  onChangeTab,
  onOpenDoctors,
  onOpenPendingDoctors,
  onOpenPatients,
  onOpenGoogleUsers,
}) => {
  const { user, profile, authReady } = useAuth();
  const isAuthorizedAdmin = Boolean(
    authReady && user && profile?.role === 'admin' && auth.currentUser?.uid === user.uid
  );

  // Shared Ayurveez Connect state
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [allDoctors, setAllDoctors] = useState<DoctorPublic[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [gatewayFeed, setGatewayFeed] = useState<GatewayEventsResponse>({
    events: [],
    redisConfigured: false,
    webhookConfigured: false,
    gatewayConfigured: false,
    gatewayHost: '',
    syncConfigured: false,
    syncHost: '',
  });
  const [paymentSearch, setPaymentSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState<'ping' | 'snapshot' | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [showSyncGuide, setShowSyncGuide] = useState(false);

  // Dashboard state
  const [openSections, setOpenSections] = useState<Record<MetricSectionId, boolean>>({
    payments: false,
    doctors: false,
    patients: false,
    catalog: false,
  });
  const [paymentTab, setPaymentTab] = useState<PaymentStatusTab>('pending');
  useEffect(() => {
    if (activeTab === 'overview' && paymentTab === 'all') {
      setPaymentTab('pending');
    }
  }, [activeTab, paymentTab]);
  const [globalSearch, setGlobalSearch] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupNotFound, setLookupNotFound] = useState(false);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  const [meetingLinks, setMeetingLinks] = useState<Record<string, string>>({});
  const [payoutDrafts, setPayoutDrafts] = useState<
    Record<string, { status: PayoutStatus; reference: string; date: string }>
  >({});
  const [lastVerified, setLastVerified] = useState<{
    apt: Appointment;
    emailSent: boolean;
    emailMessage: string;
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Appointment | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Catalog & Services state
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCatalogItem, setSelectedCatalogItem] = useState<CatalogProduct | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [deleteProductTarget, setDeleteProductTarget] = useState<CatalogProduct | null>(null);

  // Businesses (Merchant details & Bank/UPI/Fee settings) state
  const [settingsForm, setSettingsForm] = useState({
    businessName: AYURVEEZ_PAY_CONFIG.businessName as string,
    websiteUrl: AYURVEEZ_PAY_CONFIG.websiteUrl as string,
    supportEmail: AYURVEEZ_PAYMENT_DETAILS.supportEmail as string,
    gatewayBaseUrl: AYURVEEZ_PAY_CONFIG.baseUrl as string,
    platformFeePct: String(AYURVEEZ_PAYMENT_DETAILS.defaultPlatformFeePct),
    upiId: AYURVEEZ_PAYMENT_DETAILS.upiId as string,
    accountName: AYURVEEZ_PAYMENT_DETAILS.accountName as string,
    bankName: AYURVEEZ_PAYMENT_DETAILS.bankName as string,
    accountNumber: AYURVEEZ_PAYMENT_DETAILS.accountNumber as string,
    ifscCode: AYURVEEZ_PAYMENT_DETAILS.ifscCode as string,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [editingSettings, setEditingSettings] = useState(false);
  const [settingsBackup, setSettingsBackup] = useState<typeof settingsForm | null>(null);

  const toggleSection = (id: MetricSectionId) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleTestTwoWaySync = async () => {
    setSyncBusy('ping');
    setSyncFeedback(null);
    const result = await syncGatewayNow();
    if (result.ok) {
      setSyncFeedback({
        ok: true,
        message: `Connected & synced! Ping succeeded and ${result.count ?? 0} product(s) pulled from AYURVEEZ PAY.`,
      });
    } else {
      setSyncFeedback({
        ok: false,
        message: result.error || 'Could not reach AYURVEEZ PAY sync endpoint.',
      });
    }
    setSyncBusy(null);
  };

  const handleOrderUpdated = (updated: GatewayEventItem) => {
    setGatewayFeed((prev) => ({
      ...prev,
      events: prev.events.map((ev) => (ev.bookingId === updated.bookingId ? updated : ev)),
    }));
  };

  const handlePushFullSnapshot = async () => {
    setSyncBusy('snapshot');
    setSyncFeedback(null);
    const result = await pushGatewaySyncEvent('sync.snapshot', {
      businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
      sentAt: new Date().toISOString(),
      settings: {
        businessName: settingsForm.businessName.trim(),
        websiteUrl: settingsForm.websiteUrl.trim(),
        supportEmail: settingsForm.supportEmail.trim(),
        platformFeePct: Number(settingsForm.platformFeePct) || 0,
        upiId: settingsForm.upiId.trim(),
        accountName: settingsForm.accountName.trim(),
        bankName: settingsForm.bankName.trim(),
        accountNumber: settingsForm.accountNumber.trim(),
        ifscCode: settingsForm.ifscCode.trim(),
      },
      catalog: catalog.map((item) => ({
        productId: item.productId,
        title: item.title,
        description: item.description || '',
        category: item.category,
        priceInr: item.priceInr,
        active: item.active,
      })),
      payments: appointments.slice(0, 100).map((apt) => ({
        bookingId: apt.bookingId || apt.appointmentId,
        paymentStatus: apt.paymentStatus || 'pending',
        totalPayable: apt.totalPayable ?? apt.consultationFee ?? 0,
        date: apt.date,
        slot: apt.slot,
        doctorName: apt.doctorName,
      })),
    });
    setSyncFeedback({
      ok: result.synced,
      message: result.synced
        ? `Full snapshot synced (${catalog.length} catalog items, ${Math.min(appointments.length, 100)} payment statuses).`
        : result.message,
    });
    setSyncBusy(null);
  };

  const loadData = async (isActive?: () => boolean) => {
    if (!auth.currentUser || !isAuthorizedAdmin) {
      if (!isActive || isActive()) {
        setLoading(false);
        setAppointments([]);
        setCatalog([]);
        setAllDoctors([]);
        setUsers([]);
        setPrescriptions([]);
      }
      return;
    }
    setLoading(true);
    try {
      const [apts, settings, prodList, docList, userList, rxList, gwEvents] = await Promise.all([
        listAllAppointmentsForAdmin(),
        getPlatformSettings(),
        listAllCatalogProductsForAdmin().catch(() => []),
        listAllDoctorsForAdmin().catch(() => []),
        listAllUsersForAdmin().catch(() => []),
        listAllPrescriptionsForAdmin().catch(() => []),
        listGatewayEventsForAdmin().catch(() => ({
          events: [],
          redisConfigured: false,
          webhookConfigured: false,
          gatewayConfigured: false,
          gatewayHost: '',
          syncConfigured: false,
          syncHost: '',
        })),
      ]);
      if (isActive && !isActive()) return;
      setAppointments(apts);
      setCatalog(prodList);
      setAllDoctors(docList);
      setUsers(userList);
      setPrescriptions(rxList);
      setGatewayFeed(gwEvents);

      setSettingsForm({
        businessName: settings.businessName || AYURVEEZ_PAY_CONFIG.businessName,
        websiteUrl: settings.websiteUrl || AYURVEEZ_PAY_CONFIG.websiteUrl,
        supportEmail: settings.supportEmail || AYURVEEZ_PAYMENT_DETAILS.supportEmail,
        gatewayBaseUrl: settings.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl,
        platformFeePct: String(settings.platformFeePct),
        upiId: settings.upiId || AYURVEEZ_PAYMENT_DETAILS.upiId,
        accountName: settings.accountName || AYURVEEZ_PAYMENT_DETAILS.accountName,
        bankName: settings.bankName || AYURVEEZ_PAYMENT_DETAILS.bankName,
        accountNumber: settings.accountNumber || AYURVEEZ_PAYMENT_DETAILS.accountNumber,
        ifscCode: settings.ifscCode || AYURVEEZ_PAYMENT_DETAILS.ifscCode,
      });

      const links: Record<string, string> = {};
      const payouts: Record<string, { status: PayoutStatus; reference: string; date: string }> = {};
      apts.forEach((a) => {
        links[a.appointmentId] = a.consultationLink || '';
        payouts[a.appointmentId] = {
          status: a.payoutStatus || 'unpaid',
          reference: a.payoutReference || '',
          date: a.payoutDate || getTodayIso(),
        };
      });
      setMeetingLinks(links);
      setPayoutDrafts(payouts);
      setError(null);
    } catch {
      if (!isActive || isActive()) {
        setError('Could not load Ayurveez Connect data. Ensure you are signed in with ayurveez@gmail.com.');
      }
    } finally {
      if (!isActive || isActive()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    if (!isAuthorizedAdmin) {
      setLoading(false);
      return () => {
        active = false;
      };
    }
    void loadData(() => active);
    return () => {
      active = false;
    };
  }, [isAuthorizedAdmin, user?.uid]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (printRx) return;
        if (deleteProductTarget) setDeleteProductTarget(null);
        else if (rejectTarget) setRejectTarget(null);
        else if (showProductForm) setShowProductForm(false);
        else if (selectedCatalogItem) setSelectedCatalogItem(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [printRx, rejectTarget, deleteProductTarget, showProductForm, selectedCatalogItem]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 4000);
  };

  const copyValue = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  // --- Payment Verification Actions ---
  const handleVerify = async (apt: Appointment) => {
    setBusyId(apt.appointmentId);
    setError(null);
    setLastVerified(null);
    try {
      const link = (meetingLinks[apt.appointmentId] || '').trim();
      const { updated, emailResult } = await adminVerifyAppointmentPayment(apt, link);
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === updated.appointmentId ? updated : a))
      );
      setLastVerified({
        apt: updated,
        emailSent: emailResult.sent,
        emailMessage: emailResult.message,
      });
      if (emailResult.sent) {
        flashNotice(
          `Booking ${updated.bookingId || updated.appointmentId} verified and confirmation emailed.`
        );
      } else {
        setError(
          `Booking verified, but confirmation email failed: ${emailResult.message} Use Resend below.`
        );
      }
      void pushGatewaySyncEvent('payment.verified', {
        bookingId: updated.bookingId || updated.appointmentId,
        amountPaise: updated.amountPaise,
        status: 'VERIFIED',
      });
      setPaymentTab('verified');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.appointmentId);
    setError(null);
    try {
      const { updated, emailResult } = await adminRejectAppointmentPayment(
        rejectTarget,
        rejectReason
      );
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === updated.appointmentId ? updated : a))
      );
      setRejectTarget(null);
      setRejectReason('');
      if (emailResult.sent) {
        flashNotice(
          `Payment ${updated.bookingId || updated.appointmentId} rejected and patient emailed.`
        );
      } else {
        setError(
          `Payment rejected, but email failed: ${emailResult.message} Use Resend in the Rejected tab.`
        );
      }
      void pushGatewaySyncEvent('payment.rejected', {
        bookingId: updated.bookingId || updated.appointmentId,
        status: 'REJECTED',
        reason: rejectReason.trim(),
      });
      setPaymentTab('rejected');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResendEmail = async (apt: Appointment, type: 'verified' | 'rejected') => {
    setBusyId(`resend_${apt.appointmentId}`);
    setError(null);
    try {
      const res = await adminResendPaymentEmail(apt, type);
      setAppointments((prev) =>
        prev.map((a) => {
          if (a.appointmentId !== apt.appointmentId) return a;
          return type === 'verified'
            ? {
                ...a,
                verificationEmailStatus: res.sent ? 'sent' : 'failed',
                verificationEmailError: res.sent ? '' : res.message,
              }
            : {
                ...a,
                rejectionEmailStatus: res.sent ? 'sent' : 'failed',
                rejectionEmailError: res.sent ? '' : res.message,
              };
        })
      );
      if (lastVerified?.apt.appointmentId === apt.appointmentId && type === 'verified') {
        setLastVerified({
          apt: {
            ...apt,
            verificationEmailStatus: res.sent ? 'sent' : 'failed',
            verificationEmailError: res.sent ? '' : res.message,
          },
          emailSent: res.sent,
          emailMessage: res.message,
        });
      }
      if (res.sent) {
        flashNotice(`Email resent successfully to ${apt.patientEmail}.`);
      } else {
        setError(`Resend failed: ${res.message}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePayout = async (apt: Appointment) => {
    const draft = payoutDrafts[apt.appointmentId] || {
      status: apt.payoutStatus || 'unpaid',
      reference: apt.payoutReference || '',
      date: apt.payoutDate || getTodayIso(),
    };
    const payoutAmount = Number(apt.payoutAmount ?? apt.consultationFee ?? 0);
    setBusyId(`payout_${apt.appointmentId}`);
    setError(null);
    try {
      await adminUpdateDoctorPayout(apt.appointmentId, {
        payoutStatus: draft.status,
        payoutAmount,
        payoutReference: draft.reference,
        payoutDate: draft.date,
      });
      setAppointments((prev) =>
        prev.map((a) =>
          a.appointmentId === apt.appointmentId
            ? {
                ...a,
                payoutStatus: draft.status,
                payoutAmount,
                payoutReference: draft.reference,
                payoutDate: draft.date,
              }
            : a
        )
      );
      flashNotice(`Payout status saved for ${apt.doctorName} (${apt.bookingId || apt.appointmentId}).`);
    } catch {
      setError('Could not save doctor payout status.');
    } finally {
      setBusyId(null);
    }
  };

  // --- Exact Rx Lookup ---
  const handleExactRxLookup = async () => {
    const clean = globalSearch.trim();
    if (!clean) return;
    setLookupBusy(true);
    setLookupNotFound(false);
    try {
      const found = await getPrescriptionByIdForAdmin(clean);
      if (found) {
        setPrescriptions((prev) =>
          prev.some((x) => x.prescriptionId === found.prescriptionId) ? prev : [found, ...prev]
        );
        setPrintRx(found);
      } else {
        setLookupNotFound(true);
      }
    } catch {
      setLookupNotFound(true);
    } finally {
      setLookupBusy(false);
    }
  };

  // --- Catalog CRUD Actions ---
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    setError(null);
    try {
      const saved = await adminSaveCatalogProduct({
        productId: productForm.productId,
        title: productForm.title,
        description: productForm.description,
        category: productForm.category,
        priceInr: Number(productForm.priceInr),
        active: productForm.active,
        isNew: productForm.isNew,
      });
      setCatalog((prev) => {
        const exists = prev.some((p) => p.productId === saved.productId);
        const next = exists
          ? prev.map((p) => (p.productId === saved.productId ? saved : p))
          : [...prev, saved];
        return next.sort((a, b) => a.title.localeCompare(b.title));
      });
      if (selectedCatalogItem?.productId === saved.productId) {
        setSelectedCatalogItem(saved);
      }
      setShowProductForm(false);
      setProductForm(EMPTY_PRODUCT_FORM);
      void pushGatewaySyncEvent('catalog.saved', {
        productId: saved.productId,
        title: saved.title,
        category: saved.category,
        priceInr: saved.priceInr,
        active: saved.active,
      });
      flashNotice(`Saved "${saved.title}" to Ayurveez Connect catalog.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save catalog item.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProduct = async (item: CatalogProduct) => {
    setBusyId(`toggle_${item.productId}`);
    setError(null);
    try {
      const nextActive = !item.active;
      await adminToggleCatalogProductActive(item.productId, nextActive);
      setCatalog((prev) =>
        prev.map((p) => (p.productId === item.productId ? { ...p, active: nextActive } : p))
      );
      if (selectedCatalogItem?.productId === item.productId) {
        setSelectedCatalogItem({ ...item, active: nextActive });
      }
      void pushGatewaySyncEvent('catalog.toggled', {
        productId: item.productId,
        active: nextActive,
      });
      flashNotice(`${item.title} is now ${nextActive ? 'active' : 'paused'}.`);
    } catch {
      setError('Could not update catalog item status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deleteProductTarget) return;
    setBusyId(`del_${deleteProductTarget.productId}`);
    setError(null);
    try {
      await adminDeleteCatalogProduct(deleteProductTarget.productId);
      setCatalog((prev) => prev.filter((p) => p.productId !== deleteProductTarget.productId));
      if (selectedCatalogItem?.productId === deleteProductTarget.productId) {
        setSelectedCatalogItem(null);
      }
      void pushGatewaySyncEvent('catalog.deleted', {
        productId: deleteProductTarget.productId,
      });
      flashNotice(`Removed "${deleteProductTarget.title}" from catalog.`);
      setDeleteProductTarget(null);
    } catch {
      setError('Could not delete catalog item.');
    } finally {
      setBusyId(null);
    }
  };

  // --- Merchant & Bank/UPI/Fee Settings Save ---
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const pct = Number(settingsForm.platformFeePct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
      setError('Platform fee percentage must be between 0% and 50%.');
      return;
    }
    if (!settingsForm.upiId.trim()) {
      setError('Please enter a valid Ayurveez Connect UPI ID.');
      return;
    }
    setSavingSettings(true);
    setError(null);
    try {
      await adminUpdatePlatformSettings(
        {
          platformFeePct: pct,
          upiId: settingsForm.upiId,
          accountName: settingsForm.accountName,
          bankName: settingsForm.bankName,
          accountNumber: settingsForm.accountNumber,
          ifscCode: settingsForm.ifscCode,
          businessName: settingsForm.businessName || AYURVEEZ_PAY_CONFIG.businessName,
          websiteUrl: settingsForm.websiteUrl || AYURVEEZ_PAY_CONFIG.websiteUrl,
          supportEmail: settingsForm.supportEmail || AYURVEEZ_PAYMENT_DETAILS.supportEmail,
          gatewayBaseUrl: settingsForm.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl,
        },
        user?.email || AYURVEEZ_PAYMENT_DETAILS.supportEmail
      );
      void pushGatewaySyncEvent('settings.updated', {
        businessName: settingsForm.businessName || AYURVEEZ_PAY_CONFIG.businessName,
        platformFeePct: pct,
        upiId: settingsForm.upiId,
      });
      flashNotice('Ayurveez Connect business & payment settings saved.');
      setEditingSettings(false);
      setSettingsBackup(null);
    } catch {
      setError('Could not save Ayurveez Connect settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  // --- Computed Metrics (Ayurveez Connect only) ---
  const pendingList = appointments.filter(
    (a) => a.paymentStatus === 'pending' || a.status === 'payment_pending'
  );
  const verifiedList = appointments.filter(
    (a) =>
      a.paymentStatus === 'verified' ||
      (!a.paymentStatus && a.status !== 'payment_pending' && a.status !== 'cancelled')
  );
  const rejectedList = appointments.filter((a) => a.paymentStatus === 'rejected');

  const totalCollected = verifiedList.reduce((sum, a) => sum + Number(a.totalPayable ?? 0), 0);
  const unpaidDoctorPayouts = verifiedList
    .filter((a) => (a.payoutStatus || 'unpaid') === 'unpaid')
    .reduce((sum, a) => sum + Number(a.payoutAmount ?? a.consultationFee ?? 0), 0);
  const paidDoctorPayouts = verifiedList
    .filter((a) => a.payoutStatus === 'paid')
    .reduce((sum, a) => sum + Number(a.payoutAmount ?? a.consultationFee ?? 0), 0);

  const approvedDoctors = allDoctors.filter((d) => d.approvalStatus === 'approved' && !d.blocked);
  const pendingDoctors = allDoctors.filter((d) => d.approvalStatus === 'pending');
  const rejectedDoctors = allDoctors.filter((d) => d.approvalStatus === 'rejected');
  const lockedDoctors = allDoctors.filter((d) => d.blocked || d.approvalStatus === 'locked');

  const doctorIds = new Set(allDoctors.map((d) => d.doctorId));
  const googleUsers = users.filter((u) => u.role !== 'admin');
  const googleOnlyDoctors = googleUsers.filter((u) => u.role === 'doctor' && !doctorIds.has(u.uid));

  const patients = users.filter((u) => u.role === 'patient');
  const activePatients = patients.filter((p) => !p.blocked);
  const lockedPatients = patients.filter((p) => p.blocked);

  const activeCatalogCount = catalog.filter((p) => p.active).length;
  const pausedCatalogCount = catalog.length - activeCatalogCount;

  // --- Universal Search across EVERYTHING ---
  const rawQuery = globalSearch.trim();
  const q = rawQuery.toLowerCase();

  const matchesAppointment = (a: Appointment) => {
    if (!q) return true;
    const id = (a.bookingId || a.appointmentId || '').toLowerCase();
    const amt = a.totalPayable !== undefined ? a.totalPayable.toFixed(2) : '';
    const fee = a.consultationFee !== undefined ? String(a.consultationFee) : '';
    return (
      id.includes(q) ||
      a.patientName.toLowerCase().includes(q) ||
      (a.patientEmail || '').toLowerCase().includes(q) ||
      (a.whatsappNumber || a.patientMobile || '').toLowerCase().includes(q) ||
      a.doctorName.toLowerCase().includes(q) ||
      amt.includes(q) ||
      fee.includes(q) ||
      (a.payoutReference || '').toLowerCase().includes(q) ||
      (a.payoutStatus || '').toLowerCase().includes(q) ||
      (a.paymentStatus || '').toLowerCase().includes(q) ||
      (a.consultationMode || '').toLowerCase().includes(q) ||
      (a.clinicName || '').toLowerCase().includes(q) ||
      a.date.toLowerCase().includes(q) ||
      a.slot.toLowerCase().includes(q)
    );
  };

  const searchDoctors = q
    ? allDoctors.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.registrationNumber.toLowerCase().includes(q) ||
          d.stateCouncil.toLowerCase().includes(q) ||
          d.slug.toLowerCase().includes(q) ||
          d.doctorId.toLowerCase().includes(q) ||
          (d.specialization || '').toLowerCase().includes(q)
      )
    : [];

  const searchPatients = q
    ? patients.filter(
        (p) =>
          p.uid.toLowerCase().includes(q) ||
          p.displayName.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.mobile || '').toLowerCase().includes(q)
      )
    : [];

  const searchGoogleOnlyDoctors = q
    ? googleOnlyDoctors.filter(
        (u) =>
          u.uid.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.mobile || '').toLowerCase().includes(q)
      )
    : [];

  const searchPrescriptions = q
    ? prescriptions.filter(
        (rx) =>
          rx.prescriptionId.toLowerCase().includes(q) ||
          rx.patientId.toLowerCase().includes(q) ||
          rx.patientName.toLowerCase().includes(q) ||
          rx.doctorName.toLowerCase().includes(q) ||
          rx.doctorRegNumber.toLowerCase().includes(q) ||
          rx.diagnosis.toLowerCase().includes(q)
      )
    : [];

  const searchCatalog = q
    ? catalog.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.productId.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          String(item.priceInr).includes(q) ||
          (item.description || '').toLowerCase().includes(q)
      )
    : [];

  const searchPayments = q ? appointments.filter(matchesAppointment) : [];

  const basePaymentList =
    paymentTab === 'all'
      ? appointments
      : paymentTab === 'pending'
        ? pendingList
        : paymentTab === 'verified'
          ? verifiedList
          : rejectedList;

  const pq = paymentSearch.trim().toLowerCase();
  const activePaymentList =
    activeTab === 'payments' && pq
      ? basePaymentList.filter((a) => {
          const id = (a.bookingId || a.appointmentId || '').toLowerCase();
          return (
            id.includes(pq) ||
            a.patientName.toLowerCase().includes(pq) ||
            (a.patientEmail || '').toLowerCase().includes(pq) ||
            a.doctorName.toLowerCase().includes(pq) ||
            String(a.totalPayable ?? a.consultationFee ?? '').includes(pq) ||
            (a.payoutReference || '').toLowerCase().includes(pq) ||
            a.date.toLowerCase().includes(pq)
          );
        })
      : basePaymentList;

  const cq = catalogSearch.trim().toLowerCase();
  const visibleCatalog = !cq
    ? catalog
    : catalog.filter(
        (item) =>
          item.title.toLowerCase().includes(cq) ||
          item.productId.toLowerCase().includes(cq) ||
          item.category.toLowerCase().includes(cq) ||
          String(item.priceInr).includes(cq)
      );

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';
  const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5';

  const openEditCatalogItem = (item: CatalogProduct) => {
    setProductForm({
      productId: item.productId,
      title: item.title,
      description: item.description || '',
      category: item.category,
      priceInr: String(item.priceInr),
      active: item.active,
      isNew: false,
    });
    setShowProductForm(true);
  };

  return (
    <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Desktop Admin Sidebar */}
        <aside className="hidden lg:flex flex-col w-56 shrink-0 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-3 space-y-1 sticky top-20">
          <div className="px-3 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9E7420]">
            Admin Menu
          </div>
          {(
            [
              { id: 'overview', label: 'Dashboard', icon: <ShieldCheck className="w-4 h-4" /> },
              { id: 'orders', label: 'Order Details', icon: <ShoppingBag className="w-4 h-4" /> },
              { id: 'catalog', label: 'Catalog', icon: <Package className="w-4 h-4" /> },
              { id: 'payments', label: 'Payment Gateway', icon: <CreditCard className="w-4 h-4" /> },
              { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
            ] as const
          ).map((nav) => {
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => onChangeTab(nav.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                    : 'text-[#102A22] hover:bg-[#E3EFEA]'
                }`}
              >
                <span className={active ? 'text-[#D8B45F]' : 'text-[#0D3B2E]'}>{nav.icon}</span>
                <span>{nav.label}</span>
              </button>
            );
          })}
          <div className="pt-2 mt-2 border-t border-[#E4D9BE]">
            <a
              href={`${(settingsForm.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl).replace(/\/+$/, '')}/?business=${AYURVEEZ_PAY_CONFIG.businessSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#0D3B2E] hover:bg-[#E3EFEA] transition-colors"
            >
              <ExternalLink className="w-4 h-4 text-[#9E7420]" />
              <span>Open AYURVEEZ PAY</span>
            </a>
          </div>
        </aside>

        <div className="flex-1 min-w-0 w-full space-y-5">
      {/* Compact Page Heading */}
      <div className="flex items-start justify-between gap-3 border-b border-[#E4D9BE] pb-4">
        <div className="min-w-0 space-y-0.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7420] truncate">
            {settingsForm.businessName || AYURVEEZ_PAY_CONFIG.businessName}
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold text-[#0D3B2E] leading-tight">
            {activeTab === 'overview'
              ? 'Dashboard'
              : activeTab === 'orders'
                ? 'Order Details'
                : activeTab === 'payments'
                  ? 'Payment Gateway'
                  : activeTab === 'settings'
                    ? 'Settings'
                    : 'Catalog & Services'}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          aria-label="Refresh data"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#0D3B2E]/30 text-[#0D3B2E] text-xs font-semibold cursor-pointer hover:bg-[#0D3B2E]/5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Status Banners */}
      {notice && (
        <div className="p-3 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-xs sm:text-sm text-[#0D3B2E] font-medium">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* VIEW: ORDER DETAILS */}
      {activeTab === 'orders' && (
        <AdminOrdersPanel
          gatewayEvents={gatewayFeed.events}
          appointments={appointments}
          gatewayBaseUrl={settingsForm.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl}
          onOrderUpdated={handleOrderUpdated}
        />
      )}

      {/* ================================================================= */}
      {/* VIEW 1: DASHBOARD (Universal Search, Collapsible Metrics, Payments) */}
      {/* ================================================================= */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {/* Universal Search Bar */}
          <div className="space-y-1.5">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#9E7420] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => {
                    setGlobalSearch(e.target.value);
                    setLookupNotFound(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && rawQuery.toLowerCase().startsWith('rx_')) {
                      void handleExactRxLookup();
                    }
                  }}
                  placeholder="Search bookings, payments, doctors, patients, Rx ID, catalog..."
                  className="w-full pl-10 pr-9 py-2.5 sm:py-3 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]"
                />
                {globalSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalSearch('');
                      setLookupNotFound(false);
                    }}
                    aria-label="Clear search"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#4A645B] hover:bg-[#F2EBD9] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {rawQuery.toLowerCase().startsWith('rx_') && searchPrescriptions.length === 0 && (
                <button
                  type="button"
                  disabled={lookupBusy}
                  onClick={() => void handleExactRxLookup()}
                  className="px-4 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {lookupBusy ? '...' : 'Lookup Rx'}
                </button>
              )}
            </div>
            {lookupNotFound && (
              <p className="text-xs text-rose-700 font-medium">
                No prescription found with ID &ldquo;{rawQuery}&rdquo;.
              </p>
            )}
          </div>

          {/* Search Results View when query is active */}
          {q ? (
            <div className="space-y-4">
              {/* Payments & Bookings */}
              <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F2EBD9]/70 text-[11px] font-bold uppercase tracking-wider text-[#0D3B2E]">
                  Payments &amp; Bookings ({searchPayments.length})
                </div>
                {searchPayments.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#5A736A]">No matching payments or bookings.</p>
                ) : (
                  <div className="divide-y divide-[#ECE6D8]">
                    {searchPayments.slice(0, 20).map((apt) => {
                      const state =
                        apt.paymentStatus === 'verified'
                          ? 'verified'
                          : apt.paymentStatus === 'rejected'
                            ? 'rejected'
                            : 'pending';
                      return (
                        <button
                          key={apt.appointmentId}
                          type="button"
                          onClick={() => {
                            setPaymentTab(state);
                            setGlobalSearch('');
                          }}
                          className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FAF6EE] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-[#0D3B2E]">
                                {apt.bookingId || apt.appointmentId}
                              </span>
                              <span className="text-[10px] font-semibold uppercase text-[#9E7420]">
                                {state}
                              </span>
                            </div>
                            <div className="text-xs text-[#355248] truncate">
                              {apt.patientName} → {apt.doctorName} · {apt.date}
                            </div>
                          </div>
                          <span className="font-mono text-xs font-bold text-[#0D3B2E] tabular-nums shrink-0">
                            {formatInr(apt.totalPayable ?? apt.consultationFee ?? 0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Doctors */}
              <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F2EBD9]/70 text-[11px] font-bold uppercase tracking-wider text-[#0D3B2E]">
                  Doctors ({searchDoctors.length + searchGoogleOnlyDoctors.length})
                </div>
                {searchDoctors.length === 0 && searchGoogleOnlyDoctors.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#5A736A]">No matching doctors.</p>
                ) : (
                  <div className="divide-y divide-[#ECE6D8]">
                    {searchDoctors.slice(0, 15).map((doc) => (
                      <button
                        key={doc.doctorId}
                        type="button"
                        onClick={() => onOpenDoctors?.()}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FAF6EE] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0D3B2E] truncate">{doc.name}</div>
                          <div className="text-[11px] text-[#5A736A] truncate">
                            {doc.degree} · Reg: {doc.registrationNumber} · {doc.approvalStatus}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#9E7420] shrink-0" />
                      </button>
                    ))}
                    {searchGoogleOnlyDoctors.slice(0, 15).map((u) => (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => (onOpenGoogleUsers ? onOpenGoogleUsers() : onOpenDoctors?.())}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FAF6EE] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0D3B2E] truncate">{u.displayName}</div>
                          <div className="text-[11px] text-[#5A736A] truncate">
                            {u.email} · Google sign-in only (registration incomplete)
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#9E7420] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Patients */}
              <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F2EBD9]/70 text-[11px] font-bold uppercase tracking-wider text-[#0D3B2E]">
                  Patients ({searchPatients.length})
                </div>
                {searchPatients.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#5A736A]">No matching patients.</p>
                ) : (
                  <div className="divide-y divide-[#ECE6D8]">
                    {searchPatients.slice(0, 15).map((p) => (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => onOpenPatients?.()}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FAF6EE] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0D3B2E] truncate">
                            {p.displayName}
                          </div>
                          <div className="text-[11px] text-[#5A736A] truncate">
                            {p.email}
                            {p.mobile ? ` · ${p.mobile}` : ''}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#9E7420] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Prescriptions */}
              <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F2EBD9]/70 text-[11px] font-bold uppercase tracking-wider text-[#0D3B2E]">
                  Prescriptions ({searchPrescriptions.length})
                </div>
                {searchPrescriptions.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#5A736A]">No matching prescriptions.</p>
                ) : (
                  <div className="divide-y divide-[#ECE6D8]">
                    {searchPrescriptions.slice(0, 15).map((rx) => (
                      <button
                        key={rx.prescriptionId}
                        type="button"
                        onClick={() => setPrintRx(rx)}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FAF6EE] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0D3B2E] truncate">
                            {rx.patientName} — {rx.diagnosis}
                          </div>
                          <div className="text-[11px] text-[#5A736A] font-mono truncate">
                            {rx.prescriptionId} · {rx.date}
                          </div>
                        </div>
                        <FileText className="w-4 h-4 text-[#1B6650] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Catalog Items */}
              <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F2EBD9]/70 text-[11px] font-bold uppercase tracking-wider text-[#0D3B2E]">
                  Catalog Items ({searchCatalog.length})
                </div>
                {searchCatalog.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#5A736A]">No matching catalog items.</p>
                ) : (
                  <div className="divide-y divide-[#ECE6D8]">
                    {searchCatalog.map((item) => (
                      <button
                        key={item.productId}
                        type="button"
                        onClick={() => {
                          setSelectedCatalogItem(item);
                          onChangeTab('catalog');
                        }}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FAF6EE] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0D3B2E] truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[#5A736A] truncate capitalize">
                            {item.category} · {item.active ? 'Active' : 'Paused'}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#0D3B2E] tabular-nums shrink-0">
                          {formatInr(item.priceInr)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Collapsible Metric Sections (click arrow/header to expand small boxes) */}
              <div className="space-y-2.5">
                <CollapsibleMetricSection
                  title="Payment & Transaction Metrics"
                  subtitle={`${pendingList.length} pending · ${verifiedList.length} verified · ${formatInr(totalCollected)}`}
                  icon={<IndianRupee className="w-4 h-4" />}
                  open={openSections.payments}
                  onToggle={() => toggleSection('payments')}
                  actionLabel="Open Payment Gateway"
                  onAction={() => {
                    setPaymentTab('all');
                    onChangeTab('payments');
                  }}
                >
                  <SmallMetricBox
                    label="Pending"
                    value={pendingList.length}
                    tone="warn"
                    onClick={() => {
                      setPaymentTab('pending');
                      onChangeTab('payments');
                    }}
                  />
                  <SmallMetricBox
                    label="Verified"
                    value={verifiedList.length}
                    tone="positive"
                    onClick={() => {
                      setPaymentTab('verified');
                      onChangeTab('payments');
                    }}
                  />
                  <SmallMetricBox
                    label="Rejected"
                    value={rejectedList.length}
                    tone="danger"
                    onClick={() => {
                      setPaymentTab('rejected');
                      onChangeTab('payments');
                    }}
                  />
                  <SmallMetricBox
                    label="Verified Total"
                    value={formatInr(totalCollected)}
                    tone="accent"
                    onClick={() => {
                      setPaymentTab('verified');
                      onChangeTab('payments');
                    }}
                  />
                  <SmallMetricBox
                    label="Unpaid Payouts"
                    value={formatInr(unpaidDoctorPayouts)}
                    tone="warn"
                    onClick={() => {
                      setPaymentTab('verified');
                      onChangeTab('payments');
                    }}
                  />
                  <SmallMetricBox
                    label="Paid Payouts"
                    value={formatInr(paidDoctorPayouts)}
                    tone="positive"
                    onClick={() => {
                      setPaymentTab('verified');
                      onChangeTab('payments');
                    }}
                  />
                </CollapsibleMetricSection>

                <CollapsibleMetricSection
                  title="Doctor Metrics"
                  subtitle={`${allDoctors.length} total · ${approvedDoctors.length} approved · ${pendingDoctors.length} pending`}
                  icon={<Stethoscope className="w-4 h-4" />}
                  open={openSections.doctors}
                  onToggle={() => toggleSection('doctors')}
                  actionLabel={pendingDoctors.length > 0 ? 'Review pending doctors' : 'Open doctor database'}
                  onAction={() =>
                    pendingDoctors.length > 0 ? onOpenPendingDoctors?.() : onOpenDoctors?.()
                  }
                >
                  <SmallMetricBox
                    label="Total Doctors"
                    value={allDoctors.length}
                    tone="accent"
                    onClick={() => onOpenDoctors?.()}
                  />
                  <SmallMetricBox
                    label="Approved"
                    value={approvedDoctors.length}
                    tone="positive"
                    onClick={() => onOpenDoctors?.()}
                  />
                  <SmallMetricBox
                    label="Pending"
                    value={pendingDoctors.length}
                    tone="warn"
                    onClick={() => onOpenPendingDoctors?.()}
                  />
                  <SmallMetricBox
                    label="Rejected"
                    value={rejectedDoctors.length}
                    tone="danger"
                    onClick={() => onOpenDoctors?.()}
                  />
                  <SmallMetricBox
                    label="Locked"
                    value={lockedDoctors.length}
                    tone="danger"
                    onClick={() => onOpenDoctors?.()}
                  />
                  <SmallMetricBox
                    label="Google Only"
                    value={googleOnlyDoctors.length}
                    tone="warn"
                    onClick={() => (onOpenGoogleUsers ? onOpenGoogleUsers() : onOpenDoctors?.())}
                  />
                </CollapsibleMetricSection>

                <CollapsibleMetricSection
                  title="Patient Metrics"
                  subtitle={`${patients.length} patients · ${googleUsers.length} total Google sign-ins`}
                  icon={<Users className="w-4 h-4" />}
                  open={openSections.patients}
                  onToggle={() => toggleSection('patients')}
                  actionLabel="View Google sign-ins"
                  onAction={() => (onOpenGoogleUsers ? onOpenGoogleUsers() : onOpenPatients?.())}
                >
                  <SmallMetricBox
                    label="Total Patients"
                    value={patients.length}
                    tone="accent"
                    onClick={() => onOpenPatients?.()}
                  />
                  <SmallMetricBox
                    label="Active"
                    value={activePatients.length}
                    tone="positive"
                    onClick={() => onOpenPatients?.()}
                  />
                  <SmallMetricBox
                    label="Locked"
                    value={lockedPatients.length}
                    tone="danger"
                    onClick={() => onOpenPatients?.()}
                  />
                  <SmallMetricBox
                    label="Google Sign-Ins"
                    value={googleUsers.length}
                    tone="accent"
                    onClick={() => (onOpenGoogleUsers ? onOpenGoogleUsers() : onOpenPatients?.())}
                  />
                </CollapsibleMetricSection>

                <CollapsibleMetricSection
                  title="Catalog & Services Metrics"
                  subtitle={`${catalog.length} catalog · ${approvedDoctors.length} services · ${prescriptions.length} prescriptions`}
                  icon={<Package className="w-4 h-4" />}
                  open={openSections.catalog}
                  onToggle={() => toggleSection('catalog')}
                  actionLabel="Manage catalog & services"
                  onAction={() => onChangeTab('catalog')}
                >
                  <SmallMetricBox
                    label="Catalog Items"
                    value={catalog.length}
                    tone="accent"
                    onClick={() => onChangeTab('catalog')}
                  />
                  <SmallMetricBox
                    label="Active Items"
                    value={activeCatalogCount}
                    tone="positive"
                    onClick={() => onChangeTab('catalog')}
                  />
                  <SmallMetricBox
                    label="Paused Items"
                    value={pausedCatalogCount}
                    tone="warn"
                    onClick={() => onChangeTab('catalog')}
                  />
                  <SmallMetricBox
                    label="Services"
                    value={approvedDoctors.length}
                    onClick={() => onChangeTab('catalog')}
                  />
                  <SmallMetricBox
                    label="Prescriptions"
                    value={prescriptions.length}
                    onClick={() => onOpenPatients?.()}
                  />
                </CollapsibleMetricSection>
              </div>

              {/* Post-Verification WhatsApp Banner */}
              {lastVerified && (() => {
                const waUrl = buildWhatsAppVerifyUrl(lastVerified.apt);
                return (
                  <div className="p-4 rounded-2xl bg-[#E3EFEA] border-2 border-[#1B6650] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-bold text-[#0D3B2E] inline-flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#1B6650] shrink-0" />
                        <span className="truncate">
                          Verified: {lastVerified.apt.bookingId || lastVerified.apt.appointmentId} (
                          {lastVerified.apt.patientName})
                        </span>
                      </div>
                      <p className="text-xs text-[#2C4A3F]">
                        {lastVerified.emailSent
                          ? 'Confirmation email sent from ayurveez@gmail.com.'
                          : `Email failed: ${lastVerified.emailMessage}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!lastVerified.emailSent && (
                        <button
                          type="button"
                          disabled={busyId === `resend_${lastVerified.apt.appointmentId}`}
                          onClick={() => void handleResendEmail(lastVerified.apt, 'verified')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Resend Email</span>
                        </button>
                      )}
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-white text-xs font-bold"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setLastVerified(null)}
                        aria-label="Dismiss banner"
                        className="p-2 rounded-lg text-[#0D3B2E] hover:bg-[#0D3B2E]/10 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Payment Verification Queue (Slide-friendly horizontal tabs on mobile) */}
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-[#9E7420]">
                    Payment Verification Queue
                  </h2>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1 -mx-0.5 px-0.5">
                  <button
                    type="button"
                    onClick={() => setPaymentTab('pending')}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      paymentTab === 'pending'
                        ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                        : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
                    }`}
                  >
                    Pending ({pendingList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentTab('verified')}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      paymentTab === 'verified'
                        ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                        : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
                    }`}
                  >
                    Verified ({verifiedList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentTab('rejected')}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      paymentTab === 'rejected'
                        ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                        : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
                    }`}
                  >
                    Rejected ({rejectedList.length})
                  </button>
                </div>

                {loading ? (
                  <div className="space-y-3">
                    {[1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]"
                      />
                    ))}
                  </div>
                ) : activePaymentList.length === 0 ? (
                  <div className="p-8 sm:p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-1.5">
                    <Clock className="w-7 h-7 text-[#9E7420] mx-auto" />
                    <p className="font-display text-xl font-semibold text-[#0D3B2E]">
                      No {paymentTab} transactions
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activePaymentList.map((apt) => {
                      const bookingId = apt.bookingId || apt.appointmentId;
                      const waUrl = buildWhatsAppVerifyUrl(apt);
                      const payout = payoutDrafts[apt.appointmentId] || {
                        status: apt.payoutStatus || 'unpaid',
                        reference: apt.payoutReference || '',
                        date: apt.payoutDate || getTodayIso(),
                      };
                      const consultationFee = Number(apt.consultationFee ?? 0);
                      const platformFee = Number(apt.platformFee ?? 0);
                      const totalPayable = Number(apt.totalPayable ?? consultationFee);

                      return (
                        <article
                          key={apt.appointmentId}
                          className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-3.5"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-[#0D3B2E] bg-[#F2EBD9] px-2 py-0.5 rounded-md">
                                  {bookingId}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${
                                    paymentTab === 'verified'
                                      ? 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30'
                                      : paymentTab === 'rejected'
                                        ? 'text-rose-800 bg-rose-50 border-rose-200'
                                        : 'text-[#9E7420] bg-[#FDF4DF] border-[#C49A3B]/40'
                                  }`}
                                >
                                  {paymentTab}
                                </span>
                                <span className="text-[11px] font-medium text-[#1B6650]">
                                  {formatConsultationModeLabel(apt.consultationMode)}
                                </span>
                              </div>
                              <div className="text-sm text-[#102A22]">
                                <strong>{apt.patientName}</strong>
                                {apt.patientEmail ? (
                                  <span className="text-xs text-[#4A645B] break-all">
                                    {' '}· {apt.patientEmail}
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-xs text-[#2C4A3F]">
                                {apt.doctorName} ·{' '}
                                <span className="tabular-nums font-semibold">
                                  {formatDisplayDate(apt.date)} at {apt.slot}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#5A736A] tabular-nums">
                                Submitted: {formatTimestampDisplay(apt.paymentSubmittedAt || apt.createdAt)}
                              </div>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-[#E4D9BE] lg:min-w-[220px] space-y-1 text-xs shrink-0">
                              <div className="flex justify-between gap-4">
                                <span className="text-[#5A736A]">Fee + {apt.platformFeePct ?? 2}%</span>
                                <span className="font-mono font-semibold tabular-nums">
                                  {formatInr(consultationFee + platformFee)}
                                </span>
                              </div>
                              {Number(apt.discountAmount ?? 0) > 0 ? (
                                <div className="flex justify-between gap-4">
                                  <span className="text-[#5A736A]">Discount</span>
                                  <span className="font-mono font-semibold tabular-nums text-[#1B6650]">
                                    −{formatInr(apt.discountAmount)}
                                  </span>
                                </div>
                              ) : Number(apt.matchingAmount ?? 0) > 0 ? (
                                <div className="flex justify-between gap-4">
                                  <span className="text-[#5A736A]">Matching</span>
                                  <span className="font-mono font-semibold tabular-nums text-[#9E7420]">
                                    +{formatInr(apt.matchingAmount)}
                                  </span>
                                </div>
                              ) : null}
                              <div className="pt-1 border-t border-[#ECE6D8] flex justify-between items-baseline gap-4">
                                <span className="font-bold text-[#0D3B2E] uppercase tracking-wider text-[10px]">
                                  Exact Amount
                                </span>
                                <span className="font-mono text-base font-bold text-[#0D3B2E] tabular-nums">
                                  {formatInr(totalPayable)}
                                </span>
                              </div>
                            </div>
                          </div>

                          {paymentTab === 'pending' && (
                            <div className="pt-3 border-t border-[#E4D9BE] space-y-2.5">
                              <div className="relative">
                                <Video className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={meetingLinks[apt.appointmentId] || ''}
                                  onChange={(e) =>
                                    setMeetingLinks((prev) => ({
                                      ...prev,
                                      [apt.appointmentId]: e.target.value,
                                    }))
                                  }
                                  placeholder="Add meeting link or clinic note..."
                                  className={`${inputCls} pl-9`}
                                />
                              </div>
                              <div className="flex gap-2 justify-end">
                                <button
                                  type="button"
                                  disabled={busyId === apt.appointmentId}
                                  onClick={() => {
                                    setRejectTarget(apt);
                                    setRejectReason('');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span>Reject</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === apt.appointmentId}
                                  onClick={() => void handleVerify(apt)}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-4 h-4 text-[#D8B45F]" />
                                  <span>
                                    {busyId === apt.appointmentId ? 'Verifying...' : 'Verify & Confirm'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}

                          {paymentTab === 'verified' && (
                            <div className="pt-3 border-t border-[#E4D9BE] space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs space-y-0.5 min-w-0">
                                  {apt.consultationLink && (
                                    <p className="text-[#0D3B2E] break-all">
                                      <strong>Link:</strong> {apt.consultationLink}
                                    </p>
                                  )}
                                  <p
                                    className={`font-medium ${
                                      apt.verificationEmailStatus === 'failed'
                                        ? 'text-rose-700'
                                        : apt.verificationEmailStatus === 'sent'
                                          ? 'text-[#1B6650]'
                                          : 'text-[#5A736A]'
                                    }`}
                                  >
                                    Email:{' '}
                                    {apt.verificationEmailStatus === 'sent'
                                      ? 'Sent'
                                      : apt.verificationEmailStatus === 'failed'
                                        ? `Failed (${apt.verificationEmailError || 'error'})`
                                        : 'Not sent'}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busyId === `resend_${apt.appointmentId}`}
                                    onClick={() => void handleResendEmail(apt, 'verified')}
                                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                                      apt.verificationEmailStatus === 'failed'
                                        ? 'bg-rose-700 text-white'
                                        : 'border border-[#0D3B2E]/30 text-[#0D3B2E]'
                                    }`}
                                  >
                                    <Mail className="w-3.5 h-3.5" />
                                    <span>Resend</span>
                                  </button>
                                  {waUrl && (
                                    <a
                                      href={waUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B6650] text-white text-xs font-semibold"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5" />
                                      <span>WhatsApp</span>
                                    </a>
                                  )}
                                </div>
                              </div>

                              <div className="p-3 rounded-xl bg-white border border-[#E4D9BE] space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-bold uppercase tracking-wider text-[#9E7420]">
                                    Doctor Payout ({formatInr(apt.payoutAmount ?? consultationFee)})
                                  </span>
                                  <span className="text-[10px] font-semibold uppercase text-[#1B6650]">
                                    {payout.status}
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                  <select
                                    value={payout.status}
                                    onChange={(e) =>
                                      setPayoutDrafts((prev) => ({
                                        ...prev,
                                        [apt.appointmentId]: {
                                          ...payout,
                                          status: e.target.value as PayoutStatus,
                                        },
                                      }))
                                    }
                                    className={inputCls}
                                  >
                                    <option value="unpaid">Unpaid</option>
                                    <option value="paid">Paid</option>
                                  </select>
                                  <input
                                    type="text"
                                    value={payout.reference}
                                    onChange={(e) =>
                                      setPayoutDrafts((prev) => ({
                                        ...prev,
                                        [apt.appointmentId]: { ...payout, reference: e.target.value },
                                      }))
                                    }
                                    placeholder="UTR / Ref"
                                    className={inputCls}
                                  />
                                  <input
                                    type="date"
                                    value={payout.date}
                                    onChange={(e) =>
                                      setPayoutDrafts((prev) => ({
                                        ...prev,
                                        [apt.appointmentId]: { ...payout, date: e.target.value },
                                      }))
                                    }
                                    className={inputCls}
                                  />
                                  <button
                                    type="button"
                                    disabled={busyId === `payout_${apt.appointmentId}`}
                                    onClick={() => void handleSavePayout(apt)}
                                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    <Save className="w-3.5 h-3.5 text-[#D8B45F]" />
                                    <span>Save</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {paymentTab === 'rejected' && (
                            <div className="pt-3 border-t border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="text-xs space-y-0.5">
                                {apt.paymentRejectionReason && (
                                  <p className="text-rose-800">
                                    <strong>Reason:</strong> {apt.paymentRejectionReason}
                                  </p>
                                )}
                                <p className="text-[#5A736A]">
                                  Rejection email: {apt.rejectionEmailStatus || 'not sent'}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={busyId === `resend_${apt.appointmentId}`}
                                onClick={() => void handleResendEmail(apt, 'rejected')}
                                className="self-start inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span>Resend Email</span>
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 1B: PAYMENT GATEWAY (All Transactions + Webhook Feed & Sync) */}
      {/* ================================================================= */}
      {activeTab === 'payments' && (
        <div className="space-y-5">
          {/* Gateway Link & Two-Way Sync Status */}
          <section className="rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] overflow-hidden">
            <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D8B45F]">
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>AYURVEEZ PAY · {AYURVEEZ_PAY_CONFIG.businessSlug}</span>
                </div>
                <p className="text-xs text-[#D6E4DE] leading-relaxed">
                  Inbound webhook:{' '}
                  <strong className={gatewayFeed.webhookConfigured ? 'text-[#8FE3B8]' : 'text-[#F5C56B]'}>
                    {gatewayFeed.webhookConfigured ? 'Configured' : 'Needs YOUPI_WEBHOOK_SECRET'}
                  </strong>{' '}
                  · Outbound sync:{' '}
                  <strong className={gatewayFeed.syncConfigured ? 'text-[#8FE3B8]' : 'text-[#F5C56B]'}>
                    {gatewayFeed.syncConfigured
                      ? `Linked (${gatewayFeed.syncHost})`
                      : 'Needs sync env vars'}
                  </strong>
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#B6CFC5]">
                  <span>Inbound URL:</span>
                  <span className="font-mono text-[#FAF6EE] break-all">
                    {gatewayFeed.publicWebhookUrl || 'https://ayurveez-connect.vercel.app/api/youpi/webhook'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(
                        'webhookUrl',
                        gatewayFeed.publicWebhookUrl || 'https://ayurveez-connect.vercel.app/api/youpi/webhook'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#134E3C] text-[#D8B45F] hover:bg-[#1B6650] cursor-pointer"
                  >
                    {copiedKey === 'webhookUrl' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'webhookUrl' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={syncBusy !== null}
                  onClick={() => void handleTestTwoWaySync()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#134E3C] hover:bg-[#1B6650] text-[#FAF6EE] border border-[#D8B45F]/40 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#D8B45F] ${syncBusy === 'ping' ? 'animate-spin' : ''}`} />
                  <span>{syncBusy === 'ping' ? 'Syncing...' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  disabled={syncBusy !== null}
                  onClick={() => void handlePushFullSnapshot()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#134E3C] hover:bg-[#1B6650] text-[#FAF6EE] border border-[#FAF6EE]/20 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <Save className="w-3.5 h-3.5 text-[#8FE3B8]" />
                  <span>{syncBusy === 'snapshot' ? 'Pushing...' : 'Push Snapshot'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSyncGuide((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-[#FAF6EE] text-xs font-semibold cursor-pointer transition-colors"
                >
                  <span>Setup Guide</span>
                  {showSyncGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                <a
                  href={`${(settingsForm.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl).replace(/\/+$/, '')}/?business=${AYURVEEZ_PAY_CONFIG.businessSlug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-xs font-bold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Gateway</span>
                </a>
              </div>
            </div>

            {syncFeedback && (
              <div
                className={`px-4 sm:px-5 py-2.5 text-xs font-medium border-t ${
                  syncFeedback.ok
                    ? 'bg-[#134E3C] border-[#8FE3B8]/30 text-[#C6F6D5]'
                    : 'bg-[#3B2A0C] border-[#F5C56B]/30 text-[#FCE5A2]'
                }`}
              >
                {syncFeedback.message}
              </div>
            )}

            {showSyncGuide && (
              <div className="px-4 sm:px-5 py-4 bg-[#092B21] border-t border-[#FAF6EE]/10 space-y-3 text-xs text-[#D6E4DE]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <p className="font-bold text-[#D8B45F] uppercase tracking-wider text-[10px]">
                      1. On Ayurveez Connect (server env vars only)
                    </p>
                    <p className="font-mono text-[11px] text-[#FAF6EE] leading-relaxed">
                      YOUPI_WEBHOOK_SECRET=&lt;shared-secret&gt;
                      <br />
                      YOUPI_GATEWAY_URL=https://ayurveez-pg.vercel.app
                      <br />
                      YOUPI_SYNC_URL=https://ayurveez-pg.vercel.app/api/youpi/sync
                      <br />
                      YOUPI_WEBHOOK_URL=https://ayurveez-connect.vercel.app/api/youpi/webhook
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <p className="font-bold text-[#D8B45F] uppercase tracking-wider text-[10px]">
                      2. On AYURVEEZ PAY (ayurveez-pg.vercel.app)
                    </p>
                    <p className="leading-relaxed">
                      Set its outbound webhook URL to{' '}
                      <span className="font-mono text-[#FAF6EE] break-all">
                        {gatewayFeed.publicWebhookUrl || 'https://ayurveez-connect.vercel.app/api/youpi/webhook'}
                      </span>{' '}
                      and merchant catalog export URL to{' '}
                      <span className="font-mono text-[#FAF6EE] break-all">
                        https://ayurveez-connect.vercel.app/api/youpi/catalog
                      </span>
                      . Sign webhooks with <span className="font-mono text-[#FAF6EE]">X-Gateway-Signature</span> or{' '}
                      <span className="font-mono text-[#FAF6EE]">X-Ayurveez-Signature</span> using the same{' '}
                      <span className="font-mono text-[#FAF6EE]">YOUPI_WEBHOOK_SECRET</span>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copyValue(
                      'envTemplate',
                      [
                        'YOUPI_WEBHOOK_SECRET=',
                        'YOUPI_GATEWAY_URL=https://ayurveez-pg.vercel.app',
                        'YOUPI_SYNC_URL=https://ayurveez-pg.vercel.app/api/youpi/sync',
                        'YOUPI_WEBHOOK_URL=https://ayurveez-connect.vercel.app/api/youpi/webhook',
                      ].join('\n')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#134E3C] hover:bg-[#1B6650] text-[#D8B45F] text-[11px] font-semibold cursor-pointer"
                >
                  {copiedKey === 'envTemplate' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'envTemplate' ? 'Env template copied' : 'Copy Env Var Template'}</span>
                </button>
              </div>
            )}
          </section>

          {/* Compact Transaction Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <SmallMetricBox label="All Txns" value={appointments.length} tone="accent" />
            <SmallMetricBox
              label="Pending"
              value={pendingList.length}
              tone="warn"
              onClick={() => setPaymentTab('pending')}
            />
            <SmallMetricBox
              label="Verified Total"
              value={formatInr(totalCollected)}
              tone="positive"
              onClick={() => setPaymentTab('verified')}
            />
            <SmallMetricBox label="Webhook Events" value={gatewayFeed.events.length} />
          </div>

          {/* Gateway Webhook Events Feed (from Upstash Redis / YouPI webhook) */}
          <section className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4D9BE] flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#0D3B2E]">
                <CreditCard className="w-4 h-4 text-[#9E7420]" />
                <span>Gateway Webhook Transactions ({gatewayFeed.events.length})</span>
              </div>
              <span className="text-[11px] text-[#5A736A]">
                {gatewayFeed.redisConfigured ? 'Redis live' : 'Local dev store'}
              </span>
            </div>
            {gatewayFeed.events.length === 0 ? (
              <p className="px-4 py-5 text-xs text-[#5A736A]">
                No webhook transactions received yet from ayurveez-pg.vercel.app. Once the webhook URL is pointed to{' '}
                <span className="font-mono">/api/youpi/webhook</span>, every gateway payment event will appear here automatically.
              </p>
            ) : (
              <div className="divide-y divide-[#ECE6D8]">
                {gatewayFeed.events.map((ev) => (
                  <div
                    key={`${ev.bookingId}_${ev.updatedAtMs}`}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-[#0D3B2E]">{ev.bookingId}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase ${
                            ev.amountMismatch
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : ev.status.includes('PAID') || ev.status.includes('SUCCESS') || ev.status === 'VERIFIED'
                                ? 'bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30'
                                : 'bg-[#FDF4DF] text-[#9E7420] border-[#C49A3B]/40'
                          }`}
                        >
                          {ev.amountMismatch ? 'AMOUNT MISMATCH' : ev.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5A736A] tabular-nums">
                        {ev.event || 'webhook'}
                        {ev.utr ? ` · UTR: ${ev.utr}` : ''}
                        {ev.updatedAtMs ? ` · ${formatTimestampDisplay(ev.updatedAtMs)}` : ''}
                      </div>
                    </div>
                    {ev.amountPaise !== undefined && (
                      <span className="font-mono font-bold text-[#0D3B2E] tabular-nums shrink-0">
                        {formatInr(ev.amountPaise / 100)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* All Booking Payment Transactions */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-[#9E7420]">
                All Booking Transactions ({activePaymentList.length})
              </h2>
              <div className="relative sm:w-72">
                <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Filter booking ID, name, amount..."
                  className={`${inputCls} pl-9 py-2`}
                />
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {(['all', 'pending', 'verified', 'rejected'] as PaymentStatusTab[]).map((tab) => {
                const count =
                  tab === 'all'
                    ? appointments.length
                    : tab === 'pending'
                      ? pendingList.length
                      : tab === 'verified'
                        ? verifiedList.length
                        : rejectedList.length;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setPaymentTab(tab)}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold capitalize whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      paymentTab === tab
                        ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                        : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
                    }`}
                  >
                    {tab} ({count})
                  </button>
                );
              })}
            </div>

            {activePaymentList.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-1.5">
                <Clock className="w-7 h-7 text-[#9E7420] mx-auto" />
                <p className="font-display text-xl font-semibold text-[#0D3B2E]">
                  No matching transactions
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activePaymentList.map((apt) => {
                  const rowState =
                    apt.paymentStatus === 'verified'
                      ? 'verified'
                      : apt.paymentStatus === 'rejected'
                        ? 'rejected'
                        : 'pending';
                  const bookingId = apt.bookingId || apt.appointmentId;
                  const waUrl = buildWhatsAppVerifyUrl(apt);
                  const consultationFee = Number(apt.consultationFee ?? 0);
                  const totalPayable = Number(apt.totalPayable ?? consultationFee);
                  const payout = payoutDrafts[apt.appointmentId] || {
                    status: apt.payoutStatus || 'unpaid',
                    reference: apt.payoutReference || '',
                    date: apt.payoutDate || getTodayIso(),
                  };
                  return (
                    <article
                      key={apt.appointmentId}
                      className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#0D3B2E] bg-[#F2EBD9] px-2 py-0.5 rounded-md">
                              {bookingId}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${
                                rowState === 'verified'
                                  ? 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30'
                                  : rowState === 'rejected'
                                    ? 'text-rose-800 bg-rose-50 border-rose-200'
                                    : 'text-[#9E7420] bg-[#FDF4DF] border-[#C49A3B]/40'
                              }`}
                            >
                              {rowState}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-[#0D3B2E]">
                            {apt.patientName} → {apt.doctorName}
                          </div>
                          <div className="text-xs text-[#5A736A] tabular-nums">
                            {formatDisplayDate(apt.date)} · {apt.slot}
                            {apt.patientEmail ? ` · ${apt.patientEmail}` : ''}
                          </div>
                        </div>
                        <div className="font-mono text-lg font-bold text-[#0D3B2E] tabular-nums shrink-0">
                          {formatInr(totalPayable)}
                        </div>
                      </div>

                      {rowState === 'pending' && (
                        <div className="pt-2 border-t border-[#E4D9BE] flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={meetingLinks[apt.appointmentId] || ''}
                            onChange={(e) =>
                              setMeetingLinks((prev) => ({
                                ...prev,
                                [apt.appointmentId]: e.target.value,
                              }))
                            }
                            placeholder="Add meeting link or clinic note..."
                            className={`${inputCls} flex-1`}
                          />
                          <div className="flex gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === apt.appointmentId}
                              onClick={() => {
                                setRejectTarget(apt);
                                setRejectReason('');
                              }}
                              className="px-3.5 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={busyId === apt.appointmentId}
                              onClick={() => void handleVerify(apt)}
                              className="px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {busyId === apt.appointmentId ? 'Verifying...' : 'Verify'}
                            </button>
                          </div>
                        </div>
                      )}

                      {rowState === 'verified' && (
                        <div className="pt-2 border-t border-[#E4D9BE] flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#1B6650] font-medium">
                            Payout: {payout.status.toUpperCase()} ({formatInr(apt.payoutAmount ?? consultationFee)})
                            {payout.reference ? ` · Ref: ${payout.reference}` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === `resend_${apt.appointmentId}`}
                              onClick={() => void handleResendEmail(apt, 'verified')}
                              className="px-3 py-1.5 rounded-lg border border-[#0D3B2E]/30 text-[#0D3B2E] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Resend Email
                            </button>
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-3 py-1.5 rounded-lg bg-[#1B6650] text-white font-semibold"
                              >
                                WhatsApp
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: SETTINGS (View Mode + Click Edit to Update Business Info) */}
      {/* ================================================================= */}
      {activeTab === 'settings' && (
        <div className="space-y-5">
          {/* Summary Card with Edit Button */}
          <section className="rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D8B45F]">
                <Settings className="w-4 h-4 shrink-0" />
                <span>Business &amp; Payment Settings</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold truncate">
                {settingsForm.businessName || AYURVEEZ_PAY_CONFIG.businessName}
              </h2>
              <p className="text-xs text-[#D6E4DE] font-mono break-all">
                Slug: {AYURVEEZ_PAY_CONFIG.businessSlug} · {settingsForm.websiteUrl}
              </p>
            </div>
            <div className="flex flex-wrap sm:flex-col sm:items-end gap-2 text-xs shrink-0">
              {!editingSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsBackup({ ...settingsForm });
                    setEditingSettings(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] font-bold cursor-pointer transition-colors"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Edit Business Info</span>
                </button>
              )}
              <span className="font-mono text-[#D8B45F]">
                Platform fee: {settingsForm.platformFeePct}%
              </span>
            </div>
          </section>

          <form onSubmit={handleSaveSettings} className="space-y-5">
            <div className="p-4 sm:p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-[#E4D9BE] pb-2.5">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#0D3B2E]">
                    Business Details
                  </h2>
                  <p className="text-xs text-[#4A645B]">
                    {editingSettings
                      ? 'Update your business details below and click Save Settings.'
                      : 'Click "Edit Business Info" above to make changes.'}
                  </p>
                </div>
                {!editingSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsBackup({ ...settingsForm });
                      setEditingSettings(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0D3B2E]/30 text-[#0D3B2E] text-xs font-semibold cursor-pointer hover:bg-[#0D3B2E]/5 shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelCls}>Business Name</label>
                  <input
                    type="text"
                    required
                    disabled={!editingSettings}
                    maxLength={120}
                    value={settingsForm.businessName}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, businessName: e.target.value }))
                    }
                    className={`${inputCls} ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Business Slug (Locked)</label>
                  <input
                    type="text"
                    disabled
                    value={AYURVEEZ_PAY_CONFIG.businessSlug}
                    className={`${inputCls} font-mono bg-[#F2EBD9] text-[#5A736A]`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Website URL</label>
                  <input
                    type="url"
                    disabled={!editingSettings}
                    maxLength={240}
                    value={settingsForm.websiteUrl}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, websiteUrl: e.target.value }))
                    }
                    className={`${inputCls} ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Support Email</label>
                  <input
                    type="email"
                    disabled={!editingSettings}
                    maxLength={200}
                    value={settingsForm.supportEmail}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, supportEmail: e.target.value }))
                    }
                    className={`${inputCls} ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Checkout Gateway Base URL</label>
                  <input
                    type="url"
                    disabled={!editingSettings}
                    maxLength={240}
                    value={settingsForm.gatewayBaseUrl}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, gatewayBaseUrl: e.target.value }))
                    }
                    className={`${inputCls} font-mono ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Verification Mode</label>
                  <input
                    type="text"
                    disabled
                    value="Manual Bank Verification"
                    className={`${inputCls} bg-[#F2EBD9] text-[#5A736A]`}
                  />
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
              <div className="border-b border-[#E4D9BE] pb-2.5">
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#0D3B2E]">
                  Bank, UPI &amp; Platform Fee
                </h2>
                <p className="text-xs text-[#4A645B]">
                  Applies immediately to new consultation bookings and checkout screens on this website.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelCls}>Platform Fee (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.1"
                    required
                    disabled={!editingSettings}
                    value={settingsForm.platformFeePct}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, platformFeePct: e.target.value }))
                    }
                    className={`${inputCls} font-mono font-bold ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>UPI ID</label>
                  <input
                    type="text"
                    required
                    disabled={!editingSettings}
                    maxLength={100}
                    value={settingsForm.upiId}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, upiId: e.target.value }))
                    }
                    className={`${inputCls} font-mono ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Account Holder Name</label>
                  <input
                    type="text"
                    required
                    disabled={!editingSettings}
                    maxLength={120}
                    value={settingsForm.accountName}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, accountName: e.target.value }))
                    }
                    className={`${inputCls} ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Bank Name</label>
                  <input
                    type="text"
                    required
                    disabled={!editingSettings}
                    maxLength={120}
                    value={settingsForm.bankName}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, bankName: e.target.value }))
                    }
                    className={`${inputCls} ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Account Number</label>
                  <input
                    type="text"
                    required
                    disabled={!editingSettings}
                    maxLength={40}
                    value={settingsForm.accountNumber}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, accountNumber: e.target.value }))
                    }
                    className={`${inputCls} font-mono ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
                <div>
                  <label className={labelCls}>IFSC Code</label>
                  <input
                    type="text"
                    required
                    disabled={!editingSettings}
                    maxLength={20}
                    value={settingsForm.ifscCode}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        ifscCode: e.target.value.toUpperCase(),
                      }))
                    }
                    className={`${inputCls} font-mono ${!editingSettings ? 'bg-[#F2EBD9]/60 text-[#355248] cursor-default' : ''}`}
                  />
                </div>
              </div>

              {editingSettings && (
                <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (settingsBackup) setSettingsForm(settingsBackup);
                      setSettingsBackup(null);
                      setEditingSettings(false);
                      setError(null);
                    }}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-[#E4D9BE] text-[#0D3B2E] text-sm font-semibold cursor-pointer hover:bg-[#F2EBD9]/60"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4 text-[#D8B45F]" />
                    <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 3: CATALOG & SERVICES (Compact List + Tap to Manage Drawer)  */}
      {/* ================================================================= */}
      {activeTab === 'catalog' && (
        <div className="space-y-6">
          {/* Live Catalog Synced from AYURVEEZ PAY */}
          <AdminCatalogSyncPanel
            gatewayBaseUrl={settingsForm.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl}
          />

          {/* Catalog Products List (Ayurveez Connect Firestore) */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  Catalog Products ({catalog.length})
                </h2>
                <p className="text-xs text-[#4A645B]">
                  Tap any row to view details, copy checkout link, edit, pause, or delete.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setProductForm(EMPTY_PRODUCT_FORM);
                    setShowProductForm(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#D8B45F]" />
                  <span>Add Item</span>
                </button>
              </div>
            </div>

            {catalog.length > 0 && (
              <div className="relative">
                <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Filter catalog items by name, ID, category, or price..."
                  className={`${inputCls} pl-9 pr-8 py-2`}
                />
                {catalogSearch && (
                  <button
                    type="button"
                    onClick={() => setCatalogSearch('')}
                    aria-label="Clear filter"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4A645B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {visibleCatalog.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-1.5">
                <Package className="w-7 h-7 text-[#9E7420] mx-auto" />
                <p className="font-display text-xl font-semibold text-[#0D3B2E]">
                  {catalog.length === 0 ? 'No catalog items yet' : 'No matching items'}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-[#E4D9BE] overflow-hidden divide-y divide-[#ECE6D8]">
                {visibleCatalog.map((item) => (
                  <button
                    key={item.productId}
                    type="button"
                    onClick={() => setSelectedCatalogItem(item)}
                    className="w-full px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAF6EE] active:bg-[#F2EBD9]/60 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            item.active ? 'bg-[#1B6650]' : 'bg-[#9E7420]/50'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold text-[#0D3B2E] truncate">
                          {item.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#5A736A] pl-4 truncate">
                        <span className="capitalize">{item.category}</span>
                        <span>·</span>
                        <span className="font-mono truncate">{item.productId}</span>
                        <span className="hidden sm:inline">·</span>
                        <span className="hidden sm:inline">
                          {item.active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-sm font-bold text-[#0D3B2E] tabular-nums">
                        {formatInr(item.priceInr)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#9E7420]" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Consultation Services (Responsive mobile list + desktop table) */}
          <section className="space-y-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E] inline-flex items-center gap-2">
                <Stethoscope className="w-5 h-5 text-[#1B6650]" />
                <span>Consultation Services ({approvedDoctors.length})</span>
              </h2>
              <p className="text-xs text-[#4A645B]">
                Live consultation fees from verified Ayurveez Connect doctors.
              </p>
            </div>

            {approvedDoctors.length === 0 ? (
              <p className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] text-xs text-[#4A645B]">
                No approved doctors yet.
              </p>
            ) : (
              <div className="rounded-2xl bg-white border border-[#E4D9BE] overflow-hidden">
                {/* Mobile list */}
                <div className="divide-y divide-[#ECE6D8] sm:hidden">
                  {approvedDoctors.map((doc) => (
                    <div
                      key={doc.doctorId}
                      className="px-3.5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0D3B2E] truncate">
                          {doc.name}
                        </div>
                        <div className="text-[11px] text-[#5A736A] truncate">
                          {doc.degree} · /dr/{doc.slug}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#0D3B2E] tabular-nums shrink-0">
                        {formatInr(doc.consultationFee ?? 0)}
                      </span>
                    </div>
                  ))}
                </div>
                {/* Desktop table */}
                <table className="hidden sm:table w-full text-left text-xs">
                  <thead className="bg-[#F2EBD9] text-[#0D3B2E] uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3 px-4">Doctor</th>
                      <th className="py-3 px-4">Qualification</th>
                      <th className="py-3 px-4">Consultation Fee</th>
                      <th className="py-3 px-4">Slug</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE6D8]">
                    {approvedDoctors.map((doc) => (
                      <tr key={doc.doctorId}>
                        <td className="py-3 px-4 font-semibold text-[#0D3B2E]">{doc.name}</td>
                        <td className="py-3 px-4 text-[#355248]">{doc.degree}</td>
                        <td className="py-3 px-4 font-mono font-bold text-[#0D3B2E] tabular-nums">
                          {formatInr(doc.consultationFee ?? 0)}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#5A736A]">/dr/{doc.slug}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* CATALOG ITEM DETAIL / MANAGE SLIDE-OVER (bottom sheet on mobile)  */}
      {/* ================================================================= */}
      {selectedCatalogItem && (() => {
        const item = selectedCatalogItem;
        const checkoutUrl = buildAyurveezPayCheckoutUrl({
          product: item.productId,
          gatewayBaseUrl: settingsForm.gatewayBaseUrl,
        });
        return (
          <div
            className="fixed inset-0 z-50 bg-[#09261E]/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={item.title}
            onClick={() => setSelectedCatalogItem(null)}
          >
            <div
              className="w-full sm:max-w-lg bg-[#FAF6EE] rounded-t-3xl sm:rounded-2xl border border-[#E4D9BE] shadow-2xl max-h-[88vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-[#E4D9BE] flex items-start justify-between gap-3 sticky top-0 bg-[#FAF6EE]">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9E7420]">
                    {item.category} · {item.active ? 'Active' : 'Paused'}
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-[#0D3B2E] leading-tight">
                    {item.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCatalogItem(null)}
                  aria-label="Close details"
                  className="p-2 rounded-xl hover:bg-[#F2EBD9] text-[#0D3B2E] cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-white border border-[#E4D9BE]">
                    <div className="text-[10px] uppercase font-semibold text-[#5A736A]">Price</div>
                    <div className="font-mono text-lg font-bold text-[#0D3B2E] tabular-nums mt-0.5">
                      {formatInr(item.priceInr)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-[#E4D9BE]">
                    <div className="text-[10px] uppercase font-semibold text-[#5A736A]">Product ID</div>
                    <div className="font-mono text-xs font-semibold text-[#0D3B2E] break-all mt-1">
                      {item.productId}
                    </div>
                  </div>
                </div>

                {item.description && (
                  <div className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] space-y-1">
                    <div className="text-[10px] uppercase font-semibold text-[#5A736A]">
                      Description
                    </div>
                    <p className="text-sm text-[#2C4A3F] leading-relaxed">{item.description}</p>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] space-y-2">
                  <div className="text-[10px] uppercase font-semibold text-[#5A736A]">
                    Checkout Link
                  </div>
                  <p className="font-mono text-[11px] text-[#355248] break-all">{checkoutUrl}</p>
                  <button
                    type="button"
                    onClick={() => copyValue(`drawer_${item.productId}`, checkoutUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E3EFEA] text-[#0D3B2E] text-xs font-semibold cursor-pointer"
                  >
                    {copiedKey === `drawer_${item.productId}` ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#1B6650]" />
                        <span>Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Checkout Link</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditCatalogItem(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#D8B45F]" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `toggle_${item.productId}`}
                    onClick={() => void handleToggleProduct(item)}
                    className="px-3 py-2.5 rounded-xl border border-[#C49A3B] text-[#7A570F] hover:bg-[#FDF4DF] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {item.active ? 'Pause' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `del_${item.productId}`}
                    onClick={() => setDeleteProductTarget(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================================================================= */}
      {/* ADD / EDIT CATALOG ITEM MODAL                                     */}
      {/* ================================================================= */}
      {showProductForm && (
        <div
          className="fixed inset-0 z-[60] bg-[#09261E]/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowProductForm(false)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-[#FAF6EE] rounded-t-3xl sm:rounded-2xl border border-[#E4D9BE] shadow-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                {productForm.isNew ? 'New Catalog Item' : 'Edit Catalog Item'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                aria-label="Close form"
                className="p-2 rounded-xl hover:bg-[#F2EBD9] text-[#0D3B2E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelCls}>Product ID</label>
                <input
                  type="text"
                  required
                  disabled={!productForm.isNew}
                  value={productForm.productId}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      productId: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                    }))
                  }
                  placeholder="prod_connect_workshop"
                  className={`${inputCls} font-mono disabled:opacity-60`}
                />
              </div>
              <div>
                <label className={labelCls}>Price (INR ₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={500000}
                  step="0.01"
                  value={productForm.priceInr}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, priceInr: e.target.value }))
                  }
                  placeholder="999"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Title</label>
                <input
                  type="text"
                  required
                  value={productForm.title}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="Practitioner Workshop Seat"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Category</label>
                <select
                  value={productForm.category}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      category: e.target.value as CatalogProductCategory,
                    }))
                  }
                  className={inputCls}
                >
                  <option value="workshop">Workshop</option>
                  <option value="consultation">Consultation</option>
                  <option value="package">Package</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelCls}>Description (optional)</label>
              <textarea
                rows={2}
                maxLength={600}
                value={productForm.description}
                onChange={(e) =>
                  setProductForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Short description..."
                className={inputCls}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-[#0D3B2E] cursor-pointer">
              <input
                type="checkbox"
                checked={productForm.active}
                onChange={(e) =>
                  setProductForm((prev) => ({ ...prev, active: e.target.checked }))
                }
                className="w-4 h-4 accent-[#0D3B2E]"
              />
              <span>Active (available for checkout)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 text-[#D8B45F]" />
                <span>{savingProduct ? 'Saving...' : 'Save Item'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Payment Confirmation Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-[60] bg-[#09261E]/75 flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  Reject payment?
                </h2>
                <p className="text-xs text-[#4A645B] leading-relaxed">
                  Reject booking{' '}
                  <strong className="font-mono">
                    {rejectTarget.bookingId || rejectTarget.appointmentId}
                  </strong>{' '}
                  for <strong>{rejectTarget.patientName}</strong> (
                  {formatInr(rejectTarget.totalPayable)})? An email will be sent from{' '}
                  <strong>ayurveez@gmail.com</strong>.
                </p>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
                Reason / note (optional)
              </label>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Transfer not found in bank statement."
                className={inputCls}
              />
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.appointmentId}
                onClick={() => void handleConfirmReject()}
                className="px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyId === rejectTarget.appointmentId ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Catalog Product Confirmation Modal */}
      {deleteProductTarget && (
        <div
          className="fixed inset-0 z-[70] bg-[#09261E]/75 flex items-center justify-center p-4"
          onClick={() => setDeleteProductTarget(null)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  Delete catalog item?
                </h2>
                <p className="text-xs text-[#4A645B] leading-relaxed">
                  Remove <strong>{deleteProductTarget.title}</strong> (
                  <span className="font-mono">{deleteProductTarget.productId}</span>) from the
                  catalog?
                </p>
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setDeleteProductTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === `del_${deleteProductTarget.productId}`}
                onClick={() => void handleConfirmDeleteProduct()}
                className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Delete Item
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prescription Preview Modal (from universal search) */}
      {printRx && (
        <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />
      )}
        </div>
      </div>
    </div>
  );
};
