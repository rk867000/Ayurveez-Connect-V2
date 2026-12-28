export type UserRole = 'patient' | 'doctor' | 'admin';
export type Language = 'en' | 'hi';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'locked';
export type AppointmentStatus =
  | 'payment_pending'
  | 'confirmed'
  | 'booked'
  | 'waiting'
  | 'in_consultation'
  | 'done'
  | 'cancelled';
export type PaymentStatus = 'pending' | 'verified' | 'rejected';
export type PayoutStatus = 'unpaid' | 'paid';
export type EmailDeliveryStatus = 'not_sent' | 'sent' | 'failed';

export const AYURVEEZ_PAYMENT_DETAILS = {
  payeeName: 'Ayurveez Connect',
  accountName: 'Ravi Shankar Kumar',
  upiId: 'thersk@axl',
  bankName: 'State Bank Of India',
  accountNumber: '41139275178',
  ifscCode: 'SBIN0061746',
  defaultPlatformFeePct: 2,
  supportEmail: 'ayurveez@gmail.com',
} as const;

export const AYURVEEZ_SUPPORT_WHATSAPP = '8271890090';

export type ConsultationMode = 'online' | 'clinic' | 'panchkarma';

export const CONSULTATION_MODE_LABELS: Record<ConsultationMode, string> = {
  online: 'Online Consultation',
  clinic: 'Clinic Visit',
  panchkarma: 'Panchkarma Slot',
};

export function formatConsultationModeLabel(mode?: ConsultationMode): string {
  if (!mode) return 'Online Consultation';
  return CONSULTATION_MODE_LABELS[mode] || 'Online Consultation';
}

export const DOCTOR_LANGUAGE_OPTIONS = [
  'English',
  'Hindi',
  'Punjabi',
  'Marathi',
  'Gujarati',
  'Bengali',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Odia',
  'Urdu',
  'Other',
] as const;

