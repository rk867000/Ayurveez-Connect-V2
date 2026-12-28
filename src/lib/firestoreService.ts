import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AMOUNT_LOCK_HOURS,
  AYURVEEZ_PAY_CONFIG,
  AYURVEEZ_PAYMENT_DETAILS,
  buildLockId,
  getTodayIso,
  slugifyDoctorName,
  type AiSuggestionDraft,
  type AmountLock,
  type Appointment,
  type AppointmentStatus,
  type ApprovalStatus,
  type CatalogProduct,
  type CatalogProductCategory,
  type ClinicInfo,
  type ConsultationMode,
  type DeliveryAddress,
  type DoctorPrivate,
  type DoctorPublic,
  type InventoryItem,
  type InventoryMovement,
  type InventoryMovementType,
  type InventorySlip,
  type InventorySlipLineItem,
  type MedicineItem,
  type OnlineCallType,
  type PaymentQuote,
  type PayoutMethod,
  type PayoutStatus,
  type SyncedCatalogItem,
  type PlatformSettings,
  type Prescription,
  type ScheduleByMode,
  type SlipPaymentMode,
  type TeamAccessRecord,
  type TeamMember,
  type TeamPayment,
  type TeamPaymentMode,
  type TeamPayoutPreference,
  type TeamPermission,
  type UserProfile,
} from './types';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// -----------------------------------------------------------------------------
// User Profile
// -----------------------------------------------------------------------------
export async function updateUserProfileFields(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'mobile' | 'age' | 'gender' | 'preferredLanguage'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) clean.displayName = updates.displayName.trim().slice(0, 120);
    if (updates.mobile !== undefined) clean.mobile = updates.mobile.trim().slice(0, 25);
    if (updates.age !== undefined && Number.isFinite(updates.age)) clean.age = Math.max(0, Math.min(120, Math.round(updates.age)));
    if (updates.gender !== undefined) clean.gender = updates.gender;
    if (updates.preferredLanguage !== undefined) clean.preferredLanguage = updates.preferredLanguage;
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Doctors & Public Directory
// -----------------------------------------------------------------------------
export async function listApprovedDoctors(): Promise<DoctorPublic[]> {
  const path = 'doctors';
  try {
    const q = query(
      collection(db, path),
      where('approvalStatus', '==', 'approved'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DoctorPublic);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllDoctorsForAdmin(): Promise<DoctorPublic[]> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = 'doctors';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DoctorPublic);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getDoctorBySlug(slug: string): Promise<DoctorPublic | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(cleanSlug)) return null;
  try {
    const slugSnap = await getDoc(doc(db, 'slugs', cleanSlug));
    if (!slugSnap.exists()) return null;
    const doctorId = (slugSnap.data() as { doctorId?: string }).doctorId;
    if (!doctorId) return null;
    const docSnap = await getDoc(doc(db, 'doctors', doctorId));
    if (!docSnap.exists()) return null;
    return docSnap.data() as DoctorPublic;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `slugs/${cleanSlug}`);
  }
}

export async function getDoctorPublicById(doctorId: string): Promise<DoctorPublic | null> {
  const cleanId = doctorId.trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'doctors', cleanId));
    return snap.exists() ? (snap.data() as DoctorPublic) : null;
  } catch {
    return null;
  }
}

export async function getDoctorPrivate(doctorId: string): Promise<DoctorPrivate | null> {
  const path = `doctor_private/${doctorId}`;
  try {
    const snap = await getDoc(doc(db, 'doctor_private', doctorId));
    return snap.exists() ? (snap.data() as DoctorPrivate) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export interface RegisterDoctorPayload {
  doctorId: string;
  email: string;
  name: string;
  photoURL: string;
  mobile: string;
  whatsappNumber?: string;
  degree: string;
  experienceYears: number;
  registrationNumber: string;
  stateCouncil: string;
  specialization: string;
  bio: string;
  consultationFee: number;
  videoConsultationFee?: number;
  phoneConsultationFee?: number;
  homeAddress: string;
  certificateName: string;
  certificateDataUrl: string;
  clinics: ClinicInfo[];
  runsPanchkarmaClinic?: boolean;
  panchkarmaClinicSameAsMain?: boolean;
  panchkarmaClinic?: ClinicInfo;
  availableDays: string[];
  timeSlots: string[];
  scheduleByMode?: ScheduleByMode;
  languages: string[];
}

export async function registerDoctorApplication(payload: RegisterDoctorPayload): Promise<string> {
  const baseSlug = slugifyDoctorName(payload.name);
  let chosenSlug = baseSlug;

  // Find a unique slug
  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? baseSlug : `${baseSlug}-${Math.random().toString(36).slice(2, 5)}`;
    const existingSlug = await getDoc(doc(db, 'slugs', candidate));
    if (!existingSlug.exists() || (existingSlug.data() as { doctorId?: string }).doctorId === payload.doctorId) {
      chosenSlug = candidate;
      break;
    }
  }

  try {
    const batch = writeBatch(db);
    const doctorRef = doc(db, 'doctors', payload.doctorId);
    const privateRef = doc(db, 'doctor_private', payload.doctorId);
    const slugRef = doc(db, 'slugs', chosenSlug);

    const existingDoc = await getDoc(doctorRef);
    const existingSlug = await getDoc(slugRef);

    const runsPk = Boolean(payload.runsPanchkarmaClinic);
    const pkSame = runsPk ? payload.panchkarmaClinicSameAsMain !== false : false;
    const cleanPkClinic =
      runsPk && !pkSame && payload.panchkarmaClinic && payload.panchkarmaClinic.name.trim()
        ? {
            name: payload.panchkarmaClinic.name.trim().slice(0, 120),
            address: (payload.panchkarmaClinic.address || '').trim().slice(0, 240),
            timings: (payload.panchkarmaClinic.timings || '').trim().slice(0, 120),
            phone: (payload.panchkarmaClinic.phone || '').trim().slice(0, 40),
          }
        : undefined;

    const cleanSbm: Record<string, { availableDays: string[]; timeSlots: string[]; clinicName?: string }> = {};
    if (payload.scheduleByMode) {
      (['online', 'clinic', 'panchkarma'] as ConsultationMode[]).forEach((m) => {
        const entry = payload.scheduleByMode?.[m];
        if (entry) {
          const item: { availableDays: string[]; timeSlots: string[]; clinicName?: string } = {
            availableDays: (entry.availableDays || []).slice(0, 7),
            timeSlots: (entry.timeSlots || []).slice(0, 24),
          };
          if (entry.clinicName && entry.clinicName.trim()) {
            item.clinicName = entry.clinicName.trim().slice(0, 120);
          }
          cleanSbm[m] = item;
        }
      });
    }

    const publicData: Record<string, unknown> = {
      doctorId: payload.doctorId,
      slug: chosenSlug,
      name: payload.name.trim().slice(0, 120),
      photoURL: (payload.photoURL || '').slice(0, 200000),
      degree: payload.degree.trim().slice(0, 120),
      experienceYears: Math.max(0, Math.min(80, Number(payload.experienceYears) || 0)),
      registrationNumber: payload.registrationNumber.trim().slice(0, 80),
      stateCouncil: payload.stateCouncil.trim().slice(0, 120),
      specialization: (payload.specialization || '').trim().slice(0, 160),
      bio: (payload.bio || '').trim().slice(0, 1000),
      consultationFee: Math.max(0, Math.min(50000, Number(payload.consultationFee) || 0)),
      ...(payload.videoConsultationFee !== undefined
        ? { videoConsultationFee: Math.max(0, Math.min(50000, Number(payload.videoConsultationFee) || 0)) }
        : {}),
      ...(payload.phoneConsultationFee !== undefined
        ? { phoneConsultationFee: Math.max(0, Math.min(50000, Number(payload.phoneConsultationFee) || 0)) }
        : {}),
      clinics: payload.clinics.slice(0, 10).map((c) => ({
        name: c.name.trim().slice(0, 120),
        address: c.address.trim().slice(0, 240),
        timings: c.timings.trim().slice(0, 120),
        phone: (c.phone || '').trim().slice(0, 40),
      })),
      runsPanchkarmaClinic: runsPk,
      panchkarmaClinicSameAsMain: pkSame,
      ...(cleanPkClinic ? { panchkarmaClinic: cleanPkClinic } : {}),
      availableDays: payload.availableDays.slice(0, 7),
      timeSlots: payload.timeSlots.slice(0, 24),
      ...(Object.keys(cleanSbm).length > 0 ? { scheduleByMode: cleanSbm } : {}),
      languages: payload.languages.slice(0, 6),
      approvalStatus: 'pending' as ApprovalStatus,
      createdAt: existingDoc.exists() ? (existingDoc.data() as DoctorPublic).createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const cleanMobile = payload.mobile.trim().slice(0, 25);
    const cleanWhatsapp = (payload.whatsappNumber || payload.mobile).trim().slice(0, 25);

    const privateData = {
      doctorId: payload.doctorId,
      email: payload.email.trim().slice(0, 200),
      mobile: cleanMobile,
      whatsappNumber: cleanWhatsapp,
      homeAddress: payload.homeAddress.trim().slice(0, 400),
      certificateName: (payload.certificateName || '').slice(0, 200),
      certificateDataUrl: (payload.certificateDataUrl || '').slice(0, 650000),
      createdAt: existingDoc.exists() ? (existingDoc.data() as DoctorPublic).createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(doctorRef, publicData);
    batch.set(privateRef, privateData);
    if (!existingSlug.exists()) {
      batch.set(slugRef, {
        slug: chosenSlug,
        doctorId: payload.doctorId,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    void triggerWelcomeEmail({
      uid: payload.doctorId,
      email: payload.email,
      name: payload.name,
      role: 'doctor',
    });
    return chosenSlug;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `doctors/${payload.doctorId}`);
  }
}

export async function updateDoctorScheduleAndClinics(
  doctorId: string,
  updates: {
    clinics?: ClinicInfo[];
    runsPanchkarmaClinic?: boolean;
    panchkarmaClinicSameAsMain?: boolean;
    panchkarmaClinic?: ClinicInfo;
    availableDays?: string[];
    timeSlots?: string[];
    scheduleByMode?: ScheduleByMode;
    preferredLanguage?: string;
    languages?: string[];
    photoURL?: string;
    consultationFee?: number;
    videoConsultationFee?: number;
    phoneConsultationFee?: number;
    bio?: string;
    specialization?: string;
  }
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.clinics !== undefined) {
      clean.clinics = updates.clinics.slice(0, 10).map((c) => ({
        name: c.name.trim().slice(0, 120),
        address: c.address.trim().slice(0, 240),
        timings: c.timings.trim().slice(0, 120),
        phone: (c.phone || '').trim().slice(0, 40),
      }));
    }
    if (updates.runsPanchkarmaClinic !== undefined) {
      clean.runsPanchkarmaClinic = Boolean(updates.runsPanchkarmaClinic);
    }
    if (updates.panchkarmaClinicSameAsMain !== undefined) {
      clean.panchkarmaClinicSameAsMain = Boolean(updates.panchkarmaClinicSameAsMain);
    }
    if (updates.panchkarmaClinic !== undefined) {
      clean.panchkarmaClinic = {
        name: updates.panchkarmaClinic.name.trim().slice(0, 120),
        address: updates.panchkarmaClinic.address.trim().slice(0, 240),
        timings: updates.panchkarmaClinic.timings.trim().slice(0, 120),
        phone: (updates.panchkarmaClinic.phone || '').trim().slice(0, 40),
      };
    }
    if (updates.availableDays !== undefined) {
      clean.availableDays = updates.availableDays.slice(0, 7);
    }
    if (updates.timeSlots !== undefined) {
      clean.timeSlots = updates.timeSlots.slice(0, 24);
    }
    if (updates.scheduleByMode !== undefined) {
      const sbm: Record<string, { availableDays: string[]; timeSlots: string[]; clinicName?: string }> = {};
      (['online', 'clinic', 'panchkarma'] as ConsultationMode[]).forEach((m) => {
        const entry = updates.scheduleByMode?.[m];
        if (entry) {
          const item: { availableDays: string[]; timeSlots: string[]; clinicName?: string } = {
            availableDays: (entry.availableDays || []).slice(0, 7),
            timeSlots: (entry.timeSlots || []).slice(0, 24),
          };
          if (entry.clinicName && entry.clinicName.trim()) {
            item.clinicName = entry.clinicName.trim().slice(0, 120);
          }
          sbm[m] = item;
        }
      });
      clean.scheduleByMode = sbm;
    }
    if (updates.preferredLanguage !== undefined) {
      clean.preferredLanguage = updates.preferredLanguage.trim().slice(0, 60);
    }
    if (updates.languages !== undefined) {
      clean.languages = updates.languages.slice(0, 6).map((l) => l.trim().slice(0, 40));
    }
    if (updates.photoURL !== undefined) {
      clean.photoURL = updates.photoURL.slice(0, 200000);
    }
    if (updates.consultationFee !== undefined) {
      clean.consultationFee = Math.max(0, Math.min(50000, Number(updates.consultationFee) || 0));
    }
    if (updates.videoConsultationFee !== undefined) {
      clean.videoConsultationFee = Math.max(0, Math.min(50000, Number(updates.videoConsultationFee) || 0));
    }
    if (updates.phoneConsultationFee !== undefined) {
      clean.phoneConsultationFee = Math.max(0, Math.min(50000, Number(updates.phoneConsultationFee) || 0));
    }
    if (updates.bio !== undefined) {
      clean.bio = updates.bio.slice(0, 1000);
    }
    if (updates.specialization !== undefined) {
      clean.specialization = updates.specialization.slice(0, 160);
    }
    await updateDoc(doc(db, 'doctors', doctorId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateDoctorPayoutDetails(
  doctorId: string,
  updates: {
    payoutMethod: PayoutMethod;
    bankAccountName?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankIfscCode?: string;
    upiId?: string;
    consentGiven: boolean;
  }
): Promise<void> {
  const path = `doctor_private/${doctorId}`;
  try {
    const clean: Record<string, unknown> = {
      payoutMethod: updates.payoutMethod,
      bankAccountName: (updates.bankAccountName || '').trim().slice(0, 120),
      bankName: (updates.bankName || '').trim().slice(0, 120),
      bankAccountNumber: (updates.bankAccountNumber || '').trim().slice(0, 40),
      bankIfscCode: (updates.bankIfscCode || '').trim().toUpperCase().slice(0, 20),
      upiId: (updates.upiId || '').trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    };
    if (updates.consentGiven) {
      clean.payoutConsentGiven = true;
      clean.payoutDetailsLocked = true;
      clean.payoutConsentAt = serverTimestamp();
    } else {
      clean.payoutConsentGiven = false;
      clean.payoutDetailsLocked = false;
    }
    await updateDoc(doc(db, 'doctor_private', doctorId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateDoctorHomeAddress(
  doctorId: string,
  homeAddress: string
): Promise<void> {
  const path = `doctor_private/${doctorId}`;
  try {
    await updateDoc(doc(db, 'doctor_private', doctorId), {
      homeAddress: homeAddress.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateDoctorRegistrationNumber(
  doctorId: string,
  registrationNumber: string,
  stateCouncil?: string
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    const clean: Record<string, unknown> = {
      registrationNumber: registrationNumber.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (stateCouncil !== undefined) {
      clean.stateCouncil = stateCouncil.trim().slice(0, 120);
    }
    await updateDoc(doc(db, 'doctors', doctorId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateDoctorPrivateMobile(
  doctorId: string,
  mobile: string
): Promise<void> {
  const path = `doctor_private/${doctorId}`;
  try {
    await updateDoc(doc(db, 'doctor_private', doctorId), {
      mobile: mobile.trim().slice(0, 25),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminSetDoctorApproval(
  doctorId: string,
  status: ApprovalStatus,
  rejectionReason = ''
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'doctors', doctorId), {
      approvalStatus: status,
      rejectionReason: rejectionReason.trim().slice(0, 400),
      ...(status === 'approved' ? { blocked: false, blockedReason: '' } : {}),
      updatedAt: serverTimestamp(),
    });
    if (status === 'approved') {
      batch.update(doc(db, 'users', doctorId), {
        role: 'doctor',
        blocked: false,
        blockedReason: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateDoctorRecords(
  doctorId: string,
  publicUpdates: {
    name?: string;
    degree?: string;
    experienceYears?: number;
    registrationNumber?: string;
    stateCouncil?: string;
    specialization?: string;
    consultationFee?: number;
    videoConsultationFee?: number;
    phoneConsultationFee?: number;
    preferredLanguage?: string;
    clinics?: ClinicInfo[];
    runsPanchkarmaClinic?: boolean;
    panchkarmaClinicSameAsMain?: boolean;
    panchkarmaClinic?: ClinicInfo;
  },
  privateUpdates: {
    mobile?: string;
    whatsappNumber?: string;
    homeAddress?: string;
    payoutMethod?: PayoutMethod;
    bankAccountName?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankIfscCode?: string;
    upiId?: string;
  }
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = `doctors/${doctorId}`;
  try {
    const batch = writeBatch(db);
    const cleanPub: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (publicUpdates.name !== undefined) cleanPub.name = publicUpdates.name.trim().slice(0, 120);
    if (publicUpdates.degree !== undefined) cleanPub.degree = publicUpdates.degree.trim().slice(0, 120);
    if (publicUpdates.experienceYears !== undefined) {
      cleanPub.experienceYears = Math.max(0, Math.min(80, Math.round(Number(publicUpdates.experienceYears) || 0)));
    }
    if (publicUpdates.registrationNumber !== undefined) {
      cleanPub.registrationNumber = publicUpdates.registrationNumber.trim().slice(0, 80);
    }
    if (publicUpdates.stateCouncil !== undefined) {
      cleanPub.stateCouncil = publicUpdates.stateCouncil.trim().slice(0, 120);
    }
    if (publicUpdates.specialization !== undefined) {
      cleanPub.specialization = publicUpdates.specialization.trim().slice(0, 160);
    }
    if (publicUpdates.consultationFee !== undefined) {
      cleanPub.consultationFee = Math.max(0, Math.min(50000, Number(publicUpdates.consultationFee) || 0));
    }
    if (publicUpdates.videoConsultationFee !== undefined) {
      cleanPub.videoConsultationFee = Math.max(0, Math.min(50000, Number(publicUpdates.videoConsultationFee) || 0));
    }
    if (publicUpdates.phoneConsultationFee !== undefined) {
      cleanPub.phoneConsultationFee = Math.max(0, Math.min(50000, Number(publicUpdates.phoneConsultationFee) || 0));
    }
    if (publicUpdates.preferredLanguage !== undefined) {
      cleanPub.preferredLanguage = publicUpdates.preferredLanguage.trim().slice(0, 60);
    }
    if (publicUpdates.clinics !== undefined) {
      cleanPub.clinics = publicUpdates.clinics
        .filter((c) => c.name.trim())
        .slice(0, 10)
        .map((c) => ({
          name: c.name.trim().slice(0, 120),
          address: (c.address || '').trim().slice(0, 240),
          timings: (c.timings || '').trim().slice(0, 120),
          phone: (c.phone || '').trim().slice(0, 40),
        }));
    }
    if (publicUpdates.runsPanchkarmaClinic !== undefined) {
      cleanPub.runsPanchkarmaClinic = Boolean(publicUpdates.runsPanchkarmaClinic);
    }
    if (publicUpdates.panchkarmaClinicSameAsMain !== undefined) {
      cleanPub.panchkarmaClinicSameAsMain = Boolean(publicUpdates.panchkarmaClinicSameAsMain);
    }
    if (publicUpdates.panchkarmaClinic !== undefined && publicUpdates.panchkarmaClinic.name.trim()) {
      cleanPub.panchkarmaClinic = {
        name: publicUpdates.panchkarmaClinic.name.trim().slice(0, 120),
        address: (publicUpdates.panchkarmaClinic.address || '').trim().slice(0, 240),
        timings: (publicUpdates.panchkarmaClinic.timings || '').trim().slice(0, 120),
        phone: (publicUpdates.panchkarmaClinic.phone || '').trim().slice(0, 40),
      };
    }
    batch.update(doc(db, 'doctors', doctorId), cleanPub);

    const privRef = doc(db, 'doctor_private', doctorId);
    const privSnap = await getDoc(privRef);
    if (privSnap.exists()) {
      const cleanPriv: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (privateUpdates.mobile !== undefined) cleanPriv.mobile = privateUpdates.mobile.trim().slice(0, 25);
      if (privateUpdates.whatsappNumber !== undefined) {
        cleanPriv.whatsappNumber = privateUpdates.whatsappNumber.trim().slice(0, 25);
      }
      if (privateUpdates.homeAddress !== undefined) {
        cleanPriv.homeAddress = privateUpdates.homeAddress.trim().slice(0, 400);
      }
      if (privateUpdates.payoutMethod !== undefined) cleanPriv.payoutMethod = privateUpdates.payoutMethod;
      if (privateUpdates.bankAccountName !== undefined) {
        cleanPriv.bankAccountName = privateUpdates.bankAccountName.trim().slice(0, 120);
      }
      if (privateUpdates.bankName !== undefined) {
        cleanPriv.bankName = privateUpdates.bankName.trim().slice(0, 120);
      }
      if (privateUpdates.bankAccountNumber !== undefined) {
        cleanPriv.bankAccountNumber = privateUpdates.bankAccountNumber.trim().slice(0, 40);
      }
      if (privateUpdates.bankIfscCode !== undefined) {
        cleanPriv.bankIfscCode = privateUpdates.bankIfscCode.trim().toUpperCase().slice(0, 20);
      }
      if (privateUpdates.upiId !== undefined) cleanPriv.upiId = privateUpdates.upiId.trim().slice(0, 100);
      batch.update(privRef, cleanPriv);
    }

    if (publicUpdates.name !== undefined || privateUpdates.mobile !== undefined) {
      const userRef = doc(db, 'users', doctorId);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const userClean: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (publicUpdates.name !== undefined) userClean.displayName = publicUpdates.name.trim().slice(0, 120);
        if (privateUpdates.mobile !== undefined) userClean.mobile = privateUpdates.mobile.trim().slice(0, 25);
        batch.update(userRef, userClean);
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Admin: User/Patient Database, Lock Access & Delete Data
// -----------------------------------------------------------------------------
export async function listAllUsersForAdmin(): Promise<UserProfile[]> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllPrescriptionsForAdmin(): Promise<Prescription[]> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = 'prescriptions';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Prescription)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getPrescriptionByIdForAdmin(
  prescriptionId: string
): Promise<Prescription | null> {
  const cleanId = prescriptionId.trim();
  if (!/^[a-zA-Z0-9_-]{3,160}$/.test(cleanId)) return null;
  const path = `prescriptions/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'prescriptions', cleanId));
    return snap.exists() ? (snap.data() as Prescription) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function adminSetUserBlocked(
  uid: string,
  blocked: boolean,
  reason = ''
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      blocked,
      blockedReason: blocked ? reason.trim().slice(0, 400) || 'Account locked by administrator.' : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminSetDoctorBlocked(
  doctorId: string,
  blocked: boolean,
  reason = '',
  restoreStatus: ApprovalStatus = 'approved'
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    const batch = writeBatch(db);
    const cleanReason = blocked ? reason.trim().slice(0, 400) || 'Access locked by administrator.' : '';
    batch.update(doc(db, 'doctors', doctorId), {
      blocked,
      blockedReason: cleanReason,
      approvalStatus: blocked ? 'locked' : restoreStatus,
      updatedAt: serverTimestamp(),
    });
    const userRef = doc(db, 'users', doctorId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      batch.update(userRef, {
        blocked,
        blockedReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

async function deleteQueryDocs(collectionName: string, field: string, value: string): Promise<void> {
  const q = query(collection(db, collectionName), where(field, '==', value), limit(200));
  const snap = await getDocs(q);
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

export async function adminDeletePatientData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteQueryDocs('appointments', 'patientId', uid);
    await deleteQueryDocs('prescriptions', 'patientId', uid);
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adminDeleteDoctorData(doctorId: string, slug?: string): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    await deleteQueryDocs('appointments', 'doctorId', doctorId);
    await deleteQueryDocs('prescriptions', 'doctorId', doctorId);
    await deleteQueryDocs('slot_locks', 'doctorId', doctorId);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'doctors', doctorId));
    batch.delete(doc(db, 'doctor_private', doctorId));
    if (slug) {
      batch.delete(doc(db, 'slugs', slug));
    }
    const userRef = doc(db, 'users', doctorId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      batch.delete(userRef);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function triggerWelcomeEmail(input: {
  uid: string;
  email: string;
  name: string;
  role: 'patient' | 'doctor';
}): Promise<boolean> {
  try {
    const res = await fetch('/api/send-welcome-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as { sent?: boolean };
    return Boolean(res.ok && data.sent);
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// Appointments & Atomic Double-Booking Prevention
// -----------------------------------------------------------------------------
export async function getBookedSlotsForDate(doctorId: string, date: string): Promise<string[]> {
  const path = 'slot_locks';
  try {
    const q = query(
      collection(db, path),
      where('doctorId', '==', doctorId),
      where('date', '==', date),
      where('active', '==', true),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => (d.data() as { slot: string }).slot);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// -----------------------------------------------------------------------------
// Platform Fee Settings & 48-Hour Unique-Paise Locks
// -----------------------------------------------------------------------------
export async function getPlatformSettings(): Promise<PlatformSettings> {
  const defaults: PlatformSettings = {
    platformFeePct: AYURVEEZ_PAYMENT_DETAILS.defaultPlatformFeePct,
    upiId: AYURVEEZ_PAYMENT_DETAILS.upiId,
    accountName: AYURVEEZ_PAYMENT_DETAILS.accountName,
    bankName: AYURVEEZ_PAYMENT_DETAILS.bankName,
    accountNumber: AYURVEEZ_PAYMENT_DETAILS.accountNumber,
    ifscCode: AYURVEEZ_PAYMENT_DETAILS.ifscCode,
    businessName: AYURVEEZ_PAY_CONFIG.businessName,
    businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
    websiteUrl: AYURVEEZ_PAY_CONFIG.websiteUrl,
    supportEmail: AYURVEEZ_PAYMENT_DETAILS.supportEmail,
    gatewayBaseUrl: AYURVEEZ_PAY_CONFIG.baseUrl,
    verificationMode: 'manual_bank',
  };
  try {
    const snap = await getDoc(doc(db, 'settings', 'platform'));
    if (!snap.exists()) return defaults;
    const data = snap.data() as Partial<PlatformSettings>;
    return {
      ...defaults,
      ...data,
      businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
      verificationMode: 'manual_bank',
      platformFeePct:
        typeof data.platformFeePct === 'number' && Number.isFinite(data.platformFeePct)
          ? data.platformFeePct
          : defaults.platformFeePct,
    };
  } catch {
    return defaults;
  }
}

export async function adminUpdatePlatformFeePct(
  platformFeePct: number,
  adminEmail: string
): Promise<void> {
  const existing = await getPlatformSettings();
  await adminUpdatePlatformSettings({ ...existing, platformFeePct }, adminEmail);
}

export async function adminUpdatePlatformSettings(
  updates: {
    platformFeePct: number;
    upiId?: string;
    accountName?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    businessName?: string;
    websiteUrl?: string;
    supportEmail?: string;
    gatewayBaseUrl?: string;
  },
  adminEmail: string
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const pct = Math.max(0, Math.min(50, Math.round(Number(updates.platformFeePct) * 100) / 100));
  const path = 'settings/platform';
  try {
    await setDoc(doc(db, 'settings', 'platform'), {
      platformFeePct: pct,
      upiId: (updates.upiId ?? AYURVEEZ_PAYMENT_DETAILS.upiId).trim().slice(0, 100),
      accountName: (updates.accountName ?? AYURVEEZ_PAYMENT_DETAILS.accountName).trim().slice(0, 120),
      bankName: (updates.bankName ?? AYURVEEZ_PAYMENT_DETAILS.bankName).trim().slice(0, 120),
      accountNumber: (updates.accountNumber ?? AYURVEEZ_PAYMENT_DETAILS.accountNumber).trim().slice(0, 40),
      ifscCode: (updates.ifscCode ?? AYURVEEZ_PAYMENT_DETAILS.ifscCode).trim().toUpperCase().slice(0, 20),
      businessName: (updates.businessName ?? AYURVEEZ_PAY_CONFIG.businessName).trim().slice(0, 120),
      businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
      websiteUrl: (updates.websiteUrl ?? AYURVEEZ_PAY_CONFIG.websiteUrl).trim().slice(0, 240),
      supportEmail: (updates.supportEmail ?? AYURVEEZ_PAYMENT_DETAILS.supportEmail).trim().slice(0, 200),
      gatewayBaseUrl: (updates.gatewayBaseUrl ?? AYURVEEZ_PAY_CONFIG.baseUrl)
        .trim()
        .replace(/\/+$/, '')
        .slice(0, 240),
      verificationMode: 'manual_bank',
      updatedBy: adminEmail.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// -----------------------------------------------------------------------------
// Ayurveez Connect Catalog Products (/catalog_products/{productId})
// -----------------------------------------------------------------------------
export async function listAllCatalogProductsForAdmin(): Promise<CatalogProduct[]> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = 'catalog_products';
  try {
    const q = query(
      collection(db, path),
      where('businessSlug', '==', AYURVEEZ_PAY_CONFIG.businessSlug),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CatalogProduct)
      .sort((a, b) => a.title.localeCompare(b.title));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listActiveCatalogProducts(): Promise<CatalogProduct[]> {
  const path = 'catalog_products';
  try {
    const q = query(
      collection(db, path),
      where('businessSlug', '==', AYURVEEZ_PAY_CONFIG.businessSlug),
      where('active', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CatalogProduct);
  } catch {
    return [];
  }
}

export async function adminSaveCatalogProduct(input: {
  productId: string;
  title: string;
  description?: string;
  category: CatalogProductCategory;
  priceInr: number;
  active: boolean;
  isNew: boolean;
}): Promise<CatalogProduct> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const cleanId = input.productId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  if (cleanId.length < 2) {
    throw new Error('Product ID must be at least 2 characters (letters, numbers, _ or -).');
  }
  const cleanTitle = input.title.trim().slice(0, 140);
  if (cleanTitle.length < 2) {
    throw new Error('Product title must be at least 2 characters.');
  }
  const cleanPrice = Math.round(Number(input.priceInr) * 100) / 100;
  if (!Number.isFinite(cleanPrice) || cleanPrice < 1 || cleanPrice > 500000) {
    throw new Error('Price must be between ₹1 and ₹5,00,000.');
  }
  const cleanDesc = (input.description || '').trim().slice(0, 600);
  const path = `catalog_products/${cleanId}`;
  const ref = doc(db, 'catalog_products', cleanId);

  try {
    if (!input.isNew) {
      await updateDoc(ref, {
        title: cleanTitle,
        description: cleanDesc,
        category: input.category,
        priceInr: cleanPrice,
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        productId: cleanId,
        businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
        title: cleanTitle,
        description: cleanDesc,
        category: input.category,
        priceInr: cleanPrice,
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      productId: cleanId,
      businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
      title: cleanTitle,
      description: cleanDesc,
      category: input.category,
      priceInr: cleanPrice,
      active: Boolean(input.active),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminToggleCatalogProductActive(
  productId: string,
  active: boolean
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = `catalog_products/${productId}`;
  try {
    await updateDoc(doc(db, 'catalog_products', productId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminDeleteCatalogProduct(productId: string): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = `catalog_products/${productId}`;
  try {
    await deleteDoc(doc(db, 'catalog_products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function getActiveLockedAmountsInRange(
  minAmountPaise: number,
  maxAmountPaise: number
): Promise<number[]> {
  try {
    const start = Math.max(1, Math.floor(minAmountPaise));
    const end = Math.max(start, Math.floor(maxAmountPaise));
    const q = query(
      collection(db, 'amount_locks'),
      where('amountPaise', '>=', start),
      where('amountPaise', '<=', end),
      limit(150)
    );
    const snap = await getDocs(q);
    const nowMs = Date.now();
    const used: number[] = [];
    snap.docs.forEach((d) => {
      const data = d.data() as AmountLock;
      const exp = data.expiresAt as { toMillis?: () => number } | undefined;
      const expMs = exp && typeof exp.toMillis === 'function' ? exp.toMillis() : 0;
      if (expMs > nowMs && Number.isInteger(data.amountPaise) && data.amountPaise >= start && data.amountPaise <= end) {
        used.push(data.amountPaise);
      }
    });
    return used;
  } catch {
    return [];
  }
}

export async function requestServerPaymentQuote(input: {
  doctorId: string;
  consultationFeeEstimate?: number;
  consultationMode?: ConsultationMode;
  onlineCallType?: OnlineCallType;
  date: string;
  slot: string;
}): Promise<PaymentQuote> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in before continuing to payment.');
  }
  const idToken = await currentUser.getIdToken();
  const settings = await getPlatformSettings();
  const estFee = Number(input.consultationFeeEstimate ?? 0);
  const estFeePaise = Math.round(estFee * 100);
  const estRawTotalPaise =
    estFeePaise > 0
      ? estFeePaise + Math.round((estFeePaise * settings.platformFeePct) / 100)
      : 0;
  const excludeAmountPaise =
    estRawTotalPaise >= 2
      ? await getActiveLockedAmountsInRange(
          Math.max(1, estRawTotalPaise - 99),
          Math.max(1, estRawTotalPaise - 1)
        )
      : [];

  const res = await fetch('/api/payment-quote', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      doctorId: input.doctorId,
      consultationMode: input.consultationMode,
      onlineCallType: input.onlineCallType,
      date: input.date,
      slot: input.slot,
      excludeAmountPaise,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<PaymentQuote> & { error?: string };
  if (!res.ok || !data.bookingId || !data.quoteToken) {
    throw new Error(data.error || 'Could not calculate payment amount from server.');
  }
  return data as PaymentQuote;
}

export async function verifyServerPaymentQuote(quoteToken: string): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser) return false;
  const idToken = await currentUser.getIdToken();
  const res = await fetch('/api/verify-payment-quote', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ quoteToken }),
  });
  const data = (await res.json().catch(() => ({}))) as { valid?: boolean };
  return Boolean(res.ok && data.valid);
}

// -----------------------------------------------------------------------------
// YouPI-PG Gateway Client Helpers (server-proxied; no keys in browser)
// -----------------------------------------------------------------------------
export interface YoupiGatewayStatus {
  configured: boolean;
  webhookConfigured: boolean;
  gatewayHost: string;
}

export interface YoupiPaymentSession {
  configured: boolean;
  bookingId: string;
  sessionId: string;
  checkoutUrl: string;
  amountPaise: number;
  status: string;
}

export async function getYoupiGatewayStatus(): Promise<YoupiGatewayStatus> {
  try {
    const res = await fetch('/api/youpi/status');
    if (!res.ok) {
      return { configured: false, webhookConfigured: false, gatewayHost: '' };
    }
    const data = (await res.json()) as Partial<YoupiGatewayStatus>;
    return {
      configured: Boolean(data.configured),
      webhookConfigured: Boolean(data.webhookConfigured),
      gatewayHost: typeof data.gatewayHost === 'string' ? data.gatewayHost : '',
    };
  } catch {
    return { configured: false, webhookConfigured: false, gatewayHost: '' };
  }
}

export async function createYoupiPaymentSession(input: {
  quoteToken: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
}): Promise<YoupiPaymentSession> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in before starting YouPI checkout.');
  }
  const idToken = await currentUser.getIdToken();
  const res = await fetch('/api/youpi/create-payment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<YoupiPaymentSession> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not start YouPI-PG payment session.');
  }
  return {
    configured: Boolean(data.configured),
    bookingId: String(data.bookingId || ''),
    sessionId: String(data.sessionId || ''),
    checkoutUrl: String(data.checkoutUrl || ''),
    amountPaise: Number(data.amountPaise || 0),
    status: String(data.status || 'PENDING'),
  };
}

export async function getYoupiPaymentStatus(
  bookingId: string
): Promise<{ found: boolean; status: string; utr?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { found: false, status: 'UNKNOWN' };
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch(`/api/youpi/payment/${encodeURIComponent(bookingId)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return { found: false, status: 'UNKNOWN' };
    const data = (await res.json()) as { found?: boolean; status?: string; utr?: string };
    return {
      found: Boolean(data.found),
      status: String(data.status || 'UNKNOWN'),
      utr: data.utr,
    };
  } catch {
    return { found: false, status: 'UNKNOWN' };
  }
}

export interface GatewayEventItem {
  bookingId: string;
  ownerUid?: string;
  sessionId?: string;
  event?: string;
  deliveryId?: string;
  status: string;
  isPaid?: boolean;
  paymentId?: string;
  orderId?: string;
  orderNumber?: string;
  businessId?: string;
  businessName?: string;
  productId?: string;
  productName?: string;
  productCategory?: string;
  amount?: number;
  amountPaise?: number;
  originalAmountPaise?: number;
  baseAmountPaise?: number;
  totalChargesPaise?: number;
  chargesSummary?: string;
  currency?: string;
  method?: string;
  paymentMethod?: string;
  utr?: string;
  customerName?: string;
  customerEmail?: string;
  customerWhatsapp?: string;
  rejectionReason?: string;
  isEmi?: boolean;
  emiInstallmentNumber?: number;
  emiTotalInstallments?: number;
  emiDurationMonths?: number;
  emiAccessMonths?: number;
  emiTotalAmountPaise?: number;
  emiAccessUntil?: number | string;
  expectedDelivery?: string;
  fulfillmentStatus?: string;
  courierName?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  shippingSummary?: string;
  deliveryAddress?: DeliveryAddress;
  completedAt?: string | number;
  timestamp?: string | number;
  amountMismatch?: boolean;
  updatedAtMs: number;
}

export interface GatewayEventsResponse {
  events: GatewayEventItem[];
  redisConfigured: boolean;
  secretConfigured?: boolean;
  webhookConfigured: boolean;
  gatewayConfigured: boolean;
  gatewayUrl?: string;
  gatewayHost: string;
  syncConfigured: boolean;
  syncUrl?: string;
  syncHost: string;
  publicWebhookUrl?: string;
  webhookUrl?: string;
}

export async function listGatewayEventsForAdmin(): Promise<GatewayEventsResponse> {
  const empty: GatewayEventsResponse = {
    events: [],
    redisConfigured: false,
    secretConfigured: false,
    webhookConfigured: false,
    gatewayConfigured: false,
    gatewayUrl: 'https://ayurveez-pg.vercel.app',
    gatewayHost: 'ayurveez-pg.vercel.app',
    syncConfigured: false,
    syncUrl: 'https://ayurveez-pg.vercel.app/api/youpi/sync',
    syncHost: '',
    publicWebhookUrl: 'https://ayurveez-connect.vercel.app/api/youpi/webhook',
    webhookUrl: 'https://ayurveez-connect.vercel.app/api/youpi/webhook',
  };
  const currentUser = auth.currentUser;
  if (!currentUser) return empty;
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/youpi/events', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return empty;
    const data = (await res.json()) as Partial<GatewayEventsResponse>;
    return {
      events: Array.isArray(data.events) ? data.events : [],
      redisConfigured: Boolean(data.redisConfigured),
      secretConfigured: Boolean(data.secretConfigured ?? data.webhookConfigured),
      webhookConfigured: Boolean(data.webhookConfigured),
      gatewayConfigured: Boolean(data.gatewayConfigured),
      gatewayUrl: typeof data.gatewayUrl === 'string' && data.gatewayUrl ? data.gatewayUrl : empty.gatewayUrl,
      gatewayHost: typeof data.gatewayHost === 'string' ? data.gatewayHost : empty.gatewayHost,
      syncConfigured: Boolean(data.syncConfigured),
      syncUrl: typeof data.syncUrl === 'string' && data.syncUrl ? data.syncUrl : empty.syncUrl,
      syncHost: typeof data.syncHost === 'string' ? data.syncHost : '',
      publicWebhookUrl:
        typeof data.publicWebhookUrl === 'string' && data.publicWebhookUrl
          ? data.publicWebhookUrl
          : empty.publicWebhookUrl,
      webhookUrl: typeof data.webhookUrl === 'string' && data.webhookUrl ? data.webhookUrl : empty.webhookUrl,
    };
  } catch {
    return empty;
  }
}

export async function getSyncedCatalogForAdmin(): Promise<{
  items: SyncedCatalogItem[];
  updatedAtMs: number;
  source?: string;
  secretConfigured: boolean;
  gatewayUrl: string;
}> {
  const empty = {
    items: [] as SyncedCatalogItem[],
    updatedAtMs: 0,
    secretConfigured: false,
    gatewayUrl: 'https://ayurveez-pg.vercel.app',
  };
  const currentUser = auth.currentUser;
  if (!currentUser) return empty;
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/youpi/synced-catalog', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return empty;
    const data = (await res.json()) as {
      items?: SyncedCatalogItem[];
      updatedAtMs?: number;
      source?: string;
      secretConfigured?: boolean;
      gatewayUrl?: string;
    };
    return {
      items: Array.isArray(data.items) ? data.items : [],
      updatedAtMs: Number(data.updatedAtMs) || 0,
      source: data.source,
      secretConfigured: Boolean(data.secretConfigured),
      gatewayUrl: data.gatewayUrl || empty.gatewayUrl,
    };
  } catch {
    return empty;
  }
}

export async function syncGatewayNow(): Promise<{
  ok: boolean;
  count?: number;
  items?: SyncedCatalogItem[];
  updatedAtMs?: number;
  secretConfigured?: boolean;
  pingOk?: boolean;
  error?: string;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { ok: false, error: 'Not signed in.' };
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/youpi/sync-now', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      count?: number;
      items?: SyncedCatalogItem[];
      updatedAtMs?: number;
      secretConfigured?: boolean;
      pingOk?: boolean;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      count: data.count,
      items: Array.isArray(data.items) ? data.items : undefined,
      updatedAtMs: data.updatedAtMs,
      secretConfigured: data.secretConfigured,
      pingOk: data.pingOk,
      error: data.error,
    };
  } catch {
    return { ok: false, error: 'Network error while syncing with AYURVEEZ PAY.' };
  }
}

export async function checkGatewayOrderStatus(
  accessToken: string
): Promise<{ ok: boolean; status?: Record<string, unknown>; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { ok: false, error: 'Not signed in.' };
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/youpi/order-status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ accessToken }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: Record<string, unknown>;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      status: data.status,
      error: data.error,
    };
  } catch {
    return { ok: false, error: 'Network error checking order status.' };
  }
}

export async function updateOrderFulfillmentForAdmin(input: {
  bookingId: string;
  fulfillmentStatus: string;
  courierName?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  expectedDelivery?: string;
}): Promise<{ ok: boolean; event?: GatewayEventItem; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { ok: false, error: 'Not signed in.' };
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/youpi/orders/fulfillment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      event?: GatewayEventItem;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      event: data.event,
      error: data.error,
    };
  } catch {
    return { ok: false, error: 'Network error updating fulfillment.' };
  }
}

export async function pushGatewaySyncEvent(
  event: string,
  data: Record<string, unknown>
): Promise<{ synced: boolean; configured: boolean; message: string; deliveryId?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { synced: false, configured: false, message: 'Not signed in.' };
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/gateway/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ event, data }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      synced?: boolean;
      configured?: boolean;
      message?: string;
      deliveryId?: string;
    };
    return {
      synced: Boolean(res.ok && json.synced),
      configured: Boolean(json.configured),
      message: typeof json.message === 'string' ? json.message : 'Sync completed.',
      deliveryId: typeof json.deliveryId === 'string' ? json.deliveryId : undefined,
    };
  } catch {
    return { synced: false, configured: false, message: 'Network error during sync.' };
  }
}

export interface BookAppointmentInput {
  doctor: DoctorPublic;
  clinic: ClinicInfo | null;
  consultationMode: ConsultationMode;
  onlineCallType?: OnlineCallType;
  patientId: string;
  patientName: string;
  patientEmail: string;
  patientMobile: string;
  whatsappNumber: string;
  messageConsent: boolean;
  patientAge: number;
  patientHeightCm?: number;
  patientWeightKg?: number;
  patientBmi?: number;
  patientGender: 'Female' | 'Male' | 'Other';
  visitType?: 'new' | 'follow_up';
  symptomDuration?: string;
  symptoms: string;
  medicalHistory: string;
  date: string;
  slot: string;
  consentGiven: boolean;
  paymentQuote: PaymentQuote;
}

export async function bookAppointmentAtomic(input: BookAppointmentInput): Promise<Appointment> {
  const quote = input.paymentQuote;
  const bookingId = quote.bookingId;
  const appointmentId = bookingId;
  const lockId = buildLockId(input.doctor.doctorId, input.date, input.slot);
  const expectedAmtPaise = Math.max(1, Math.round(Number(quote.amountPaise) || 0));
  const amountLockId = quote.amountLockId || `amt_${expectedAmtPaise}`;
  const lockRef = doc(db, 'slot_locks', lockId);
  const amountLockRef = doc(db, 'amount_locks', amountLockId);
  const aptRef = doc(db, 'appointments', appointmentId);
  const cleanWhatsapp = input.whatsappNumber.replace(/\D/g, '').slice(-10);

  if (cleanWhatsapp.length !== 10) {
    throw new Error('Please enter a valid 10-digit WhatsApp number.');
  }
  if (!input.messageConsent) {
    throw new Error('Please agree to receive booking updates on email and WhatsApp.');
  }

  const withTimeout = <T,>(promise: Promise<T>, ms: number, msg: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(msg)), ms);
      promise.then(
        (val) => {
          window.clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          window.clearTimeout(timer);
          reject(err);
        }
      );
    });

  try {
    return await withTimeout(
      runTransaction(db, async (tx) => {
        // Sequential reads inside transaction for maximum compatibility across Firestore editions
        const existingApt = await tx.get(aptRef);
        if (existingApt.exists()) {
          const aptData = existingApt.data() as Appointment;
          if (aptData.patientId === input.patientId) {
            return aptData;
          }
          throw new Error(
            'This booking ID has already been submitted. Please go back and request a new payment amount.'
          );
        }

        const existingLock = await tx.get(lockRef);
        if (existingLock.exists()) {
          throw new Error('This slot has just been booked. Please pick another time.');
        }

        const existingAmountLock = await tx.get(amountLockRef);
        if (existingAmountLock.exists()) {
          const amtData = existingAmountLock.data() as AmountLock;
          const exp = amtData.expiresAt as { toMillis?: () => number } | undefined;
          const expMs = exp && typeof exp.toMillis === 'function' ? exp.toMillis() : 0;
          if (amtData.bookingId !== bookingId && expMs > Date.now()) {
            throw new Error(
              'Another booking just claimed this exact payable amount. Please go back and continue to payment again to get a new unique discount.'
            );
          }
        }

        const now = serverTimestamp();
        const nowMs = Date.now();
        const minExpMs = nowMs + 60 * 1000;
        const maxExpMs = nowMs + AMOUNT_LOCK_HOURS * 60 * 60 * 1000;
        const serverExpMs = Number(quote.expiresAtMs);
        const targetExpMs =
          Number.isFinite(serverExpMs) && serverExpMs > minExpMs
            ? Math.min(serverExpMs, maxExpMs)
            : maxExpMs;
        const expiresAt = Timestamp.fromMillis(targetExpMs);

        const safeDiscountPaise = Math.max(
          1,
          Math.min(99, Math.round(Number(quote.discountPaise ?? quote.uniquePaise) || 1))
        );
        const safeDiscountAmount = Number((safeDiscountPaise / 100).toFixed(2));
        const safeAmountPaise = Math.max(
          1,
          Math.min(10000099, Math.round(Number(quote.amountPaise) || 0))
        );
        const safeRoundedRupees = Math.max(
          0,
          Math.min(100000, Math.floor(safeAmountPaise / 100))
        );
        const safeUniquePaise = safeDiscountPaise;
        const safeConsultationFee = Math.max(
          0,
          Math.min(50000, Number(quote.consultationFee) || 0)
        );
        const safePlatformFeePct = Math.max(
          0,
          Math.min(50, Number(quote.platformFeePct) || 0)
        );
        const safePlatformFee = Math.max(0, Math.min(25000, Number(quote.platformFee) || 0));
        const safeRoundUpDiff = 0;
        const safeMatchingAmount = safeDiscountAmount;
        const safeTotalPayable = Math.max(
          0,
          Math.min(100000, Number((safeAmountPaise / 100).toFixed(2)))
        );

        tx.set(lockRef, {
          doctorId: input.doctor.doctorId,
          date: input.date,
          slot: input.slot.trim().slice(0, 30),
          active: true,
          createdAt: now,
        });

        tx.set(amountLockRef, {
          roundedRupees: safeRoundedRupees,
          paise: safeAmountPaise % 100,
          amountPaise: safeAmountPaise,
          discountPaise: safeDiscountPaise,
          discountAmount: safeDiscountAmount,
          bookingId,
          expiresAt,
          createdAt: now,
        });

        const isClinic =
          (input.consultationMode === 'clinic' || input.consultationMode === 'panchkarma') &&
          Boolean(input.clinic);
        const record: Record<string, unknown> = {
          appointmentId,
          bookingId,
          lockId,
          amountLockId: amountLockId.slice(0, 64),
          doctorId: input.doctor.doctorId,
          doctorName: input.doctor.name.trim().slice(0, 120),
          doctorSlug: input.doctor.slug,
          consultationMode: input.consultationMode,
          ...(input.consultationMode === 'online' && input.onlineCallType
            ? { onlineCallType: input.onlineCallType }
            : {}),
          clinicName: isClinic ? input.clinic!.name.trim().slice(0, 160) : '',
          clinicAddress: isClinic ? input.clinic!.address.trim().slice(0, 300) : '',
          clinicPhone: isClinic ? (input.clinic!.phone || '').trim().slice(0, 40) : '',
          patientId: input.patientId,
          patientName: input.patientName.trim().slice(0, 120),
          patientEmail: input.patientEmail.trim().toLowerCase().slice(0, 200),
          patientMobile: (input.patientMobile || cleanWhatsapp).trim().slice(0, 25),
          whatsappNumber: cleanWhatsapp,
          messageConsent: true,
          patientAge: Math.max(0, Math.min(120, Math.round(input.patientAge))),
          patientGender: input.patientGender,
          visitType: input.visitType === 'follow_up' ? 'follow_up' : 'new',
          symptomDuration: (input.symptomDuration || '').trim().slice(0, 120),
          symptoms: input.symptoms.trim().slice(0, 1000),
          medicalHistory: input.medicalHistory.trim().slice(0, 1000),
          consentGiven: true,
          date: input.date,
          slot: input.slot.trim().slice(0, 30),
          status: 'payment_pending' as AppointmentStatus,
          consultationLink: '',
          paymentStatus: 'pending',
          consultationFee: safeConsultationFee,
          platformFeePct: safePlatformFeePct,
          platformFee: safePlatformFee,
          roundUpDiff: safeRoundUpDiff,
          discountPaise: safeDiscountPaise,
          discountAmount: safeDiscountAmount,
          uniquePaise: safeUniquePaise,
          matchingAmount: safeMatchingAmount,
          totalPayable: safeTotalPayable,
          amountPaise: safeAmountPaise,
          paymentSubmittedAt: now,
          verificationEmailStatus: 'not_sent',
          rejectionEmailStatus: 'not_sent',
          payoutStatus: 'unpaid',
          payoutAmount: safeConsultationFee,
          payoutReference: '',
          payoutDate: '',
          createdAt: now,
          updatedAt: now,
        };
        if (
          input.patientHeightCm !== undefined &&
          Number.isFinite(input.patientHeightCm) &&
          input.patientHeightCm > 0
        ) {
          record.patientHeightCm = Math.max(
            0,
            Math.min(300, Math.round(input.patientHeightCm * 10) / 10)
          );
        }
        if (
          input.patientWeightKg !== undefined &&
          Number.isFinite(input.patientWeightKg) &&
          input.patientWeightKg > 0
        ) {
          record.patientWeightKg = Math.max(
            0,
            Math.min(400, Math.round(input.patientWeightKg * 10) / 10)
          );
        }
        if (
          input.patientBmi !== undefined &&
          Number.isFinite(input.patientBmi) &&
          input.patientBmi > 0
        ) {
          record.patientBmi = Math.max(0, Math.min(150, Math.round(input.patientBmi * 10) / 10));
        }
        tx.set(aptRef, record);
        return record as unknown as Appointment;
      }),
      20000,
      'Submitting your booking timed out. Please check your internet connection and tap "Pay Now" again.'
    ).then(async (apt) => {
      // Best-effort sync of patient WhatsApp number into their user profile
      try {
        await updateDoc(doc(db, 'users', input.patientId), {
          mobile: cleanWhatsapp,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal — appointment already carries the validated WhatsApp number
      }
      return apt;
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('just been booked') ||
        err.message.includes('exact paise amount') ||
        err.message.includes('exact payable amount') ||
        err.message.includes('already been submitted') ||
        err.message.includes('timed out'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `appointments/${appointmentId}`);
  }
}

// -----------------------------------------------------------------------------
// Admin Payments Console: List, Verify, Reject, Resend Email & Doctor Payouts
// -----------------------------------------------------------------------------
export async function listAllAppointmentsForAdmin(): Promise<Appointment[]> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = 'appointments';
  try {
    const q = query(collection(db, path), limit(250));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Appointment)
      .sort((a, b) => {
        const getMs = (x: Appointment) => {
          const raw = (x.paymentSubmittedAt || x.createdAt) as
            | { toMillis?: () => number; seconds?: number }
            | undefined;
          if (raw && typeof raw.toMillis === 'function') return raw.toMillis();
          if (raw && typeof raw.seconds === 'number') return raw.seconds * 1000;
          return 0;
        };
        return getMs(b) - getMs(a);
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function sendAdminPaymentEmail(
  type: 'verified' | 'rejected',
  apt: Appointment,
  meetingLink = '',
  rejectionReason = ''
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return { sent: false, configured: true, message: 'Admin session expired. Please sign in again.' };
  }
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/admin/send-payment-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        type,
        patientEmail: apt.patientEmail || '',
        patientName: apt.patientName,
        bookingId: apt.bookingId || apt.appointmentId,
        doctorName: apt.doctorName,
        date: apt.date,
        slot: apt.slot,
        consultationMode: apt.consultationMode || 'online',
        clinicName: apt.clinicName || '',
        clinicAddress: apt.clinicAddress || '',
        meetingLink,
        totalPayable: apt.totalPayable,
        rejectionReason,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      sent?: boolean;
      configured?: boolean;
      message?: string;
    };
    return {
      sent: Boolean(res.ok && data.sent),
      configured: data.configured !== false,
      message: data.message || (res.ok ? 'Email processed.' : 'Email failed to send.'),
    };
  } catch {
    return {
      sent: false,
      configured: true,
      message: 'Network error while sending email.',
    };
  }
}

export async function adminVerifyAppointmentPayment(
  apt: Appointment,
  meetingLink: string
): Promise<{
  updated: Appointment;
  emailResult: { sent: boolean; configured: boolean; message: string };
}> {
  const path = `appointments/${apt.appointmentId}`;
  const cleanLink = meetingLink.trim().slice(0, 400);
  const payoutAmount = Number(apt.consultationFee ?? 0);
  try {
    await updateDoc(doc(db, 'appointments', apt.appointmentId), {
      status: 'confirmed',
      paymentStatus: 'verified',
      consultationLink: cleanLink,
      paymentVerifiedAt: serverTimestamp(),
      payoutAmount,
      payoutStatus: apt.payoutStatus || 'unpaid',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const nextApt: Appointment = {
    ...apt,
    status: 'confirmed',
    paymentStatus: 'verified',
    consultationLink: cleanLink,
    payoutAmount,
    payoutStatus: apt.payoutStatus || 'unpaid',
  };
  const emailResult = await sendAdminPaymentEmail('verified', nextApt, cleanLink);
  await updateDoc(doc(db, 'appointments', apt.appointmentId), {
    verificationEmailStatus: emailResult.sent ? 'sent' : 'failed',
    verificationEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
    updatedAt: serverTimestamp(),
  }).catch(() => undefined);

  return {
    updated: {
      ...nextApt,
      verificationEmailStatus: emailResult.sent ? 'sent' : 'failed',
      verificationEmailError: emailResult.sent ? '' : emailResult.message,
    },
    emailResult,
  };
}

export async function adminRejectAppointmentPayment(
  apt: Appointment,
  reason = ''
): Promise<{
  updated: Appointment;
  emailResult: { sent: boolean; configured: boolean; message: string };
}> {
  const path = `appointments/${apt.appointmentId}`;
  const cleanReason = reason.trim().slice(0, 400);
  try {
    await updateDoc(doc(db, 'appointments', apt.appointmentId), {
      status: 'cancelled',
      paymentStatus: 'rejected',
      paymentRejectedAt: serverTimestamp(),
      paymentRejectionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
    if (apt.amountLockId) {
      await deleteDoc(doc(db, 'amount_locks', apt.amountLockId)).catch(() => undefined);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const nextApt: Appointment = {
    ...apt,
    status: 'cancelled',
    paymentStatus: 'rejected',
    paymentRejectionReason: cleanReason,
  };
  const emailResult = await sendAdminPaymentEmail('rejected', nextApt, '', cleanReason);
  await updateDoc(doc(db, 'appointments', apt.appointmentId), {
    rejectionEmailStatus: emailResult.sent ? 'sent' : 'failed',
    rejectionEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
    updatedAt: serverTimestamp(),
  }).catch(() => undefined);

  return {
    updated: {
      ...nextApt,
      rejectionEmailStatus: emailResult.sent ? 'sent' : 'failed',
      rejectionEmailError: emailResult.sent ? '' : emailResult.message,
    },
    emailResult,
  };
}

export async function adminResendPaymentEmail(
  apt: Appointment,
  type: 'verified' | 'rejected'
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const emailResult = await sendAdminPaymentEmail(
    type,
    apt,
    apt.consultationLink || '',
    apt.paymentRejectionReason || ''
  );
  await updateDoc(doc(db, 'appointments', apt.appointmentId), {
    ...(type === 'verified'
      ? {
          verificationEmailStatus: emailResult.sent ? 'sent' : 'failed',
          verificationEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
        }
      : {
          rejectionEmailStatus: emailResult.sent ? 'sent' : 'failed',
          rejectionEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
        }),
    updatedAt: serverTimestamp(),
  }).catch(() => undefined);
  return emailResult;
}

export async function adminUpdateDoctorPayout(
  appointmentId: string,
  updates: {
    payoutStatus: PayoutStatus;
    payoutAmount?: number;
    payoutReference: string;
    payoutDate: string;
  }
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      payoutStatus: updates.payoutStatus,
      ...(updates.payoutAmount !== undefined
        ? { payoutAmount: Math.max(0, Math.min(50000, Number(updates.payoutAmount) || 0)) }
        : {}),
      payoutReference: updates.payoutReference.trim().slice(0, 120),
      payoutDate: updates.payoutDate.trim().slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listPatientAppointments(patientId: string): Promise<Appointment[]> {
  const path = 'appointments';
  try {
    const q = query(
      collection(db, path),
      where('patientId', '==', patientId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Appointment)
      .sort((a, b) => `${b.date} ${b.slot}`.localeCompare(`${a.date} ${a.slot}`));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listDoctorAppointments(doctorId: string): Promise<Appointment[]> {
  const path = 'appointments';
  try {
    const q = query(
      collection(db, path),
      where('doctorId', '==', doctorId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Appointment)
      .sort((a, b) => `${a.date} ${a.slot}`.localeCompare(`${b.date} ${b.slot}`));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateAppointmentByDoctor(
  appointmentId: string,
  updates: { status?: AppointmentStatus; consultationLink?: string }
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.status !== undefined) data.status = updates.status;
    if (updates.consultationLink !== undefined) {
      data.consultationLink = updates.consultationLink.trim().slice(0, 400);
    }
    await updateDoc(doc(db, 'appointments', appointmentId), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cancelAppointmentByPatient(appointmentId: string): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Prescriptions & Consultation Drafts
// -----------------------------------------------------------------------------
export async function listDoctorPrescriptions(doctorId: string): Promise<Prescription[]> {
  const path = 'prescriptions';
  try {
    const q = query(
      collection(db, path),
      where('doctorId', '==', doctorId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Prescription)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getPrescriptionByIdForViewer(
  prescriptionId: string
): Promise<{ prescription: Prescription | null; denied: boolean }> {
  const cleanId = prescriptionId.trim();
  if (!/^[a-zA-Z0-9_-]{3,160}$/.test(cleanId)) {
    return { prescription: null, denied: false };
  }
  try {
    const snap = await getDoc(doc(db, 'prescriptions', cleanId));
    return {
      prescription: snap.exists() ? (snap.data() as Prescription) : null,
      denied: false,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'permission-denied') {
      return { prescription: null, denied: true };
    }
    throw err;
  }
}

export async function listPatientApprovedPrescriptions(patientId: string): Promise<Prescription[]> {
  const path = 'prescriptions';
  try {
    const q = query(
      collection(db, path),
      where('patientId', '==', patientId),
      where('status', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Prescription)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function savePrescriptionRecord(payload: {
  existingId?: string;
  appointment: Appointment;
  doctor: DoctorPublic;
  notes: string;
  diagnosis: string;
  medicines: MedicineItem[];
  dietAdvice: string;
  lifestyleAdvice: string;
  aiDraftUsed: boolean;
  prakriti?: string;
  agni?: string;
  kostha?: string;
  selectedAcharya?: string;
  medicosData?: string;
  followUpDays?: number;
  followUpDuration?: string;
  status: 'draft' | 'approved';
}): Promise<Prescription> {
  const prescriptionId = payload.existingId || makeId('rx');
  const rxRef = doc(db, 'prescriptions', prescriptionId);
  const path = `prescriptions/${prescriptionId}`;

  const cleanMeds = payload.medicines
    .filter((m) => m.name.trim())
    .slice(0, 20)
    .map((m) => ({
      name: m.name.trim().slice(0, 120),
      dose: m.dose.trim().slice(0, 80),
      timing: m.timing.trim().slice(0, 80),
      duration: m.duration.trim().slice(0, 80),
    }));

  const safeMedicosFields: Record<string, string> = {};
  if (typeof payload.prakriti === 'string' && payload.prakriti.trim()) {
    safeMedicosFields.prakriti = payload.prakriti.trim().slice(0, 120);
  }
  if (typeof payload.agni === 'string' && payload.agni.trim()) {
    safeMedicosFields.agni = payload.agni.trim().slice(0, 80);
  }
  if (typeof payload.kostha === 'string' && payload.kostha.trim()) {
    safeMedicosFields.kostha = payload.kostha.trim().slice(0, 80);
  }
  if (typeof payload.selectedAcharya === 'string' && payload.selectedAcharya.trim()) {
    safeMedicosFields.selectedAcharya = payload.selectedAcharya.trim().slice(0, 60);
  }
  if (typeof payload.medicosData === 'string' && payload.medicosData.length > 0 && payload.medicosData.length <= 120000) {
    safeMedicosFields.medicosData = payload.medicosData;
  }

  const followUpFields: Record<string, number | string> = {};
  if (typeof payload.followUpDays === 'number' && Number.isFinite(payload.followUpDays) && payload.followUpDays >= 0) {
    followUpFields.followUpDays = Math.min(365, Math.round(payload.followUpDays));
  }
  if (typeof payload.followUpDuration === 'string' && payload.followUpDuration.trim()) {
    followUpFields.followUpDuration = payload.followUpDuration.trim().slice(0, 60);
  }

  try {
    if (payload.existingId) {
      await updateDoc(rxRef, {
        notes: payload.notes.trim().slice(0, 2500),
        diagnosis: payload.diagnosis.trim().slice(0, 400),
        medicines: cleanMeds,
        dietAdvice: payload.dietAdvice.trim().slice(0, 1500),
        lifestyleAdvice: payload.lifestyleAdvice.trim().slice(0, 1500),
        aiDraftUsed: payload.aiDraftUsed,
        ...safeMedicosFields,
        ...followUpFields,
        status: payload.status,
        clinicName: (payload.appointment.clinicName || payload.doctor.clinics[0]?.name || '').slice(0, 160),
        clinicAddress: (payload.appointment.clinicAddress || payload.doctor.clinics[0]?.address || '').slice(0, 300),
        clinicPhone: (payload.appointment.clinicPhone || payload.doctor.clinics[0]?.phone || '').trim().slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      if (payload.status === 'approved') {
        await updateAppointmentByDoctor(payload.appointment.appointmentId, { status: 'done' });
      }
      const updatedSnap = await getDoc(rxRef);
      return updatedSnap.data() as Prescription;
    }

    const record = {
      prescriptionId,
      appointmentId: payload.appointment.appointmentId,
      doctorId: payload.doctor.doctorId,
      doctorName: payload.doctor.name,
      doctorDegree: payload.doctor.degree,
      doctorRegNumber: payload.doctor.registrationNumber,
      doctorStateCouncil: payload.doctor.stateCouncil,
      clinicName: (payload.appointment.clinicName || payload.doctor.clinics[0]?.name || '').slice(0, 160),
      clinicAddress: (payload.appointment.clinicAddress || payload.doctor.clinics[0]?.address || '').slice(0, 300),
      clinicPhone: (payload.appointment.clinicPhone || payload.doctor.clinics[0]?.phone || '').trim().slice(0, 40),
      patientId: payload.appointment.patientId,
      patientName: payload.appointment.patientName,
      patientAge: payload.appointment.patientAge,
      patientGender: payload.appointment.patientGender,
      date: payload.appointment.date,
      notes: payload.notes.trim().slice(0, 2500),
      diagnosis: payload.diagnosis.trim().slice(0, 400),
      medicines: cleanMeds,
      dietAdvice: payload.dietAdvice.trim().slice(0, 1500),
      lifestyleAdvice: payload.lifestyleAdvice.trim().slice(0, 1500),
      aiDraftUsed: payload.aiDraftUsed,
      ...safeMedicosFields,
      ...followUpFields,
      status: payload.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(rxRef, record);
    if (payload.status === 'approved') {
      await updateAppointmentByDoctor(payload.appointment.appointmentId, { status: 'done' });
    }
    return record as Prescription;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updatePrescriptionFollowUp(
  prescriptionId: string,
  followUpDays: number,
  followUpDuration: string
): Promise<void> {
  const path = `prescriptions/${prescriptionId}`;
  try {
    const cleanDays = Math.max(0, Math.min(365, Math.round(Number(followUpDays) || 0)));
    await updateDoc(doc(db, 'prescriptions', prescriptionId), {
      followUpDays: cleanDays,
      followUpDuration: followUpDuration.trim().slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function requestAiSuggestion(input: {
  patientAge?: number | string;
  patientGender?: string;
  symptoms?: string;
  medicalHistory?: string;
  doctorNotes?: string;
}): Promise<AiSuggestionDraft> {
  const res = await fetch('/api/ai-suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Could not load sample AI suggestion.');
  }
  return (await res.json()) as AiSuggestionDraft;
}

export async function triggerPrescriptionEmail(
  patientEmail: string,
  prescription: Prescription,
  patientMessage = ''
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  try {
    const res = await fetch('/api/send-prescription-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientEmail,
        prescriptionId: prescription.prescriptionId,
        patientName: prescription.patientName,
        patientAge: prescription.patientAge,
        patientGender: prescription.patientGender,
        doctorName: prescription.doctorName,
        doctorDegree: prescription.doctorDegree,
        doctorRegNumber: prescription.doctorRegNumber,
        doctorStateCouncil: prescription.doctorStateCouncil || '',
        clinicName: prescription.clinicName || '',
        clinicAddress: prescription.clinicAddress || '',
        clinicPhone: prescription.clinicPhone || '',
        date: prescription.date,
        diagnosis: prescription.diagnosis,
        notes: prescription.notes || '',
        medicines: prescription.medicines,
        dietAdvice: prescription.dietAdvice || '',
        lifestyleAdvice: prescription.lifestyleAdvice || '',
        patientMessage: patientMessage.trim().slice(0, 1000),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      sent?: boolean;
      configured?: boolean;
      message?: string;
    };
    return {
      sent: Boolean(res.ok && data.sent),
      configured: data.configured !== false,
      message: data.message || (res.ok ? 'Prescription email processed.' : 'Unable to send email.'),
    };
  } catch {
    return {
      sent: false,
      configured: true,
      message: 'Network error while sending prescription email.',
    };
  }
}

// -----------------------------------------------------------------------------
// Doctor Clinic Inventory, Stock Movements & Billing Slips
// -----------------------------------------------------------------------------
export async function listDoctorInventoryItems(doctorId: string): Promise<InventoryItem[]> {
  const path = `doctors/${doctorId}/inventory_items`;
  try {
    const q = query(
      collection(db, 'doctors', doctorId, 'inventory_items'),
      where('doctorId', '==', doctorId),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as InventoryItem)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listDoctorInventoryMovements(doctorId: string): Promise<InventoryMovement[]> {
  const path = `doctors/${doctorId}/inventory_movements`;
  try {
    const q = query(
      collection(db, 'doctors', doctorId, 'inventory_movements'),
      where('doctorId', '==', doctorId),
      limit(400)
    );
    const snap = await getDocs(q);
    const toMs = (x: InventoryMovement) => {
      const r = x.createdAt as { toMillis?: () => number; seconds?: number } | undefined;
      if (r && typeof r.toMillis === 'function') return r.toMillis();
      if (r && typeof r.seconds === 'number') return r.seconds * 1000;
      return 0;
    };
    return snap.docs
      .map((d) => d.data() as InventoryMovement)
      .sort((a, b) => toMs(b) - toMs(a) || b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listDoctorInventorySlips(doctorId: string): Promise<InventorySlip[]> {
  const path = `doctors/${doctorId}/inventory_slips`;
  try {
    const q = query(
      collection(db, 'doctors', doctorId, 'inventory_slips'),
      where('doctorId', '==', doctorId),
      limit(300)
    );
    const snap = await getDocs(q);
    const toMs = (x: InventorySlip) => {
      const r = x.createdAt as { toMillis?: () => number; seconds?: number } | undefined;
      if (r && typeof r.toMillis === 'function') return r.toMillis();
      if (r && typeof r.seconds === 'number') return r.seconds * 1000;
      return 0;
    };
    return snap.docs
      .map((d) => d.data() as InventorySlip)
      .sort((a, b) => toMs(b) - toMs(a) || b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface SaveInventoryItemInput {
  itemId?: string;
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
}

export async function saveDoctorInventoryItem(
  doctorId: string,
  input: SaveInventoryItemInput
): Promise<InventoryItem> {
  const isNew = !input.itemId;
  const itemId = input.itemId || makeId('inv');
  const itemRef = doc(db, 'doctors', doctorId, 'inventory_items', itemId);
  const path = `doctors/${doctorId}/inventory_items/${itemId}`;
  const cleanQty = Math.max(0, Math.min(1000000, Number(input.quantity) || 0));
  const cleanPurchase = Math.max(0, Math.min(1000000, Math.round((Number(input.purchasePrice) || 0) * 100) / 100));
  const cleanSelling = Math.max(0, Math.min(1000000, Math.round((Number(input.sellingPrice) || 0) * 100) / 100));
  const cleanReorder = Math.max(0, Math.min(100000, Number(input.reorderLevel) || 0));
  const cleanGst = Math.max(0, Math.min(28, Number(input.gstPct) || 0));
  const cleanExpiry =
    input.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(input.expiryDate.trim())
      ? input.expiryDate.trim()
      : '';
  const cleanTags = (input.tags || [])
    .map((t) => t.trim().slice(0, 24))
    .filter(Boolean)
    .slice(0, 6);

  try {
    if (isNew) {
      const batch = writeBatch(db);
      const record = {
        itemId,
        doctorId,
        name: input.name.trim().slice(0, 140),
        sku: (input.sku || '').trim().slice(0, 60),
        category: (input.category || 'Other').trim().slice(0, 60),
        unit: (input.unit || 'Bottle').trim().slice(0, 30),
        quantity: cleanQty,
        reorderLevel: cleanReorder,
        purchasePrice: cleanPurchase,
        sellingPrice: cleanSelling,
        gstPct: cleanGst,
        expiryDate: cleanExpiry,
        batchNumber: (input.batchNumber || '').trim().slice(0, 60),
        supplier: (input.supplier || '').trim().slice(0, 120),
        rackLocation: (input.rackLocation || '').trim().slice(0, 60),
        tags: cleanTags,
        notes: (input.notes || '').trim().slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(itemRef, record);

      if (cleanQty > 0) {
        const movementId = makeId('mov');
        const movRef = doc(db, 'doctors', doctorId, 'inventory_movements', movementId);
        batch.set(movRef, {
          movementId,
          doctorId,
          itemId,
          itemName: record.name,
          type: 'stock_in' as InventoryMovementType,
          quantity: cleanQty,
          previousQty: 0,
          newQty: cleanQty,
          unitCost: cleanPurchase,
          totalValue: Math.round(cleanQty * cleanPurchase * 100) / 100,
          reason: 'Opening stock',
          slipId: '',
          slipNumber: '',
          date: getTodayIso(),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return record as InventoryItem;
    }

    const existingSnap = await getDoc(itemRef);
    if (!existingSnap.exists()) {
      throw new Error('Inventory item not found.');
    }
    const prev = existingSnap.data() as InventoryItem;
    const diff = cleanQty - (Number(prev.quantity) || 0);
    const batch = writeBatch(db);
    const updates = {
      name: input.name.trim().slice(0, 140),
      sku: (input.sku || '').trim().slice(0, 60),
      category: (input.category || 'Other').trim().slice(0, 60),
      unit: (input.unit || 'Bottle').trim().slice(0, 30),
      quantity: cleanQty,
      reorderLevel: cleanReorder,
      purchasePrice: cleanPurchase,
      sellingPrice: cleanSelling,
      gstPct: cleanGst,
      expiryDate: cleanExpiry,
      batchNumber: (input.batchNumber || '').trim().slice(0, 60),
      supplier: (input.supplier || '').trim().slice(0, 120),
      rackLocation: (input.rackLocation || '').trim().slice(0, 60),
      tags: cleanTags,
      notes: (input.notes || '').trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    };
    batch.update(itemRef, updates);

    if (diff !== 0) {
      const movementId = makeId('mov');
      const movRef = doc(db, 'doctors', doctorId, 'inventory_movements', movementId);
      const absQty = Math.abs(diff);
      const unitCost = diff > 0 ? cleanPurchase : cleanSelling;
      batch.set(movRef, {
        movementId,
        doctorId,
        itemId,
        itemName: updates.name,
        type: (diff > 0 ? 'stock_in' : 'stock_out') as InventoryMovementType,
        quantity: absQty,
        previousQty: Number(prev.quantity) || 0,
        newQty: cleanQty,
        unitCost,
        totalValue: Math.round(absQty * unitCost * 100) / 100,
        reason: 'Manual edit adjustment',
        slipId: '',
        slipNumber: '',
        date: getTodayIso(),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { ...prev, ...updates } as InventoryItem;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteDoctorInventoryItem(
  doctorId: string,
  itemId: string
): Promise<void> {
  const path = `doctors/${doctorId}/inventory_items/${itemId}`;
  try {
    await deleteDoc(doc(db, 'doctors', doctorId, 'inventory_items', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adjustDoctorInventoryStock(
  doctorId: string,
  input: {
    itemId: string;
    type: InventoryMovementType;
    quantity: number;
    unitCost?: number;
    reason: string;
    date?: string;
  }
): Promise<{ item: InventoryItem; movement: InventoryMovement }> {
  const qty = Number(input.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }
  const itemRef = doc(db, 'doctors', doctorId, 'inventory_items', input.itemId);
  const path = `doctors/${doctorId}/inventory_items/${input.itemId}`;
  const movementId = makeId('mov');
  const movRef = doc(db, 'doctors', doctorId, 'inventory_movements', movementId);
  const cleanDate =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayIso();

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      if (!snap.exists()) {
        throw new Error('Inventory item not found.');
      }
      const prev = snap.data() as InventoryItem;
      const previousQty = Number(prev.quantity) || 0;
      const newQty = input.type === 'stock_in' ? previousQty + qty : previousQty - qty;
      if (newQty < 0) {
        throw new Error(`Not enough stock. Available: ${previousQty} ${prev.unit}.`);
      }
      const unitCost =
        input.unitCost !== undefined && Number.isFinite(input.unitCost) && input.unitCost >= 0
          ? Math.round(input.unitCost * 100) / 100
          : input.type === 'stock_in'
            ? prev.purchasePrice
            : prev.sellingPrice;

      tx.update(itemRef, {
        quantity: newQty,
        updatedAt: serverTimestamp(),
      });

      const movement = {
        movementId,
        doctorId,
        itemId: prev.itemId,
        itemName: prev.name,
        type: input.type,
        quantity: qty,
        previousQty,
        newQty,
        unitCost,
        totalValue: Math.round(qty * unitCost * 100) / 100,
        reason: (input.reason || (input.type === 'stock_in' ? 'Restock' : 'Dispensed')).trim().slice(0, 200),
        slipId: '',
        slipNumber: '',
        date: cleanDate,
        createdAt: serverTimestamp(),
      };
      tx.set(movRef, movement);

      return {
        item: { ...prev, quantity: newQty },
        movement: movement as InventoryMovement,
      };
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Not enough stock') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createDoctorInventorySlip(
  doctor: DoctorPublic,
  input: {
    patientName: string;
    patientPhone: string;
    paymentMode: SlipPaymentMode;
    discountAmount: number;
    notes: string;
    date?: string;
    lines: Array<{
      itemId: string;
      qty: number;
      unitPrice: number;
      gstPct: number;
    }>;
  }
): Promise<InventorySlip> {
  if (!input.lines.length) {
    throw new Error('Add at least one item to generate a bill.');
  }
  const doctorId = doctor.doctorId;
  const slipId = makeId('slip');
  const cleanDate =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayIso();
  const compactDate = cleanDate.replace(/-/g, '').slice(2);
  const slipNumber = `INV-${compactDate}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const slipRef = doc(db, 'doctors', doctorId, 'inventory_slips', slipId);
  const path = `doctors/${doctorId}/inventory_slips/${slipId}`;
  const clinic = doctor.clinics[0];

  try {
    return await runTransaction(db, async (tx) => {
      // Read all items sequentially first inside transaction
      const snapshots: Array<{ ref: ReturnType<typeof doc>; item: InventoryItem; line: (typeof input.lines)[number] }> = [];
      for (const line of input.lines.slice(0, 30)) {
        const qty = Number(line.qty);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error('All billed item quantities must be greater than zero.');
        }
        const ref = doc(db, 'doctors', doctorId, 'inventory_items', line.itemId);
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new Error('One of the selected items no longer exists.');
        }
        const item = snap.data() as InventoryItem;
        if ((Number(item.quantity) || 0) < qty) {
          throw new Error(`Insufficient stock for "${item.name}". Available: ${item.quantity} ${item.unit}.`);
        }
        snapshots.push({ ref, item, line });
      }

      const builtItems: InventorySlipLineItem[] = [];
      let subtotal = 0;
      let taxAmount = 0;

      for (const { ref, item, line } of snapshots) {
        const qty = Number(line.qty);
        const unitPrice = Math.max(0, Math.round((Number(line.unitPrice) || 0) * 100) / 100);
        const gstPct = Math.max(0, Math.min(28, Number(line.gstPct) || 0));
        const lineSubtotal = Math.round(qty * unitPrice * 100) / 100;
        const lineTax = Math.round(lineSubtotal * (gstPct / 100) * 100) / 100;
        const lineTotal = Math.round((lineSubtotal + lineTax) * 100) / 100;

        subtotal += lineSubtotal;
        taxAmount += lineTax;

        builtItems.push({
          itemId: item.itemId,
          name: item.name,
          batchNumber: item.batchNumber || '',
          unit: item.unit,
          qty,
          unitPrice,
          gstPct,
          lineSubtotal,
          lineTax,
          lineTotal,
        });

        const previousQty = Number(item.quantity) || 0;
        const newQty = Math.max(0, Math.round((previousQty - qty) * 1000) / 1000);
        tx.update(ref, {
          quantity: newQty,
          updatedAt: serverTimestamp(),
        });

        const movId = makeId('mov');
        const movRef = doc(db, 'doctors', doctorId, 'inventory_movements', movId);
        tx.set(movRef, {
          movementId: movId,
          doctorId,
          itemId: item.itemId,
          itemName: item.name,
          type: 'stock_out' as InventoryMovementType,
          quantity: qty,
          previousQty,
          newQty,
          unitCost: unitPrice,
          totalValue: lineTotal,
          reason: `Billed (${slipNumber})${input.patientName.trim() ? ` - ${input.patientName.trim()}` : ''}`.slice(0, 200),
          slipId,
          slipNumber,
          date: cleanDate,
          createdAt: serverTimestamp(),
        });
      }

      subtotal = Math.round(subtotal * 100) / 100;
      taxAmount = Math.round(taxAmount * 100) / 100;
      const discountAmount = Math.max(
        0,
        Math.min(subtotal + taxAmount, Math.round((Number(input.discountAmount) || 0) * 100) / 100)
      );
      const grandTotal = Math.max(0, Math.round((subtotal + taxAmount - discountAmount) * 100) / 100);

      const slipRecord = {
        slipId,
        slipNumber,
        doctorId,
        doctorName: doctor.name.trim().slice(0, 120),
        doctorDegree: (doctor.degree || '').trim().slice(0, 120),
        doctorRegNumber: (doctor.registrationNumber || '').trim().slice(0, 80),
        clinicName: (clinic?.name || '').trim().slice(0, 160),
        clinicAddress: (clinic?.address || '').trim().slice(0, 300),
        clinicPhone: (clinic?.phone || '').trim().slice(0, 40),
        patientName: input.patientName.trim().slice(0, 120),
        patientPhone: input.patientPhone.trim().slice(0, 25),
        date: cleanDate,
        paymentMode: input.paymentMode,
        items: builtItems,
        subtotal,
        discountAmount,
        taxAmount,
        grandTotal,
        notes: input.notes.trim().slice(0, 400),
        createdAt: serverTimestamp(),
      };
      tx.set(slipRef, slipRecord);
      return slipRecord as InventorySlip;
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Insufficient stock') ||
        err.message.includes('no longer exists') ||
        err.message.includes('quantities must be greater'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// -----------------------------------------------------------------------------
// Doctor Team Management & Salary Tracking
// -----------------------------------------------------------------------------
export async function listDoctorTeamMembers(doctorId: string): Promise<TeamMember[]> {
  const path = `doctors/${doctorId}/team_members`;
  try {
    const q = query(
      collection(db, 'doctors', doctorId, 'team_members'),
      where('doctorId', '==', doctorId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as TeamMember)
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface SaveTeamMemberInput {
  memberId?: string;
  name: string;
  role: string;
  email?: string;
  phone: string;
  whatsappNumber: string;
  whatsappSameAsPhone?: boolean;
  age?: number;
  gender?: '' | 'Female' | 'Male' | 'Other';
  address?: string;
  joiningDate: string;
  paymentDay: number;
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
  previousEmail?: string;
  doctorWhatsApp?: string;
}

const VALID_TEAM_PERMS: TeamPermission[] = ['inventory', 'patients_rx', 'queue'];

function sanitizeTeamPermissions(perms?: TeamPermission[]): TeamPermission[] {
  if (!Array.isArray(perms)) return [];
  const seen = new Set<TeamPermission>();
  perms.forEach((p) => {
    if (VALID_TEAM_PERMS.includes(p)) seen.add(p);
  });
  return Array.from(seen).slice(0, 3);
}

export async function saveDoctorTeamMember(
  doctorId: string,
  input: SaveTeamMemberInput
): Promise<TeamMember> {
  const isNew = !input.memberId;
  const memberId =
    input.memberId || `tm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `doctors/${doctorId}/team_members/${memberId}`;
  const cleanPhone = input.phone.replace(/\D/g, '').slice(-10) || input.phone.trim().slice(0, 25);
  const cleanWa = input.whatsappSameAsPhone
    ? cleanPhone
    : input.whatsappNumber.replace(/\D/g, '').slice(-10) || cleanPhone;
  const cleanEmail = (input.email || '').trim().toLowerCase().slice(0, 200);
  const prevEmail = (input.previousEmail || '').trim().toLowerCase().slice(0, 200);
  const cleanPerms = sanitizeTeamPermissions(input.permissions);
  const docWa = (input.doctorWhatsApp || '').replace(/\D/g, '').slice(-10);

  try {
    const ref = doc(db, 'doctors', doctorId, 'team_members', memberId);
    const payload: Record<string, unknown> = {
      memberId,
      doctorId,
      name: input.name.trim().slice(0, 120),
      role: input.role.trim().slice(0, 80),
      email: cleanEmail,
      phone: cleanPhone.slice(0, 25),
      whatsappNumber: cleanWa.slice(0, 25),
      whatsappSameAsPhone: Boolean(input.whatsappSameAsPhone),
      gender: input.gender || '',
      address: (input.address || '').trim().slice(0, 400),
      joiningDate: input.joiningDate,
      paymentDay: Math.max(1, Math.min(28, Math.round(Number(input.paymentDay) || 1))),
      salaryInr: Math.max(0, Math.min(10000000, Math.round((Number(input.salaryInr) || 0) * 100) / 100)),
      payoutMethod: (input.payoutMethod || 'bank') as TeamPayoutPreference,
      bankAccountName: (input.bankAccountName || '').trim().slice(0, 120),
      bankName: (input.bankName || '').trim().slice(0, 120),
      bankAccountNumber: (input.bankAccountNumber || '').trim().slice(0, 40),
      bankIfscCode: (input.bankIfscCode || '').trim().toUpperCase().slice(0, 20),
      upiId: (input.upiId || '').trim().slice(0, 100),
      permissions: cleanPerms,
      notes: (input.notes || '').trim().slice(0, 400),
      active: Boolean(input.active),
      updatedAt: serverTimestamp(),
    };
    if (input.age !== undefined && Number.isFinite(input.age) && input.age >= 0 && input.age <= 100) {
      payload.age = Math.round(input.age);
    }

    const batch = writeBatch(db);
    if (isNew) {
      payload.createdAt = serverTimestamp();
      batch.set(ref, payload);
    } else {
      const { memberId: _m, doctorId: _d, ...updateFields } = payload;
      void _m;
      void _d;
      batch.update(ref, updateFields);
    }

    // Remove previous email access record if email changed
    if (prevEmail && prevEmail.includes('@') && prevEmail !== cleanEmail) {
      batch.delete(doc(db, 'doctors', doctorId, 'team_access', prevEmail));
    }

    // Sync lightweight email-keyed team_access lookup doc for staff portal RBAC
    if (cleanEmail && cleanEmail.includes('@')) {
      const accessRef = doc(db, 'doctors', doctorId, 'team_access', cleanEmail);
      if (cleanPerms.length > 0) {
        batch.set(accessRef, {
          doctorId,
          memberId,
          name: input.name.trim().slice(0, 120),
          email: cleanEmail,
          role: input.role.trim().slice(0, 80),
          permissions: cleanPerms,
          active: Boolean(input.active),
          doctorWhatsApp: docWa,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.delete(accessRef);
      }
    }

    await batch.commit();
    return payload as unknown as TeamMember;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteDoctorTeamMember(
  doctorId: string,
  memberId: string,
  email?: string
): Promise<void> {
  const path = `doctors/${doctorId}/team_members/${memberId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'doctors', doctorId, 'team_members', memberId));
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail && cleanEmail.includes('@')) {
      batch.delete(doc(db, 'doctors', doctorId, 'team_access', cleanEmail));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function getTeamAccessForCurrentUser(
  doctorId: string,
  email: string
): Promise<TeamAccessRecord | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return null;
  const path = `doctors/${doctorId}/team_access/${cleanEmail}`;
  try {
    const snap = await getDoc(doc(db, 'doctors', doctorId, 'team_access', cleanEmail));
    if (!snap.exists()) return null;
    return snap.data() as TeamAccessRecord;
  } catch (err) {
    console.warn('[team_access] get failed:', path, err);
    return null;
  }
}

export async function listDoctorTeamPayments(doctorId: string): Promise<TeamPayment[]> {
  const path = `doctors/${doctorId}/team_payments`;
  try {
    const q = query(
      collection(db, 'doctors', doctorId, 'team_payments'),
      where('doctorId', '==', doctorId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as TeamPayment)
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordDoctorTeamPayment(
  doctorId: string,
  input: {
    memberId: string;
    memberName: string;
    monthKey: string;
    amountInr: number;
    paymentDate: string;
    paymentMode: TeamPaymentMode;
    reference?: string;
    notes?: string;
  }
): Promise<TeamPayment> {
  const paymentId = `tp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `doctors/${doctorId}/team_payments/${paymentId}`;
  try {
    const payload = {
      paymentId,
      doctorId,
      memberId: input.memberId,
      memberName: input.memberName.trim().slice(0, 120),
      monthKey: input.monthKey,
      amountInr: Math.max(0.01, Math.min(10000000, Math.round((Number(input.amountInr) || 0) * 100) / 100)),
      paymentDate: input.paymentDate,
      paymentMode: input.paymentMode,
      reference: (input.reference || '').trim().slice(0, 120),
      notes: (input.notes || '').trim().slice(0, 400),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'doctors', doctorId, 'team_payments', paymentId), payload);
    return payload as TeamPayment;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteDoctorTeamPayment(
  doctorId: string,
  paymentId: string
): Promise<void> {
  const path = `doctors/${doctorId}/team_payments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'doctors', doctorId, 'team_payments', paymentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