export function buildDoctorChangeRequestWhatsAppUrl(input: {
  doctorName: string;
  registrationNumber?: string;
  mobile?: string;
  fields?: string;
}): string {
  const lines = [
    'Namaste Ayurveez Connect Team,',
    '',
    'I would like to request an update to my locked doctor profile / clinic details:',
    `Doctor Name: ${input.doctorName || '—'}`,
    input.registrationNumber ? `Registration No.: ${input.registrationNumber}` : '',
    input.mobile ? `Registered Mobile: ${input.mobile}` : '',
    input.fields
      ? `Details to change: ${input.fields}`
      : 'Details to change: Name / Registration No. / Phone No. / Address / Bank or UPI / Clinic Data',
    '',
    'Please help me verify and update these details.',
  ].filter(Boolean);
  return `https://wa.me/91${AYURVEEZ_SUPPORT_WHATSAPP}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function computeFollowUpDateIso(visitDateIso: string, followUpDays?: number): string | null {
  if (!followUpDays || !Number.isFinite(followUpDays) || followUpDays <= 0) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDateIso)) return null;
  const [y, m, d] = visitDateIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + Math.round(followUpDays));
  return toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export function buildPatientFollowUpWhatsAppUrl(input: {
  patientPhone?: string;
  patientName: string;
  doctorName: string;
  doctorWhatsApp?: string;
  clinicName?: string;
  visitDate?: string;
  diagnosis?: string;
  followUpDuration?: string;
  followUpDateIso?: string | null;
  bookingSlug?: string;
  origin?: string;
}): string | null {
  const digits = (input.patientPhone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;
  const docWaDigits = (input.doctorWhatsApp || '').replace(/\D/g, '').slice(-10);
  const docContactLine = docWaDigits.length === 10 ? `+91-${docWaDigits}` : '';
  const baseOrigin =
    input.origin?.trim() ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  const bookingLink =
    cleanOrigin && input.bookingSlug ? `${cleanOrigin}/dr/${input.bookingSlug}` : '';
  const cleanDx = stripSampleDraftLabel(input.diagnosis || '');
  const lines = [
    `Namaste ${input.patientName} ji,`,
    '',
    `I hope you are feeling noticeably better since our consultation${input.visitDate ? ` on ${formatDisplayDate(input.visitDate)}` : ''}${cleanDx ? ` for ${cleanDx}` : ''}.`,
    '',
    'In Ayurveda, the first phase starts the healing — the timely follow-up locks in lasting relief and ensures the root cause does not return.',
    input.followUpDuration
      ? `Your review was planned after *${input.followUpDuration}*${input.followUpDateIso ? ` (around ${formatDisplayDate(input.followUpDateIso)})` : ''}. Taking just a few minutes now will help us adjust your dose, diet, and next steps at the right time.`
      : 'It is a great time for a quick check-in so we can review your progress and fine-tune your treatment for lasting results.',
    '',
    bookingLink
      ? `Reserve your follow-up slot directly here:\n${bookingLink}`
      : 'Please reply with your preferred day and time so we can confirm your follow-up slot.',
    docContactLine ? `\nDoctor's direct WhatsApp / Call: ${docContactLine}` : '',
    '',
    'Wishing you steady recovery and good health,',
    `*${input.doctorName}*${input.clinicName ? `\n${input.clinicName}` : ''}`,
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export const AYURVEEZ_PAY_CONFIG = {
  baseUrl: 'https://ayurveez-pg.vercel.app',
  syncUrl: 'https://ayurveez-pg.vercel.app/api/youpi/sync',
  webhookUrl: 'https://ayurveez-connect.vercel.app/api/youpi/webhook',
  businessName: 'Ayurveez Connect',
  businessSlug: 'ayurveez-connect',
  websiteUrl: 'https://ayurveez-connect.vercel.app',
  consoleUrl: 'https://ayurveez-pg.vercel.app/?business=ayurveez-connect',
  defaultReturnUrl: 'https://ayurveez-connect.vercel.app',
  workshopProductId: 'prod_connect_workshop',
  workshopPriceInr: 999,
} as const;

export type FulfillmentStatus =
  | 'PLACED'
  | 'PACKED'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export const FULFILLMENT_STATUS_OPTIONS: FulfillmentStatus[] = [
  'PLACED',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

export interface DeliveryAddress {
  name?: string;
  phone?: string;
  addressLine?: string;
  landmark?: string;
  pincode?: string;
  city?: string;
  state?: string;
}

export interface CatalogCharge {
  label: string;
  amount?: number;
  amountPaise?: number;
  type?: string;
}

export type SyncedCatalogCategory =
  | 'physical'
  | 'course'
  | 'subscription'
  | 'consultation'
  | 'service'
  | string;

export interface SyncedCatalogItem {
  id: string;
  externalId?: string;
  name: string;
  description?: string;
  category: SyncedCatalogCategory;
  imageUrl?: string;
  amount: number;
  amountPaise: number;
  baseAmountPaise?: number;
  totalChargesPaise?: number;
  charges?: CatalogCharge[];
  stockQuantity?: number | null;
  durationMonths?: number | null;
  allowCod?: boolean;
  allowEmi?: boolean;
  emiInstallments?: number | null;
  active: boolean;
  outOfStock?: boolean;
  availabilityStatus?: string;
  updatedAtMs?: number;
}

export function validateHttpUrl(rawUrl?: string | null): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function isCatalogItemOutOfStock(item: {
  active?: boolean;
  outOfStock?: boolean;
  availabilityStatus?: string;
  stockQuantity?: number | null;
}): boolean {
  if (item.active === false) return true;
  if (item.outOfStock === true) return true;
  if (String(item.availabilityStatus || '').toUpperCase() === 'OUT_OF_STOCK') return true;
  if (typeof item.stockQuantity === 'number' && Number.isFinite(item.stockQuantity) && item.stockQuantity <= 0) {
    return true;
  }
  return false;
}

export function computeFlooredEmiSchedule(
  mrpRupees: number,
  installments: number
): { perInstallmentRupees: number; totalRupees: number; installments: number } | null {
  const count = Math.max(1, Math.floor(Number(installments) || 0));
  const mrp = Math.floor(Number(mrpRupees) || 0);
  if (count <= 1 || mrp <= 0) return null;
  const perInstallmentRupees = Math.floor(mrp / count);
  if (perInstallmentRupees <= 0) return null;
  return {
    perInstallmentRupees,
    totalRupees: perInstallmentRupees * count,
    installments: count,
  };
}

export function buildAyurveezPayCheckoutUrl(params: {
  title?: string;
  amount?: number;
  product?: string;
  returnUrl?: string;
  gatewayBaseUrl?: string;
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  landmark?: string;
  pincode?: string;
  city?: string;
  state?: string;
  skipDelivery?: boolean;
  emi?: boolean;
  emiInstallments?: number;
  durationMonths?: number;
  emiNumber?: number;
}): string {
  const qs = new URLSearchParams();
  qs.set('business', AYURVEEZ_PAY_CONFIG.businessSlug);
  if (params.product) {
    qs.set('product', params.product);
  } else {
    if (params.title) qs.set('title', params.title);
    if (typeof params.amount === 'number' && Number.isFinite(params.amount) && params.amount > 0) {
      qs.set('amount', params.amount.toFixed(2).replace(/\.00$/, ''));
    }
  }
  if (params.emi) {
    qs.set('emi', '1');
    if (params.emiInstallments && params.emiInstallments > 0) {
      qs.set('emiInstallments', String(Math.floor(params.emiInstallments)));
    }
    if (params.durationMonths && params.durationMonths > 0) {
      qs.set('durationMonths', String(Math.floor(params.durationMonths)));
    }
    if (params.emiNumber && params.emiNumber > 0) {
      qs.set('emiNumber', String(Math.floor(params.emiNumber)));
    }
  }
  if (params.name) qs.set('name', params.name);
  if (params.phone) qs.set('phone', params.phone);
  if (params.email) qs.set('email', params.email);
  if (params.address) qs.set('address', params.address);
  if (params.landmark) qs.set('landmark', params.landmark);
  if (params.pincode) qs.set('pincode', params.pincode);
  if (params.city) qs.set('city', params.city);
  if (params.state) qs.set('state', params.state);
  if (
    params.skipDelivery &&
    params.name &&
    params.phone &&
    params.address &&
    params.pincode &&
    params.city &&
    params.state
  ) {
    qs.set('skipDelivery', '1');
  }
  const safeReturnUrl =
    params.returnUrl ||
    (typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : AYURVEEZ_PAY_CONFIG.defaultReturnUrl);
  qs.set('returnUrl', safeReturnUrl);
  const rawBase = (params.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl).trim().replace(/\/+$/, '');
  const safeBase = /^https?:\/\//i.test(rawBase) ? rawBase : AYURVEEZ_PAY_CONFIG.baseUrl;
  return `${safeBase}/checkout?${qs.toString()}`;
}

export function buildPayNextEmiUrl(params: {
  productId: string;
  emiTotalInstallments?: number;
  emiDurationMonths?: number;
  nextEmiNumber?: number;
  returnUrl?: string;
  gatewayBaseUrl?: string;
}): string {
  return buildAyurveezPayCheckoutUrl({
    product: params.productId,
    emi: true,
    emiInstallments: params.emiTotalInstallments || 3,
    durationMonths: params.emiDurationMonths || 12,
    emiNumber: params.nextEmiNumber || 2,
    returnUrl: params.returnUrl,
    gatewayBaseUrl: params.gatewayBaseUrl,
  });
}

export function buildOrderTrackingWhatsAppUrl(input: {
  phone?: string;
  customerName?: string;
  orderNumber?: string;
  productName?: string;
  fulfillmentStatus?: string;
  courierName?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  expectedDelivery?: string;
}): string | null {
  const digits = (input.phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;
  const safeTrack = validateHttpUrl(input.trackingUrl);
  const lines = [
    `Namaste ${input.customerName || 'Customer'} ji,`,
    '',
    `Here is the latest update on your Ayurveez Connect order${input.orderNumber ? ` *#${input.orderNumber}*` : ''}:`,
    input.productName ? `Item: ${input.productName}` : '',
    input.fulfillmentStatus ? `Status: *${input.fulfillmentStatus.replace(/_/g, ' ')}*` : '',
    input.courierName ? `Courier: ${input.courierName}` : '',
    input.trackingNumber ? `AWB / Tracking No.: ${input.trackingNumber}` : '',
    input.expectedDelivery ? `Expected Delivery: ${input.expectedDelivery}` : '',
    safeTrack ? `Track shipment: ${safeTrack}` : '',
    '',
    'Thank you for choosing Ayurveez Connect!',
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export const MIN_BOOKING_LEAD_HOURS = 6;
export const AMOUNT_LOCK_HOURS = 48;

export interface PlatformSettings {
  platformFeePct: number;
  upiId?: string;
  accountName?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  businessName?: string;
  businessSlug?: 'ayurveez-connect';
  websiteUrl?: string;
  supportEmail?: string;
  gatewayBaseUrl?: string;
  verificationMode?: 'manual_bank';
  updatedAt?: unknown;
  updatedBy?: string;
}

export type CatalogProductCategory = 'workshop' | 'consultation' | 'package' | 'other';

export interface CatalogProduct {
  productId: string;
  businessSlug: 'ayurveez-connect';
  title: string;
  description?: string;
  category: CatalogProductCategory;
  priceInr: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AmountLock {
  roundedRupees: number;
  paise: number;
  amountPaise: number;
  discountPaise?: number;
  discountAmount?: number;
  bookingId: string;
  expiresAt?: unknown;
  createdAt?: unknown;
}

export type OnlineCallType = 'video' | 'phone';

export interface PaymentQuote {
  bookingId: string;
  doctorId: string;
  doctorName: string;
  date: string;
  slot: string;
  consultationMode?: ConsultationMode;
  onlineCallType?: OnlineCallType;
  consultationFee: number;
  platformFeePct: number;
  platformFee: number;
  roundUpDiff: number;
  roundedBaseRupees: number;
  discountPaise?: number;
  discountAmount?: number;
  uniquePaise: number;
  matchingAmount: number;
  totalPayable: number;
  amountPaise: number;
  amountLockId: string;
  upiUri: string;
  expiresAtMs: number;
  quoteToken: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  mobile?: string;
  age?: number;
  gender?: '' | 'Female' | 'Male' | 'Other';
  preferredLanguage?: string;
  blocked?: boolean;
  blockedReason?: string;
  welcomeEmailSent?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClinicInfo {
  name: string;
  address: string;
  timings: string;
  phone?: string;
}

export interface ModeSchedule {
  availableDays: string[];
  timeSlots: string[];
  clinicName?: string;
}

export interface ScheduleByMode {
  online?: ModeSchedule;
  clinic?: ModeSchedule;
  panchkarma?: ModeSchedule;
}

export type PayoutMethod = 'bank' | 'upi';

export interface DoctorPublic {
  doctorId: string;
  slug: string;
  name: string;
  photoURL?: string;
  degree: string;
  experienceYears: number;
  registrationNumber: string;
  stateCouncil: string;
  specialization?: string;
  bio?: string;
  consultationFee?: number;
  videoConsultationFee?: number;
  phoneConsultationFee?: number;
  clinics: ClinicInfo[];
  runsPanchkarmaClinic?: boolean;
  panchkarmaClinicSameAsMain?: boolean;
  panchkarmaClinic?: ClinicInfo;
  availableDays: string[];
  timeSlots: string[];
  scheduleByMode?: ScheduleByMode;
  preferredLanguage?: string;
  languages?: string[];
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  blocked?: boolean;
  blockedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DoctorPrivate {
  doctorId: string;
  email: string;
  mobile: string;
  whatsappNumber?: string;
  homeAddress: string;
  certificateName?: string;
  certificateDataUrl?: string;
  payoutMethod?: PayoutMethod;
  bankAccountName?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  upiId?: string;
  payoutConsentGiven?: boolean;
  payoutConsentAt?: unknown;
  payoutDetailsLocked?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Appointment {
  appointmentId: string;
  bookingId?: string;
  lockId: string;
  amountLockId?: string;
  doctorId: string;
  doctorName: string;
  doctorSlug: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  consultationMode?: ConsultationMode;
  onlineCallType?: OnlineCallType;
  patientId: string;
  patientName: string;
  patientEmail?: string;
  patientMobile?: string;
  whatsappNumber?: string;
  messageConsent?: boolean;
  patientAge: number;
  patientHeightCm?: number;
  patientWeightKg?: number;
  patientBmi?: number;
  patientGender: 'Female' | 'Male' | 'Other';
  visitType?: 'new' | 'follow_up';
  symptomDuration?: string;
  symptoms: string;
  medicalHistory?: string;
  consentGiven: boolean;
  date: string;
  slot: string;
  status: AppointmentStatus;
  consultationLink?: string;
  paymentStatus?: PaymentStatus;
  consultationFee?: number;
  platformFeePct?: number;
  platformFee?: number;
  roundUpDiff?: number;
  discountPaise?: number;
  discountAmount?: number;
  uniquePaise?: number;
  matchingAmount?: number;
  totalPayable?: number;
  amountPaise?: number;
  paymentSubmittedAt?: unknown;
  paymentVerifiedAt?: unknown;
  paymentRejectedAt?: unknown;
  paymentRejectionReason?: string;
  verificationEmailStatus?: EmailDeliveryStatus;
  verificationEmailError?: string;
  rejectionEmailStatus?: EmailDeliveryStatus;
  rejectionEmailError?: string;
  payoutStatus?: PayoutStatus;
  payoutAmount?: number;
  payoutReference?: string;
  payoutDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicineItem {
  name: string;
  dose: string;
  timing: string;
  duration: string;
}

export interface Prescription {
  prescriptionId: string;
  appointmentId: string;
  doctorId: string;
  doctorName: string;
  doctorDegree: string;
  doctorRegNumber: string;
  doctorStateCouncil?: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  patientId: string;
  patientName: string;
  patientAge: number;
  patientGender: 'Female' | 'Male' | 'Other';
  date: string;
  notes?: string;
  diagnosis: string;
  medicines: MedicineItem[];
  dietAdvice?: string;
  lifestyleAdvice?: string;
  aiDraftUsed?: boolean;
  prakriti?: string;
  agni?: string;
  kostha?: string;
  selectedAcharya?: string;
  medicosData?: string;
  followUpDays?: number;
  followUpDuration?: string;
  status: 'draft' | 'approved';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicosPrescriptionSnapshot {
  result: unknown;
  patientAddress?: string;
  patientContact?: string;
  diseaseInput: string;
  selectedAcharya: string;
  confirmedMedicines: Record<string, boolean>;
  confirmedShodhana: Record<string, boolean>;
  confirmedInvestigations: Record<string, boolean>;
  confirmedModernMedicines: Record<string, boolean>;
}

export interface AiSuggestionDraft {
  isSampleData: boolean;
  label: string;
  disclaimer: string;
  suggestedDiagnosis: string;
  suggestedNotes: string;
  medicines: MedicineItem[];
  dietAdvice: string;
  lifestyleAdvice: string;
}

export const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DEFAULT_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '04:00 PM',
  '04:30 PM',
  '05:00 PM',
  '05:30 PM',
  '06:00 PM',
  '06:30 PM',
  '07:00 PM',
];

export function slugifyDoctorName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/^dr\.?\s+/i, 'dr-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'ayurveda-doctor';
}

export function buildLockId(doctorId: string, date: string, slot: string): string {
  const cleanSlot = slot.replace(/[^a-zA-Z0-9]+/g, '').toLowerCase();
  return `${doctorId.slice(0, 48)}_${date}_${cleanSlot}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function toIsoDate(year: number, monthIndex: number, day: number): string {
  const y = year;
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIso(now = new Date()): string {
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function isPastDate(isoDate: string, now = new Date()): boolean {
  return isoDate < getTodayIso(now);
}

export function getMaxBookingIso(now = new Date()): string {
  const year = now.getFullYear();
  const targetMonth = now.getMonth() + 1;
  const maxDayInTargetMonth = new Date(year, targetMonth + 1, 0).getDate();
  const day = Math.min(now.getDate(), maxDayInTargetMonth);
  const dt = new Date(year, targetMonth, day);
  return toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export function isAfterMaxBookingDate(isoDate: string, now = new Date()): boolean {
  return isoDate > getMaxBookingIso(now);
}

/**
 * Parses common time slot strings like "09:00 AM", "2:30 pm", "14:00", or "10 AM"
 * into minutes since local midnight (0..1439). Returns null if unparseable.
 */
export function parseSlotToMinutes(slot: string): number | null {
  const clean = slot.trim().toUpperCase();
  const match = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3];
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'AM') {
      hours = hours === 12 ? 0 : hours;
    } else {
      hours = hours === 12 ? 12 : hours + 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
}

export function getSlotDateTime(isoDate: string, slot: string): Date | null {
  const [y, m, d] = isoDate.split('-').map(Number);
  const slotMins = parseSlotToMinutes(slot);
  if (!y || !m || !d || slotMins === null) return null;
  const hours = Math.floor(slotMins / 60);
  const minutes = slotMins % 60;
  return new Date(y, m - 1, d, hours, minutes, 0, 0);
}

export function isSlotInPast(isoDate: string, slot: string, now = new Date()): boolean {
  const today = getTodayIso(now);
  if (isoDate < today) return true;
  if (isoDate > today) return false;
  const slotMins = parseSlotToMinutes(slot);
  if (slotMins === null) return false;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return slotMins <= nowMins;
}

export function isSlotWithinLeadWindow(
  isoDate: string,
  slot: string,
  now = new Date(),
  minHours = MIN_BOOKING_LEAD_HOURS
): boolean {
  const dt = getSlotDateTime(isoDate, slot);
  if (!dt) return false;
  return dt.getTime() - now.getTime() < minHours * 60 * 60 * 1000;
}

export function isSlotBookable(isoDate: string, slot: string, now = new Date()): boolean {
  return !isSlotInPast(isoDate, slot, now) && !isSlotWithinLeadWindow(isoDate, slot, now);
}

export function formatInr(amount: number | undefined | null): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return `₹${num.toFixed(2)}`;
}

export function isAppointmentConfirmed(apt: Appointment): boolean {
  if (apt.paymentStatus === 'pending' || apt.paymentStatus === 'rejected') return false;
  if (apt.status === 'payment_pending' || apt.status === 'cancelled') return false;
  return true;
}

export function getDoctorFacingStatusLabel(apt: Appointment): 'Payment pending' | 'Confirmed' | 'Cancelled' {
  if (apt.paymentStatus === 'rejected' || apt.status === 'cancelled') return 'Cancelled';
  if (apt.paymentStatus === 'pending' || apt.status === 'payment_pending') return 'Payment pending';
  return 'Confirmed';
}

export function formatTimestampDisplay(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'string' || typeof ts === 'number') {
    const dt = new Date(ts);
    return Number.isNaN(dt.getTime())
      ? '—'
      : dt.toLocaleString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
  }
  const maybeTs = ts as { toDate?: () => Date; seconds?: number };
  if (typeof maybeTs.toDate === 'function') {
    const dt = maybeTs.toDate();
    return dt.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (typeof maybeTs.seconds === 'number') {
    const dt = new Date(maybeTs.seconds * 1000);
    return dt.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '—';
}

export function buildWhatsAppVerifyUrl(apt: Appointment): string | null {
  const digits = (apt.whatsappNumber || apt.patientMobile || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;
  const bookingId = apt.bookingId || apt.appointmentId;
  const lines = [
    `Namaste ${apt.patientName},`,
    '',
    'Your payment has been verified and your consultation is CONFIRMED on Ayurveez Connect!',
    '',
    `Booking ID: ${bookingId}`,
    `Doctor: ${apt.doctorName}`,
    `Date & Time: ${formatDisplayDate(apt.date)} at ${apt.slot}`,
    apt.consultationMode === 'clinic'
      ? `Mode: Clinic Visit${apt.clinicName ? ` (${apt.clinicName})` : ''}`
      : apt.consultationMode === 'panchkarma'
        ? `Mode: Panchkarma Slot${apt.clinicName ? ` (${apt.clinicName})` : ''}`
        : 'Mode: Online Consultation',
    apt.consultationLink ? `Meeting Link: ${apt.consultationLink}` : '',
    apt.totalPayable !== undefined ? `Amount Paid: ${formatInr(apt.totalPayable)}` : '',
    '',
    'For any help, contact ayurveez@gmail.com',
    '— Ayurveez Connect Team',
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function getScheduleForMode(doctor: DoctorPublic, mode: ConsultationMode): ModeSchedule {
  const specific = doctor.scheduleByMode?.[mode];
  if (specific && (specific.availableDays?.length || specific.timeSlots?.length || specific.clinicName)) {
    return {
      availableDays: Array.isArray(specific.availableDays) ? specific.availableDays : [],
      timeSlots: Array.isArray(specific.timeSlots) ? specific.timeSlots : [],
      ...(specific.clinicName ? { clinicName: specific.clinicName } : {}),
    };
  }
  return {
    availableDays: Array.isArray(doctor.availableDays) ? doctor.availableDays : [],
    timeSlots: Array.isArray(doctor.timeSlots) ? doctor.timeSlots : [],
  };
}

// -----------------------------------------------------------------------------
// Clinic Inventory & Billing Types
// -----------------------------------------------------------------------------
export const INVENTORY_CATEGORIES = [
  'Churna',
  'Avaleha',
  'Vati / Guggulu',
  'Taila',
  'Ghrita',
  'Asava / Arishta',
  'Syrup / Kwath',
  'Capsule / Tablet',
  'Panchkarma',
  'Raw Herb',
  'External / Oil',
  'Other',
] as const;

export const INVENTORY_UNITS = [
  'Bottle',
  'Jar',
  'Strip',
  'Pack',
  'Box',
  'Nos',
  'ml',
  'gm',
  'kg',
  'Sachet',
] as const;

export type InventoryMovementType = 'stock_in' | 'stock_out';
export type SlipPaymentMode = 'cash' | 'upi' | 'card' | 'credit';

export interface InventoryItem {
  itemId: string;
  doctorId: string;
  name: string;
  sku?: string;
  category: string;
  unit: string;
  quantity: number;
  reorderLevel: number;
  purchasePrice: number;
  sellingPrice: number;
  gstPct: number;
  expiryDate?: string;
  batchNumber?: string;
  supplier?: string;
  rackLocation?: string;
  tags?: string[];
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryMovement {
  movementId: string;
  doctorId: string;
  itemId: string;
  itemName: string;
  type: InventoryMovementType;
  quantity: number;
  previousQty: number;
  newQty: number;
  unitCost: number;
  totalValue: number;
  reason?: string;
  slipId?: string;
  slipNumber?: string;
  date: string;
  createdAt?: unknown;
}

export interface InventorySlipLineItem {
  itemId: string;
  name: string;
  batchNumber?: string;
  unit: string;
  qty: number;
  unitPrice: number;
  gstPct: number;
  lineSubtotal: number;
  lineTax: number;
  lineTotal: number;
}

export interface InventorySlip {
  slipId: string;
  slipNumber: string;
  doctorId: string;
  doctorName: string;
  doctorDegree?: string;
  doctorRegNumber?: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  patientName?: string;
  patientPhone?: string;
  date: string;
  paymentMode: SlipPaymentMode;
  items: InventorySlipLineItem[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  notes?: string;
  createdAt?: unknown;
}

export function daysUntilDate(isoDate?: string, now = new Date()): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

export function formatDisplayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getWeekdayShort(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()];
}

export function formatStatusLabel(status: AppointmentStatus): string {
  const map: Record<AppointmentStatus, string> = {
    payment_pending: 'Payment pending',
    confirmed: 'Confirmed',
    booked: 'Confirmed',
    waiting: 'Waiting',
    in_consultation: 'In consultation',
    done: 'Done',
    cancelled: 'Cancelled',
  };
  return map[status] || status;
}

export function stripSampleDraftLabel(text: string): string {
  return (text || '').replace(/\s*\(sample draft\)\s*/gi, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function calculateBmi(
  weightKgRaw?: number | string,
  heightCmRaw?: number | string
): { value: number; category: string } | null {
  const w = Number(weightKgRaw);
  const h = Number(heightCmRaw);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  if (h < 30 || h > 300 || w < 1 || w > 400) return null;
  const meters = h / 100;
  const bmi = Math.round((w / (meters * meters)) * 10) / 10;
  if (!Number.isFinite(bmi) || bmi <= 0) return null;
  let category = 'Normal weight';
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi >= 30) category = 'Obese';
  else if (bmi >= 25) category = 'Overweight';
  return { value: bmi, category };
}

// -----------------------------------------------------------------------------
// Clinic Team Management & Salary Tracking Types
// -----------------------------------------------------------------------------
export type TeamPaymentMode = 'cash' | 'upi' | 'bank';
export type TeamPayoutPreference = 'bank' | 'upi' | 'cash';
export type TeamPermission = 'inventory' | 'patients_rx' | 'queue';

export const TEAM_PERMISSION_OPTIONS: Array<{
  id: TeamPermission;
  label: string;
  description: string;
}> = [
  {
    id: 'inventory',
    label: 'Manage Inventory & Billing',
    description: 'Add/edit stock, adjust quantities, generate billing slips, and view inventory reports.',
  },
  {
    id: 'patients_rx',
    label: 'Patients & Prescription (Reminders)',
    description: 'Read-only view of treated patients, revisit timers, and WhatsApp follow-up reminders.',
  },
  {
    id: 'queue',
    label: "Today's Queue (Read-Only)",
    description: "Read-only view of today's booked appointments and patient queue status.",
  },
];

export interface TeamMember {
  memberId: string;
  doctorId: string;
  name: string;
  role: string;
  email?: string;
  phone: string;
  whatsappNumber: string;
  whatsappSameAsPhone?: boolean;
  age?: number;
  gender?: '' | 'Female' | 'Male' | 'Other';
  address?: string;
  joiningDate: string; // YYYY-MM-DD
  paymentDay: number; // 1..28
  salaryInr: number;
  payoutMethod?: TeamPayoutPreference;
  bankAccountName?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  upiId?: string;
  permissions?: TeamPermission[];
  notes?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamAccessRecord {
  doctorId: string;
  memberId: string;
  name: string;
  email: string;
  role: string;
  permissions: TeamPermission[];
  active: boolean;
  doctorWhatsApp?: string;
  updatedAt?: unknown;
}

export interface TeamPayment {
  paymentId: string;
  doctorId: string;
  memberId: string;
  memberName: string;
  monthKey: string; // YYYY-MM
  amountInr: number;
  paymentDate: string; // YYYY-MM-DD
  paymentMode: TeamPaymentMode;
  reference?: string;
  notes?: string;
  createdAt?: unknown;
}

export function getCurrentMonthKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

export type TeamDueStatus =
  | 'paid'
  | 'overdue'
  | 'due_today'
  | 'due_soon'
  | 'upcoming'
  | 'not_joined'
  | 'inactive';

function getNextMonthDueIso(year: number, month1Based: number, day: number): string {
  const nextMonthIndex = month1Based; // JS Date month is 0-based, so month1Based gives next month
  const nextDate = new Date(year, nextMonthIndex, 1);
  return toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), day);
}

export function getTeamMemberDueStatus(
  member: TeamMember,
  payments: TeamPayment[],
  monthKey = getCurrentMonthKey(),
  now = new Date()
): {
  status: TeamDueStatus;
  dueDateIso: string;
  daysLeft: number | null;
  paidAmount: number;
  remainingAmount: number;
} {
  const [yRaw, mRaw] = monthKey.split('-').map(Number);
  const y = yRaw || now.getFullYear();
  const m = mRaw || now.getMonth() + 1;
  const safeDay = Math.max(1, Math.min(28, Math.round(member.paymentDay || 1)));
  const rawDueDateIso = toIsoDate(y, m - 1, safeDay);
  const paidAmount = payments
    .filter((p) => p.memberId === member.memberId && p.monthKey === monthKey)
    .reduce((sum, p) => sum + (Number(p.amountInr) || 0), 0);
  const remainingAmount = Math.max(0, (Number(member.salaryInr) || 0) - paidAmount);

  if (!member.active) {
    return {
      status: 'inactive',
      dueDateIso: rawDueDateIso,
      daysLeft: daysUntilDate(rawDueDateIso, now),
      paidAmount,
      remainingAmount,
    };
  }
  if (paidAmount >= (Number(member.salaryInr) || 0) && member.salaryInr > 0) {
    return {
      status: 'paid',
      dueDateIso: rawDueDateIso,
      daysLeft: daysUntilDate(rawDueDateIso, now),
      paidAmount,
      remainingAmount: 0,
    };
  }

  // Salary is always payable AFTER joining — never due on or before joining date
  const joinIso = /^\d{4}-\d{2}-\d{2}$/.test(member.joiningDate || '') ? member.joiningDate : '';
  if (joinIso) {
    const joinMonthKey = joinIso.slice(0, 7);
    if (monthKey < joinMonthKey) {
      const [jy, jm] = joinMonthKey.split('-').map(Number);
      const joinMonthDue = toIsoDate(jy, jm - 1, safeDay);
      const firstDueIso = joinMonthDue <= joinIso ? getNextMonthDueIso(jy, jm, safeDay) : joinMonthDue;
      return {
        status: 'not_joined',
        dueDateIso: firstDueIso,
        daysLeft: daysUntilDate(firstDueIso, now),
        paidAmount,
        remainingAmount,
      };
    }
    if (rawDueDateIso <= joinIso) {
      const firstDueIso = getNextMonthDueIso(y, m, safeDay);
      return {
        status: 'upcoming',
        dueDateIso: firstDueIso,
        daysLeft: daysUntilDate(firstDueIso, now),
        paidAmount,
        remainingAmount,
      };
    }
  }

  const daysLeft = daysUntilDate(rawDueDateIso, now);
  if (daysLeft === null) {
    return { status: 'upcoming', dueDateIso: rawDueDateIso, daysLeft, paidAmount, remainingAmount };
  }
  if (daysLeft < 0) {
    return { status: 'overdue', dueDateIso: rawDueDateIso, daysLeft, paidAmount, remainingAmount };
  }
  if (daysLeft === 0) {
    return { status: 'due_today', dueDateIso: rawDueDateIso, daysLeft, paidAmount, remainingAmount };
  }
  if (daysLeft <= 5) {
    return { status: 'due_soon', dueDateIso: rawDueDateIso, daysLeft, paidAmount, remainingAmount };
  }
  return { status: 'upcoming', dueDateIso: rawDueDateIso, daysLeft, paidAmount, remainingAmount };
}

export function buildTeamAppointmentWhatsAppUrl(input: {
  member: TeamMember;
  doctorName: string;
  clinicName?: string;
  doctorWhatsApp?: string;
  portalUrl?: string;
}): string | null {
  const digits = (input.member.whatsappNumber || input.member.phone || '')
    .replace(/\D/g, '')
    .slice(-10);
  if (digits.length !== 10) return null;
  const docWaDigits = (input.doctorWhatsApp || '').replace(/\D/g, '').slice(-10);
  const lines = [
    `Namaste ${input.member.name} ji,`,
    '',
    `Welcome to our team! You have been appointed as *${input.member.role}*${input.clinicName ? ` at *${input.clinicName}*` : ''}.`,
    '',
    `Joining Date: ${formatDisplayDate(input.member.joiningDate)}`,
    `Monthly Salary: ₹${Number(input.member.salaryInr || 0).toLocaleString('en-IN')}`,
    `Salary Payment Day: ${input.member.paymentDay} of every month`,
    '',
    'Your official Appointment Letter image is being shared along with this message. Please review and confirm.',
    input.portalUrl && input.member.email && (input.member.permissions?.length ?? 0) > 0
      ? `\nYour Team Panel Link (sign in with ${input.member.email}):\n${input.portalUrl}`
      : '',
    docWaDigits.length === 10 ? `\nContact: +91-${docWaDigits}` : '',
    '',
    `Warm regards,\n*${input.doctorName}*${input.clinicName ? `\n${input.clinicName}` : ''}`,
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildTeamPortalWhatsAppUrl(input: {
  member: TeamMember;
  doctorName: string;
  clinicName?: string;
  portalUrl: string;
}): string | null {
  const digits = (input.member.whatsappNumber || input.member.phone || '')
    .replace(/\D/g, '')
    .slice(-10);
  if (digits.length !== 10) return null;
  const permLabels = (input.member.permissions || [])
    .map((p) => TEAM_PERMISSION_OPTIONS.find((o) => o.id === p)?.label)
    .filter(Boolean)
    .join(', ');
  const lines = [
    `Namaste ${input.member.name} ji,`,
    '',
    `Here is your unique Team Panel link for *${input.clinicName || input.doctorName}*:`,
    input.portalUrl,
    '',
    `Please sign in with Google using your registered email: *${input.member.email || 'your registered email'}*`,
    permLabels ? `Assigned access: ${permLabels}` : '',
    '',
    `Regards,\n*${input.doctorName}*`,
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildTeamSalaryPaidWhatsAppUrl(input: {
  member: TeamMember;
  payment: TeamPayment;
  doctorName: string;
  clinicName?: string;
}): string | null {
  const digits = (input.member.whatsappNumber || input.member.phone || '')
    .replace(/\D/g, '')
    .slice(-10);
  if (digits.length !== 10) return null;
  const lines = [
    `Namaste ${input.member.name} ji,`,
    '',
    `Your salary for *${formatMonthKeyLabel(input.payment.monthKey)}* has been paid.`,
    '',
    `Amount Paid: ₹${Number(input.payment.amountInr || 0).toLocaleString('en-IN')}`,
    `Date: ${formatDisplayDate(input.payment.paymentDate)}`,
    `Mode: ${input.payment.paymentMode.toUpperCase()}`,
    input.payment.reference ? `Ref / UTR: ${input.payment.reference}` : '',
    '',
    `Thank you for your dedication!\n*${input.doctorName}*${input.clinicName ? `\n${input.clinicName}` : ''}`,
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

