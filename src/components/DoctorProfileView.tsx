import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Save,
  Landmark,
  Smartphone,
  Info,
  Lock,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Clock,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Plus,
  X,
  Video,
  Building2,
  Sparkles,
  Edit3,
  MapPin,
  Phone,
  User,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  getDoctorPrivate,
  updateDoctorPayoutDetails,
  updateDoctorScheduleAndClinics,
  updateUserProfileFields,
} from '../lib/firestoreService';
import {
  ALL_DAYS,
  AYURVEEZ_SUPPORT_WHATSAPP,
  buildDoctorChangeRequestWhatsAppUrl,
  DEFAULT_SLOTS,
  DOCTOR_LANGUAGE_OPTIONS,
  getScheduleForMode,
  type ClinicInfo,
  type ConsultationMode,
  type DoctorPrivate,
  type ModeSchedule,
  type PayoutMethod,
  type ScheduleByMode,
} from '../lib/types';

async function compressAvatarToDataUrl(file: File, maxDim = 420, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const DOCTOR_FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'How do consultation fee payouts and settlements work?',
    a: 'Once a patient payment is verified by the Ayurveez Connect admin team and your consultation is completed, your consultation fee is settled to your saved Bank Account or UPI ID. Settlements usually arrive the same day or next day; in some banking cases, it may take up to 3–5 business days.',
  },
  {
    q: 'Why are my name, registration number, phone number, home address, bank details, and clinic details locked?',
    a: 'Once saved, these sensitive fields are locked to protect your verified identity, prescriptions, and payouts. To update any locked field, tap the WhatsApp button to message our admin team on 8271890090 with a prefilled request.',
  },
  {
    q: 'How do I set different timings for Clinic Visits, Online Consultation, and Panchkarma Slots?',
    a: 'In the "Available Slots by Consultation Type" section on this page, tap "Edit", switch between Clinic Visit, Online, and Panchkarma tabs, choose the clinic (if you have multiple), pick your active days and slots, and click "Save Slot Schedule".',
  },
  {
    q: 'How do I send follow-up reminders to patients on WhatsApp?',
    a: 'During consultation, enter the re-consultation duration (e.g., 15 days or 1 month). Then open "Patients & Prescription" from the hamburger menu to see every checked patient, their due date, and tap "WhatsApp Reminder" to send a friendly message including your registered WhatsApp number.',
  },
  {
    q: 'How do I share my personal booking link with patients?',
    a: 'Open the hamburger menu and tap "My link" or view your Dashboard to copy or share your personal /dr/your-name link on WhatsApp, Instagram, or your clinic board.',
  },
  {
    q: 'Why is a patient consultation locked with "Payment pending"?',
    a: 'Bookings remain view-only until the Ayurveez Connect admin verifies the payment against bank records. Once verified, the status updates to Confirmed so you can add a video link, consult, and write a prescription.',
  },
  {
    q: 'How do prescriptions work? Can patients see drafts?',
    a: 'No. Draft prescriptions are strictly private to you and the admin. Only when you approve the prescription does it become visible to the patient for download/print and ready to share via email.',
  },
  {
    q: 'How do I manage clinic medicine stock, expiry dates, and bills?',
    a: 'Open the hamburger menu and tap "Inventory". You can add or edit medicines (including Avaleha, Churna, Vati, etc.) with batch, supplier, GST %, rack location, and expiry dates; record Stock In / Stock Out adjustments; track low stock and expiries; generate black-and-white clinic bills; and download bill images (PNG) or PDFs.',
  },
  {
    q: 'How do I export Inventory & Billing reports to Excel or PDF?',
    a: 'Inside Inventory, open the "Reports" tab. Choose Current Stock, Stock In, Stock Out, or Slips, then tap "Export Excel" or "Export PDF".',
  },
  {
    q: 'What if I prefer a language not listed in the dropdown?',
    a: 'Under Personal & Language Details, tap "Edit", choose "Other" under Preferred Language, type your language name, and click "Save Profile".',
  },
  {
    q: 'How do I update my clinic address, phone, timings, or consultation fee?',
    a: 'Under "My Clinics" on this Profile page, click the edit icon on a saved clinic box to update its timings or add a new clinic. To change a saved clinic’s name, address, or phone number, tap the WhatsApp Admin button (8271890090).',
  },
  {
    q: 'How do I register clinic staff, send appointment letters, and track salaries?',
    a: 'Open the hamburger menu and tap "Team Manage". Register each staff member with their phone/WhatsApp, address, joining date, salary day, and bank/UPI details. Download their clean appointment letter image (with only your doctor & clinic name), share it via your own WhatsApp, and track monthly salary due reminders and payment history.',
  },
];

function serializeSchedules(s: Record<ConsultationMode, ModeSchedule>): string {
  const norm = (m: ModeSchedule) => ({
    d: [...m.availableDays].sort(),
    t: [...m.timeSlots].sort(),
    c: (m.clinicName || '').trim(),
  });
  return JSON.stringify({
    clinic: norm(s.clinic),
    online: norm(s.online),
    panchkarma: norm(s.panchkarma),
  });
}

function serializeClinics(list: ClinicInfo[], fee: string): string {
  return JSON.stringify({
    fee: fee.trim(),
    list: list.map((c) => ({
      n: c.name.trim(),
      a: c.address.trim(),
      t: c.timings.trim(),
      p: (c.phone || '').trim(),
    })),
  });
}

export const DoctorProfileView: React.FC = () => {
  const { user, profile, doctorProfile, refreshProfile } = useAuth();
  const [priv, setPriv] = useState<DoctorPrivate | null>(null);
  const [loadingPriv, setLoadingPriv] = useState(true);
  const [activeSection, setActiveSection] = useState<'personal' | 'clinics' | 'payout' | 'slots'>(
    'personal'
  );

  // Basic Profile (read-only by default, opened via Edit button)
  const [editingProfile, setEditingProfile] = useState(false);
  const [photoURL, setPhotoURL] = useState(
    doctorProfile?.photoURL || profile?.photoURL || user?.photoURL || ''
  );
  const [selectedLangOption, setSelectedLangOption] = useState<string>('English');
  const [customLanguage, setCustomLanguage] = useState<string>('');
  const [bio, setBio] = useState<string>(doctorProfile?.bio || '');
  const [specialization, setSpecialization] = useState<string>(
    doctorProfile?.specialization || ''
  );
  const [profileBaseline, setProfileBaseline] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Payout State
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('bank');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfscCode, setBankIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [showPayoutInfo, setShowPayoutInfo] = useState(false);
  const [payoutBaseline, setPayoutBaseline] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);

  // My Clinics (moved to Profile page — compact horizontal boxes + edit panel)
  const [clinics, setClinics] = useState<ClinicInfo[]>(doctorProfile?.clinics || []);
  const [consultationFee, setConsultationFee] = useState<string>(
    String(doctorProfile?.consultationFee ?? '')
  );
  const [videoConsultationFee, setVideoConsultationFee] = useState<string>(
    String(doctorProfile?.videoConsultationFee ?? doctorProfile?.consultationFee ?? '')
  );
  const [phoneConsultationFee, setPhoneConsultationFee] = useState<string>(
    String(doctorProfile?.phoneConsultationFee ?? doctorProfile?.consultationFee ?? '')
  );
  const [savingFees, setSavingFees] = useState(false);
  const [editingClinicIdx, setEditingClinicIdx] = useState<number | 'new' | null>(null);
  const [clinicDraft, setClinicDraft] = useState<ClinicInfo>({
    name: '',
    address: '',
    timings: '',
    phone: '',
  });
  const [clinicsBaseline, setClinicsBaseline] = useState('');
  const [savingClinics, setSavingClinics] = useState(false);

  // Mode-specific Slot Schedules (horizontal summary box by default + Edit button)
  const [editingSlots, setEditingSlots] = useState(false);
  const [activeSlotMode, setActiveSlotMode] = useState<ConsultationMode>('clinic');
  const [schedules, setSchedules] = useState<Record<ConsultationMode, ModeSchedule>>({
    clinic: {
      availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      timeSlots: DEFAULT_SLOTS.slice(2, 8),
      clinicName: '',
    },
    online: {
      availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      timeSlots: DEFAULT_SLOTS.slice(2, 8),
      clinicName: '',
    },
    panchkarma: {
      availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      timeSlots: DEFAULT_SLOTS.slice(0, 6),
      clinicName: '',
    },
  });
  const [slotsBaseline, setSlotsBaseline] = useState('');
  const [customSlotInput, setCustomSlotInput] = useState('');
  const [savingSlots, setSavingSlots] = useState(false);

  // FAQ accordion
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Feedback
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isPayoutLocked = Boolean(priv?.payoutConsentGiven || priv?.payoutDetailsLocked);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => setNotice(null), 3500);
  };

  useEffect(() => {
    if (!doctorProfile) return;
    setPhotoURL(doctorProfile.photoURL || profile?.photoURL || user?.photoURL || '');

    const rawLang = (doctorProfile.preferredLanguage || profile?.preferredLanguage || '').trim();
    const mapped =
      rawLang === 'en' ? 'English' : rawLang === 'hi' ? 'Hindi' : rawLang || 'English';
    let initLangOpt = 'English';
    let initCustomLang = '';
    if ((DOCTOR_LANGUAGE_OPTIONS as readonly string[]).includes(mapped) && mapped !== 'Other') {
      initLangOpt = mapped;
    } else if (mapped) {
      initLangOpt = 'Other';
      initCustomLang = mapped;
    }
    setSelectedLangOption(initLangOpt);
    setCustomLanguage(initCustomLang);
    setBio(doctorProfile.bio || '');
    setSpecialization(doctorProfile.specialization || '');
    setProfileBaseline(
      JSON.stringify({
        l: initLangOpt,
        c: initCustomLang,
        b: (doctorProfile.bio || '').trim(),
        s: (doctorProfile.specialization || '').trim(),
      })
    );

    const initClinics = doctorProfile.clinics || [];
    const initFee = String(doctorProfile.consultationFee ?? '');
    const initVideoFee = String(
      doctorProfile.videoConsultationFee ?? doctorProfile.consultationFee ?? ''
    );
    const initPhoneFee = String(
      doctorProfile.phoneConsultationFee ?? doctorProfile.consultationFee ?? ''
    );
    setClinics(initClinics);
    setConsultationFee(initFee);
    setVideoConsultationFee(initVideoFee);
    setPhoneConsultationFee(initPhoneFee);
    setClinicsBaseline(serializeClinics(initClinics, initFee));

    const initSchedules: Record<ConsultationMode, ModeSchedule> = {
      clinic: {
        ...getScheduleForMode(doctorProfile, 'clinic'),
        clinicName:
          doctorProfile.scheduleByMode?.clinic?.clinicName || initClinics[0]?.name || '',
      },
      online: getScheduleForMode(doctorProfile, 'online'),
      panchkarma: {
        ...getScheduleForMode(doctorProfile, 'panchkarma'),
        clinicName:
          doctorProfile.scheduleByMode?.panchkarma?.clinicName ||
          (!doctorProfile.panchkarmaClinicSameAsMain && doctorProfile.panchkarmaClinic?.name
            ? doctorProfile.panchkarmaClinic.name
            : initClinics[0]?.name || ''),
      },
    };
    setSchedules(initSchedules);
    setSlotsBaseline(serializeSchedules(initSchedules));
  }, [doctorProfile, profile, user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingPriv(true);
    getDoctorPrivate(user.uid)
      .then((data) => {
        if (!active || !data) return;
        setPriv(data);
        const pm: PayoutMethod = data.payoutMethod === 'upi' ? 'upi' : 'bank';
        setPayoutMethod(pm);
        setBankAccountName(data.bankAccountName || '');
        setBankName(data.bankName || '');
        setBankAccountNumber(data.bankAccountNumber || '');
        setBankIfscCode(data.bankIfscCode || '');
        setUpiId(data.upiId || '');
        setConsentChecked(Boolean(data.payoutConsentGiven));
        setPayoutBaseline(
          JSON.stringify({
            pm,
            ban: (data.bankAccountName || '').trim(),
            bn: (data.bankName || '').trim(),
            num: (data.bankAccountNumber || '').trim(),
            ifsc: (data.bankIfscCode || '').trim().toUpperCase(),
            upi: (data.upiId || '').trim(),
            c: Boolean(data.payoutConsentGiven),
          })
        );
      })
      .catch(() => {
        // Non-fatal if private doc doesn't exist yet
      })
      .finally(() => {
        if (active) setLoadingPriv(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const currentProfileSnap = useMemo(
    () =>
      JSON.stringify({
        l: selectedLangOption,
        c: selectedLangOption === 'Other' ? customLanguage.trim() : '',
        b: bio.trim(),
        s: specialization.trim(),
      }),
    [selectedLangOption, customLanguage, bio, specialization]
  );
  const isProfileDirty = profileBaseline !== '' && currentProfileSnap !== profileBaseline;

  const currentPayoutSnap = useMemo(
    () =>
      JSON.stringify({
        pm: payoutMethod,
        ban: bankAccountName.trim(),
        bn: bankName.trim(),
        num: bankAccountNumber.trim(),
        ifsc: bankIfscCode.trim().toUpperCase(),
        upi: upiId.trim(),
        c: consentChecked,
      }),
    [payoutMethod, bankAccountName, bankName, bankAccountNumber, bankIfscCode, upiId, consentChecked]
  );
  const isPayoutDirty = currentPayoutSnap !== payoutBaseline;

  const currentSlotsSnap = useMemo(() => serializeSchedules(schedules), [schedules]);
  const isSlotsDirty = slotsBaseline !== '' && currentSlotsSnap !== slotsBaseline;

  const clinicOptions = useMemo(() => {
    const names = new Set<string>();
    clinics.forEach((c) => {
      if (c.name.trim()) names.add(c.name.trim());
    });
    if (
      doctorProfile?.runsPanchkarmaClinic &&
      !doctorProfile.panchkarmaClinicSameAsMain &&
      doctorProfile.panchkarmaClinic?.name?.trim()
    ) {
      names.add(doctorProfile.panchkarmaClinic.name.trim());
    }
    return Array.from(names);
  }, [clinics, doctorProfile]);

  const isClinicDraftDirty = useMemo(() => {
    if (editingClinicIdx === null) return false;
    if (editingClinicIdx === 'new') {
      return Boolean(clinicDraft.name.trim() && clinicDraft.address.trim());
    }
    const orig = clinics[editingClinicIdx];
    if (!orig) return false;
    return (
      orig.timings.trim() !== clinicDraft.timings.trim() ||
      String(doctorProfile?.consultationFee ?? '') !== consultationFee.trim() ||
      String(doctorProfile?.videoConsultationFee ?? doctorProfile?.consultationFee ?? '') !==
        videoConsultationFee.trim() ||
      String(doctorProfile?.phoneConsultationFee ?? doctorProfile?.consultationFee ?? '') !==
        phoneConsultationFee.trim()
    );
  }, [
    editingClinicIdx,
    clinicDraft,
    clinics,
    doctorProfile,
    consultationFee,
    videoConsultationFee,
    phoneConsultationFee,
  ]);

  const isFeesDirty = useMemo(() => {
    if (!doctorProfile) return false;
    return (
      String(doctorProfile.consultationFee ?? '') !== consultationFee.trim() ||
      String(doctorProfile.videoConsultationFee ?? doctorProfile.consultationFee ?? '') !==
        videoConsultationFee.trim() ||
      String(doctorProfile.phoneConsultationFee ?? doctorProfile.consultationFee ?? '') !==
        phoneConsultationFee.trim()
    );
  }, [doctorProfile, consultationFee, videoConsultationFee, phoneConsultationFee]);

  const handleSaveFees = async () => {
    if (!doctorProfile || !isFeesDirty) return;
    setSavingFees(true);
    setError(null);
    try {
      const feeNum = Math.max(0, Math.min(50000, Number(consultationFee) || 0));
      const videoNum = Math.max(0, Math.min(50000, Number(videoConsultationFee) || 0));
      const phoneNum = Math.max(0, Math.min(50000, Number(phoneConsultationFee) || 0));
      await updateDoctorScheduleAndClinics(doctorProfile.doctorId, {
        consultationFee: feeNum,
        videoConsultationFee: videoNum,
        phoneConsultationFee: phoneNum,
      });
      await refreshProfile();
      showNotice('Consultation fees updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update consultation fees.');
    } finally {
      setSavingFees(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAvatarToDataUrl(file, 420, 0.72);
      setPhotoURL(dataUrl);
      if (doctorProfile) {
        await updateDoctorScheduleAndClinics(doctorProfile.doctorId, { photoURL: dataUrl });
        await refreshProfile();
        showNotice('Profile photo updated.');
      }
    } catch {
      setError('Could not process photo. Please choose a valid JPG or PNG image.');
    }
  };

  const getEffectivePreferredLanguage = (): string => {
    if (selectedLangOption === 'Other') return customLanguage.trim().slice(0, 60);
    return selectedLangOption;
  };

  const handleSaveBasicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isProfileDirty) return;
    const prefLang = getEffectivePreferredLanguage();
    if (!prefLang) {
      setError('Please enter your preferred language after selecting "Other".');
      return;
    }
    setSavingProfile(true);
    setError(null);
    try {
      await updateUserProfileFields(user.uid, { preferredLanguage: prefLang });
      if (doctorProfile) {
        const docPayload: {
          photoURL?: string;
          preferredLanguage: string;
          bio: string;
          specialization: string;
          languages: string[];
        } = {
          preferredLanguage: prefLang,
          bio: bio.trim(),
          specialization: specialization.trim(),
          languages: Array.from(
            new Set([prefLang, ...(doctorProfile.languages || []).filter(Boolean)])
          ).slice(0, 6),
        };
        if (photoURL && photoURL !== (doctorProfile.photoURL || '')) {
          docPayload.photoURL = photoURL;
        }
        await updateDoctorScheduleAndClinics(doctorProfile.doctorId, docPayload);
      }
      setProfileBaseline(currentProfileSnap);
      await refreshProfile();
      setEditingProfile(false);
      showNotice('Profile preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile details.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePayoutDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !priv) {
      setError('Please complete your doctor registration first before saving payout details.');
      return;
    }
    if (isPayoutLocked) {
      setError(
        'Your payout details are locked. Please contact us on WhatsApp 8271890090 to request any change.'
      );
      return;
    }
    if (payoutMethod === 'bank') {
      if (!bankAccountName.trim() || bankAccountName.trim().length < 2) {
        setError('Please enter the bank account holder name.');
        return;
      }
      if (!/^[0-9]{6,22}$/.test(bankAccountNumber.replace(/\s+/g, ''))) {
        setError('Please enter a valid bank account number (6–22 digits).');
        return;
      }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankIfscCode.trim().toUpperCase())) {
        setError('Please enter a valid 11-character IFSC code (e.g., SBIN0001234).');
        return;
      }
    } else {
      if (!/^[\w.-]{2,80}@[a-zA-Z]{2,40}$/.test(upiId.trim())) {
        setError('Please enter a valid UPI ID (e.g., drname@okaxis).');
        return;
      }
    }
    if (!consentChecked) {
      setError('Please tick the consent checkbox to save and lock your payout details.');
      return;
    }

    setSavingPayout(true);
    setError(null);
    try {
      const cleanAcc = bankAccountNumber.replace(/\s+/g, '');
      const cleanIfsc = bankIfscCode.trim().toUpperCase();
      await updateDoctorPayoutDetails(user.uid, {
        payoutMethod,
        bankAccountName: payoutMethod === 'bank' ? bankAccountName.trim() : '',
        bankName: payoutMethod === 'bank' ? bankName.trim() : '',
        bankAccountNumber: payoutMethod === 'bank' ? cleanAcc : '',
        bankIfscCode: payoutMethod === 'bank' ? cleanIfsc : '',
        upiId: payoutMethod === 'upi' ? upiId.trim() : '',
        consentGiven: true,
      });
      setPriv((prev) =>
        prev
          ? {
              ...prev,
              payoutMethod,
              bankAccountName: payoutMethod === 'bank' ? bankAccountName.trim() : '',
              bankName: payoutMethod === 'bank' ? bankName.trim() : '',
              bankAccountNumber: payoutMethod === 'bank' ? cleanAcc : '',
              bankIfscCode: payoutMethod === 'bank' ? cleanIfsc : '',
              upiId: payoutMethod === 'upi' ? upiId.trim() : '',
              payoutConsentGiven: true,
              payoutDetailsLocked: true,
            }
          : prev
      );
      setPayoutBaseline(currentPayoutSnap);
      showNotice('Payout details saved and locked with your consent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save payout details.');
    } finally {
      setSavingPayout(false);
    }
  };

  const openEditClinic = (idx: number) => {
    const c = clinics[idx];
    if (!c) return;
    setEditingClinicIdx(idx);
    setClinicDraft({ ...c });
    setConsultationFee(String(doctorProfile?.consultationFee ?? ''));
    setError(null);
  };

  const openNewClinic = () => {
    setEditingClinicIdx('new');
    setClinicDraft({ name: '', address: '', timings: '10:00 AM – 2:00 PM', phone: '' });
    setError(null);
  };

  const handleSaveClinicDraft = async () => {
    if (!doctorProfile || editingClinicIdx === null || !isClinicDraftDirty) return;
    setSavingClinics(true);
    setError(null);
    try {
      let nextClinics = [...clinics];
      if (editingClinicIdx === 'new') {
        if (!clinicDraft.name.trim() || !clinicDraft.address.trim()) {
          setError('Please enter both clinic name and address.');
          setSavingClinics(false);
          return;
        }
        nextClinics = [
          ...nextClinics,
          {
            name: clinicDraft.name.trim(),
            address: clinicDraft.address.trim(),
            timings: clinicDraft.timings.trim(),
            phone: (clinicDraft.phone || '').trim(),
          },
        ].slice(0, 10);
      } else {
        const orig = nextClinics[editingClinicIdx];
        if (orig) {
          nextClinics[editingClinicIdx] = {
            ...orig,
            timings: clinicDraft.timings.trim(),
          };
        }
      }

      const feeNum = Math.max(0, Math.min(50000, Number(consultationFee) || 0));
      const videoNum = Math.max(0, Math.min(50000, Number(videoConsultationFee) || feeNum));
      const phoneNum = Math.max(0, Math.min(50000, Number(phoneConsultationFee) || feeNum));
      await updateDoctorScheduleAndClinics(doctorProfile.doctorId, {
        clinics: nextClinics,
        consultationFee: feeNum,
        videoConsultationFee: videoNum,
        phoneConsultationFee: phoneNum,
      });
      setClinics(nextClinics);
      setClinicsBaseline(serializeClinics(nextClinics, String(feeNum)));
      await refreshProfile();
      setEditingClinicIdx(null);
      showNotice(editingClinicIdx === 'new' ? 'New clinic added.' : 'Clinic timings & fees updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save clinic changes.');
    } finally {
      setSavingClinics(false);
    }
  };

  const toggleDayForMode = (mode: ConsultationMode, day: string) => {
    setSchedules((prev) => {
      const cur = prev[mode].availableDays;
      const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day];
      return { ...prev, [mode]: { ...prev[mode], availableDays: next } };
    });
  };

  const toggleSlotForMode = (mode: ConsultationMode, slot: string) => {
    setSchedules((prev) => {
      const cur = prev[mode].timeSlots;
      if (cur.includes(slot)) {
        return { ...prev, [mode]: { ...prev[mode], timeSlots: cur.filter((s) => s !== slot) } };
      }
      if (cur.length >= 24) return prev;
      return { ...prev, [mode]: { ...prev[mode], timeSlots: [...cur, slot] } };
    });
  };

  const addCustomSlot = () => {
    const clean = customSlotInput.trim().toUpperCase();
    if (!clean) return;
    if (!/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i.test(clean)) {
      setError('Use format like "08:30 AM" or "03:00 PM".');
      return;
    }
    const normalized = clean.replace(/\s+/g, ' ');
    setSchedules((prev) => {
      const cur = prev[activeSlotMode].timeSlots;
      if (cur.includes(normalized) || cur.length >= 24) return prev;
      return {
        ...prev,
        [activeSlotMode]: { ...prev[activeSlotMode], timeSlots: [...cur, normalized] },
      };
    });
    setCustomSlotInput('');
    setError(null);
  };

  const handleSaveSlots = async () => {
    if (!doctorProfile || !isSlotsDirty) return;
    setSavingSlots(true);
    setError(null);
    try {
      const unionDays = ALL_DAYS.filter((d) =>
        (['clinic', 'online', 'panchkarma'] as ConsultationMode[]).some((m) =>
          schedules[m].availableDays.includes(d)
        )
      );
      const unionSlots = Array.from(
        new Set([
          ...schedules.clinic.timeSlots,
          ...schedules.online.timeSlots,
          ...schedules.panchkarma.timeSlots,
        ])
      ).slice(0, 24);

      const cleanScheduleByMode: ScheduleByMode = {
        clinic: {
          availableDays: schedules.clinic.availableDays.slice(0, 7),
          timeSlots: schedules.clinic.timeSlots.slice(0, 24),
          ...(schedules.clinic.clinicName?.trim()
            ? { clinicName: schedules.clinic.clinicName.trim() }
            : {}),
        },
        online: {
          availableDays: schedules.online.availableDays.slice(0, 7),
          timeSlots: schedules.online.timeSlots.slice(0, 24),
        },
        panchkarma: {
          availableDays: schedules.panchkarma.availableDays.slice(0, 7),
          timeSlots: schedules.panchkarma.timeSlots.slice(0, 24),
          ...(schedules.panchkarma.clinicName?.trim()
            ? { clinicName: schedules.panchkarma.clinicName.trim() }
            : {}),
        },
      };

      await updateDoctorScheduleAndClinics(doctorProfile.doctorId, {
        scheduleByMode: cleanScheduleByMode,
        availableDays: unionDays.length ? unionDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        timeSlots: unionSlots.length ? unionSlots : DEFAULT_SLOTS.slice(2, 8),
      });
      setSlotsBaseline(currentSlotsSnap);
      await refreshProfile();
      showNotice('Available slots saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save available slots.');
    } finally {
      setSavingSlots(false);
    }
  };

  const whatsAppChangeUrl = buildDoctorChangeRequestWhatsAppUrl({
    doctorName: doctorProfile?.name || profile?.displayName || 'Doctor',
    registrationNumber: doctorProfile?.registrationNumber,
    mobile: priv?.mobile || profile?.mobile,
  });

  const inputCls =
    'w-full px-4 py-3 rounded-xl bg-white border border-[#E4D9BE] text-sm sm:text-base text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E] disabled:bg-[#F2EBD9]/70 disabled:text-[#5A736A] disabled:cursor-not-allowed';
  const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5';
  const saveBtnCls =
    'w-full sm:w-auto px-6 py-3 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-40 disabled:blur-[0.5px] disabled:cursor-not-allowed';

  const currentSchedule = schedules[activeSlotMode];
  const allDisplayedSlots = Array.from(new Set([...DEFAULT_SLOTS, ...currentSchedule.timeSlots]));
  const savedLangLabel =
    selectedLangOption === 'Other' ? customLanguage || 'Other' : selectedLangOption;

  const isClinicEditingLocked = editingClinicIdx !== null && editingClinicIdx !== 'new';
  const showClinicsBaselineHint = clinicsBaseline === '';

  const sectionNavItems: Array<{
    id: 'personal' | 'clinics' | 'payout' | 'slots';
    label: string;
    icon: React.ReactNode;
    hidden?: boolean;
  }> = [
    { id: 'personal', label: 'Personal & Language Details', icon: <User className="w-4 h-4 shrink-0" /> },
    { id: 'clinics', label: 'My Clinics', icon: <Building2 className="w-4 h-4 shrink-0" />, hidden: !doctorProfile },
    { id: 'payout', label: 'Payout Account Details', icon: <Landmark className="w-4 h-4 shrink-0" /> },
    { id: 'slots', label: 'Available Slots', icon: <Clock className="w-4 h-4 shrink-0" />, hidden: !doctorProfile },
  ];

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header Card with Profile Picture */}
      <section className="rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] p-6 sm:p-7 flex flex-col sm:flex-row items-center sm:items-start gap-5 border border-[#C49A3B]/30">
        <div className="relative shrink-0">
          {photoURL ? (
            <img
              src={photoURL}
              alt={doctorProfile?.name || profile?.displayName || 'Doctor'}
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border-2 border-[#C49A3B]"
            />
          ) : (
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#134E3C] text-[#D8B45F] flex items-center justify-center font-display text-5xl font-semibold border-2 border-[#C49A3B]/60">
              {(doctorProfile?.name || profile?.displayName || 'D').charAt(0).toUpperCase()}
            </div>
          )}
          <label
            title="Change profile photo"
            className="absolute -bottom-2 -right-2 w-9 h-9 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] flex items-center justify-center shadow-md cursor-pointer transition-colors"
          >
            <Camera className="w-4 h-4" />
            <input type="file" accept="image/*" onChange={handlePhotoUpload} className="sr-only" />
          </label>
        </div>

        <div className="text-center sm:text-left space-y-1.5 min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D8B45F]">
            Doctor Profile
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold truncate">
            {doctorProfile?.name || profile?.displayName || 'Doctor Account'}
          </h1>
          <p className="text-sm text-[#D6E4DE]">
            {doctorProfile?.degree || 'Ayurvedic Practitioner'}
            {doctorProfile?.specialization ? ` · ${doctorProfile.specialization}` : ''}
          </p>
          <p className="text-xs text-[#B6CFC5] truncate">{profile?.email || user?.email}</p>
        </div>
      </section>

      {notice && (
        <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1B6650] shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Full-Width Split Layout: Left Section Titles | Right Active Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 lg:sticky lg:top-20">
          <nav
            aria-label="Profile sections"
            className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-2 sm:p-2.5 flex lg:flex-col gap-1.5 overflow-x-auto"
          >
            {sectionNavItems
              .filter((item) => !item.hidden)
              .map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setError(null);
                    }}
                    className={`whitespace-nowrap lg:whitespace-normal shrink-0 lg:w-full flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-left text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#0D3B2E] text-[#FAF6EE] shadow-xs'
                        : 'text-[#355248] hover:bg-[#F2EBD9] hover:text-[#0D3B2E]'
                    }`}
                  >
                    <span className={active ? 'text-[#D8B45F]' : 'text-[#9E7420]'}>
                      {item.icon}
                    </span>
                    <span className="leading-snug">{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </aside>

        <div className="lg:col-span-9 min-w-0 space-y-6">
          {/* Personal & Language Details (Read-Only by default, Edit button opens editor) */}
          {activeSection === 'personal' && (
          <section className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-5 sm:p-7 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E4D9BE]">
          <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
            Personal &amp; Language Details
          </h2>
          {!editingProfile ? (
            <button
              type="button"
              onClick={() => {
                setEditingProfile(true);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditingProfile(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#5A736A] hover:text-[#0D3B2E] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          )}
        </div>

        {!editingProfile ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A736A]">
                Full Name
              </p>
              <p className="font-semibold text-[#0D3B2E] mt-0.5">
                {doctorProfile?.name || profile?.displayName || '—'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A736A]">
                Phone / WhatsApp Number
              </p>
              <p className="font-semibold text-[#0D3B2E] tabular-nums mt-0.5">
                {priv?.whatsappNumber || priv?.mobile || profile?.mobile || '—'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A736A]">
                Registration Number
              </p>
              <p className="font-semibold text-[#0D3B2E] mt-0.5">
                {doctorProfile?.registrationNumber || '—'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A736A]">
                Preferred Language
              </p>
              <p className="font-semibold text-[#0D3B2E] mt-0.5">{savedLangLabel}</p>
            </div>
            <div className="sm:col-span-2 p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A736A]">
                Home Address (Private)
              </p>
              <p className="text-[#102A22] mt-0.5">{priv?.homeAddress || '—'}</p>
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs text-[#5A736A] inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#9E7420]" />
                <span>Name, Reg. No., Phone &amp; Address can only be edited by Admin.</span>
              </p>
              <a
                href={whatsAppChangeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#D8B45F]" />
                <span>WhatsApp Admin ({AYURVEEZ_SUPPORT_WHATSAPP})</span>
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveBasicProfile} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FDF4DF] border border-[#C49A3B]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#5E440C] leading-relaxed">
                <Lock className="w-3.5 h-3.5 inline mr-1 text-[#9E7420]" />
                Once saved, your <strong>name, registration number, phone number, home address, bank details, and clinic info</strong> are locked. Message Admin on WhatsApp to request changes.
              </p>
              <a
                href={whatsAppChangeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#D8B45F]" />
                <span>WhatsApp {AYURVEEZ_SUPPORT_WHATSAPP}</span>
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>
                  Full Name <Lock className="w-3 h-3 inline ml-1 text-[#9E7420]" />
                </label>
                <input
                  value={doctorProfile?.name || profile?.displayName || ''}
                  disabled
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Phone / WhatsApp <Lock className="w-3 h-3 inline ml-1 text-[#9E7420]" />
                </label>
                <input
                  value={priv?.whatsappNumber || priv?.mobile || profile?.mobile || ''}
                  disabled
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Registration Number <Lock className="w-3 h-3 inline ml-1 text-[#9E7420]" />
                </label>
                <input
                  value={doctorProfile?.registrationNumber || ''}
                  disabled
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Preferred Language *</label>
                <select
                  value={selectedLangOption}
                  onChange={(e) => setSelectedLangOption(e.target.value)}
                  className={inputCls}
                >
                  {DOCTOR_LANGUAGE_OPTIONS.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedLangOption === 'Other' && (
              <div>
                <label className={labelCls}>Enter your preferred language *</label>
                <input
                  value={customLanguage}
                  onChange={(e) => setCustomLanguage(e.target.value)}
                  placeholder="e.g., Rajasthani, Assamese, Kashmiri..."
                  maxLength={60}
                  className={inputCls}
                  required
                />
              </div>
            )}

            <div>
              <label className={labelCls}>
                Home Address (Private) <Lock className="w-3 h-3 inline ml-1 text-[#9E7420]" />
              </label>
              <textarea rows={2} value={priv?.homeAddress || ''} disabled className={inputCls} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Specialization</label>
                <input
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Short Bio</label>
                <input value={bio} onChange={(e) => setBio(e.target.value)} className={inputCls} />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile || !isProfileDirty}
              className={saveBtnCls}
            >
              <Save className="w-4 h-4 text-[#D8B45F]" />
              <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </form>
        )}
      </section>
          )}

      {/* My Clinics (Moved from hamburger menu into Profile Page) */}
      {activeSection === 'clinics' && doctorProfile && (
        <section className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-5 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E4D9BE]">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">My Clinics</h2>
              <p className="text-xs text-[#4A645B]">
                Clinic Fee: <strong className="text-[#0D3B2E]">₹{doctorProfile.consultationFee ?? 0}</strong>
                {' · '}Video: <strong className="text-[#0D3B2E]">₹{doctorProfile.videoConsultationFee ?? doctorProfile.consultationFee ?? 0}</strong>
                {' · '}Phone: <strong className="text-[#0D3B2E]">₹{doctorProfile.phoneConsultationFee ?? doctorProfile.consultationFee ?? 0}</strong>
                {doctorProfile.runsPanchkarmaClinic && (
                  <span>
                    {' '}
                    · Panchkarma:{' '}
                    {doctorProfile.panchkarmaClinicSameAsMain
                      ? 'Same as main clinic'
                      : doctorProfile.panchkarmaClinic?.name || 'Separate clinic'}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={openNewClinic}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Clinic</span>
            </button>
          </div>

          {/* Consultation Fees Panel (Clinic / Online Video / Online Phone) */}
          <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                Consultation Fees
              </p>
              <button
                type="button"
                disabled={savingFees || !isFeesDirty}
                onClick={() => void handleSaveFees()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Save className="w-3.5 h-3.5 text-[#D8B45F]" />
                <span>{savingFees ? 'Saving...' : 'Save Fees'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Clinic / Base Fee (₹)</label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={consultationFee}
                  onChange={(e) => setConsultationFee(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Online Video Call (₹)</label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={videoConsultationFee}
                  onChange={(e) => setVideoConsultationFee(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Online Phone Call (₹)</label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={phoneConsultationFee}
                  onChange={(e) => setPhoneConsultationFee(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* Saved clinics as compact horizontal boxes */}
          {clinics.length === 0 && !showClinicsBaselineHint ? (
            <p className="text-sm text-[#4A645B] italic">No clinics added yet.</p>
          ) : (
            <div className="space-y-2.5">
              {clinics.map((clinic, idx) => (
                <div
                  key={`${clinic.name}-${idx}`}
                  className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]"
                >
                  <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                    <div className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-4 h-4 text-[#1B6650] shrink-0" />
                      <span className="font-semibold text-sm text-[#0D3B2E] truncate">
                        {clinic.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#4A645B] min-w-0">
                      <span className="inline-flex items-center gap-1 truncate max-w-xs">
                        <MapPin className="w-3 h-3 text-[#9E7420] shrink-0" />
                        <span className="truncate">{clinic.address}</span>
                      </span>
                      {clinic.timings && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <Clock className="w-3 h-3 text-[#9E7420] shrink-0" />
                          <span>{clinic.timings}</span>
                        </span>
                      )}
                      {clinic.phone && (
                        <span className="inline-flex items-center gap-1 tabular-nums whitespace-nowrap">
                          <Phone className="w-3 h-3 text-[#9E7420] shrink-0" />
                          <span>{clinic.phone}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditClinic(idx)}
                    aria-label={`Edit ${clinic.name}`}
                    className="w-9 h-9 rounded-xl border border-[#0D3B2E]/25 bg-white hover:bg-[#0D3B2E] text-[#0D3B2E] hover:text-[#FAF6EE] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              ))}

              {doctorProfile.runsPanchkarmaClinic &&
                !doctorProfile.panchkarmaClinicSameAsMain &&
                doctorProfile.panchkarmaClinic?.name && (
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#E3EFEA]/60 border border-[#1B6650]/30">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#1B6650] shrink-0" />
                        <span className="font-semibold text-sm text-[#0D3B2E] truncate">
                          {doctorProfile.panchkarmaClinic.name} (Panchkarma)
                        </span>
                      </div>
                      <p className="text-xs text-[#355248] truncate">
                        {doctorProfile.panchkarmaClinic.address}
                        {doctorProfile.panchkarmaClinic.timings
                          ? ` · ${doctorProfile.panchkarmaClinic.timings}`
                          : ''}
                      </p>
                    </div>
                    <a
                      href={whatsAppChangeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-[#1B6650] text-[#FAF6EE] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      <MessageCircle className="w-3 h-3 text-[#D8B45F]" />
                      <span>Edit via Admin</span>
                    </a>
                  </div>
                )}
            </div>
          )}

          {/* Clinic Editor Panel (only visible after clicking Edit icon or Add Clinic) */}
          {editingClinicIdx !== null && (
            <div className="p-4 sm:p-5 rounded-xl bg-white border-2 border-[#0D3B2E]/25 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-sm text-[#0D3B2E]">
                  {editingClinicIdx === 'new' ? 'Add New Clinic' : `Edit Clinic: ${clinicDraft.name}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingClinicIdx(null)}
                  aria-label="Close clinic editor"
                  className="p-1.5 rounded-lg hover:bg-[#F2EBD9] cursor-pointer"
                >
                  <X className="w-4 h-4 text-[#355248]" />
                </button>
              </div>

              {isClinicEditingLocked && (
                <div className="p-3 rounded-xl bg-[#FDF4DF] border border-[#C49A3B]/50 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E440C]">
                  <span>
                    <Lock className="w-3.5 h-3.5 inline mr-1 text-[#9E7420]" />
                    Saved clinic name, address &amp; phone are locked. Message Admin on WhatsApp to edit them.
                  </span>
                  <a
                    href={whatsAppChangeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1B6650] text-[#FAF6EE] font-semibold"
                  >
                    <MessageCircle className="w-3 h-3 text-[#D8B45F]" />
                    <span>WhatsApp {AYURVEEZ_SUPPORT_WHATSAPP}</span>
                  </a>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    Clinic Name {isClinicEditingLocked && <Lock className="w-3 h-3 inline ml-1 text-[#9E7420]" />}
                  </label>
                  <input
                    value={clinicDraft.name}
                    onChange={(e) => setClinicDraft((p) => ({ ...p, name: e.target.value }))}
                    disabled={isClinicEditingLocked}
                    placeholder="Clinic name"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Clinic Phone {isClinicEditingLocked && <Lock className="w-3 h-3 inline ml-1 text-[#9E7420]" />}
                  </label>
                  <input
                    type="tel"
                    value={clinicDraft.phone || ''}
                    onChange={(e) => setClinicDraft((p) => ({ ...p, phone: e.target.value }))}
                    disabled={isClinicEditingLocked}
                    placeholder="Clinic contact number"
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>
                    Clinic Address {isClinicEditingLocked && <Lock className="w-3 h-3 inline ml-1 text-[#9E7420]" />}
                  </label>
                  <input
                    value={clinicDraft.address}
                    onChange={(e) => setClinicDraft((p) => ({ ...p, address: e.target.value }))}
                    disabled={isClinicEditingLocked}
                    placeholder="Full clinic address"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Timings</label>
                  <input
                    value={clinicDraft.timings}
                    onChange={(e) => setClinicDraft((p) => ({ ...p, timings: e.target.value }))}
                    placeholder="e.g. 10:00 AM – 2:00 PM"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Consultation Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={consultationFee}
                    onChange={(e) => setConsultationFee(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={savingClinics || !isClinicDraftDirty}
                onClick={() => void handleSaveClinicDraft()}
                className={saveBtnCls}
              >
                <Save className="w-4 h-4 text-[#D8B45F]" />
                <span>{savingClinics ? 'Saving...' : 'Save Clinic'}</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Bank Account / UPI Payout Details */}
      {activeSection === 'payout' && (
      <form
        onSubmit={handleSavePayoutDetails}
        className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-5 sm:p-7 space-y-5"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E4D9BE]">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                Payout Account Details
              </h2>
              <button
                type="button"
                onClick={() => setShowPayoutInfo((v) => !v)}
                aria-label="Information about payout details and settlement time"
                title="Settlement information"
                className="w-6 h-6 rounded-full bg-[#E3EFEA] hover:bg-[#0D3B2E] text-[#0D3B2E] hover:text-[#FAF6EE] flex items-center justify-center cursor-pointer transition-colors"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-[#4A645B] mt-0.5">
              Choose Bank Account or UPI ID for receiving your consultation fee settlements.
            </p>
          </div>
          {isPayoutLocked && (
            <span className="px-2.5 py-1 rounded-lg bg-[#E3EFEA] border border-[#1B6650]/30 text-[11px] font-bold text-[#1B6650] inline-flex items-center gap-1 shrink-0">
              <Lock className="w-3 h-3" /> Locked
            </span>
          )}
        </div>

        {showPayoutInfo && (
          <div className="p-4 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-xs sm:text-sm text-[#102A22] leading-relaxed flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#1B6650] shrink-0 mt-0.5" />
            <div>
              <strong>About Transactions &amp; Settlement:</strong> These bank or UPI details are kept private and are used strictly for consultation fee payouts. Settlement usually takes place <strong>within the same day or the next day</strong>, though in some banking cases it may take <strong>up to 3–5 days</strong>.
            </div>
          </div>
        )}

        {loadingPriv ? (
          <div className="h-28 rounded-xl bg-[#F2EBD9] animate-pulse" />
        ) : !priv ? (
          <div className="p-4 rounded-xl bg-[#FAF6EE] border border-dashed border-[#C49A3B]/60 text-xs text-[#4A645B]">
            Complete your 3-step doctor registration before adding bank account or UPI payout details.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isPayoutLocked}
                onClick={() => setPayoutMethod('bank')}
                className={`p-3.5 sm:p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                  payoutMethod === 'bank'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                    : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]'
                } ${isPayoutLocked ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <Landmark
                  className={`w-5 h-5 shrink-0 ${payoutMethod === 'bank' ? 'text-[#D8B45F]' : 'text-[#1B6650]'}`}
                />
                <div>
                  <div className="text-sm font-semibold">Bank Account</div>
                  <div className={`text-[11px] ${payoutMethod === 'bank' ? 'text-[#D6E4DE]' : 'text-[#5A736A]'}`}>
                    Account No. &amp; IFSC
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={isPayoutLocked}
                onClick={() => setPayoutMethod('upi')}
                className={`p-3.5 sm:p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                  payoutMethod === 'upi'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                    : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]'
                } ${isPayoutLocked ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <Smartphone
                  className={`w-5 h-5 shrink-0 ${payoutMethod === 'upi' ? 'text-[#D8B45F]' : 'text-[#1B6650]'}`}
                />
                <div>
                  <div className="text-sm font-semibold">UPI ID</div>
                  <div className={`text-[11px] ${payoutMethod === 'upi' ? 'text-[#D6E4DE]' : 'text-[#5A736A]'}`}>
                    GPay / PhonePe / Paytm
                  </div>
                </div>
              </button>
            </div>

            {payoutMethod === 'bank' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Bank Account Holder Name *</label>
                  <input
                    value={bankAccountName}
                    onChange={(e) => setBankAccountName(e.target.value)}
                    disabled={isPayoutLocked}
                    placeholder="As printed on bank passbook"
                    className={inputCls}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Bank Account Number *</label>
                  <input
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^0-9\s]/g, ''))}
                    disabled={isPayoutLocked}
                    inputMode="numeric"
                    placeholder="e.g., 41139275178"
                    className={`${inputCls} tabular-nums font-mono`}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>IFSC Code *</label>
                  <input
                    value={bankIfscCode}
                    onChange={(e) =>
                      setBankIfscCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))
                    }
                    disabled={isPayoutLocked}
                    placeholder="e.g., SBIN0001234"
                    className={`${inputCls} font-mono uppercase`}
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Bank Name (optional)</label>
                  <input
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    disabled={isPayoutLocked}
                    placeholder="e.g., State Bank of India, HDFC Bank"
                    className={inputCls}
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className={labelCls}>UPI ID *</label>
                <input
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value.trim())}
                  disabled={isPayoutLocked}
                  placeholder="e.g., drname@okaxis"
                  className={`${inputCls} font-mono`}
                  required
                />
              </div>
            )}

            <label
              className={`flex items-start gap-3 p-4 rounded-xl border text-xs leading-relaxed ${
                isPayoutLocked
                  ? 'bg-[#E3EFEA]/60 border-[#1B6650]/30 text-[#0D3B2E] cursor-not-allowed'
                  : 'bg-[#FAF6EE] border-[#E4D9BE] text-[#2C4A3F] cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                checked={consentChecked}
                disabled={isPayoutLocked}
                onChange={(e) => {
                  if (!isPayoutLocked) setConsentChecked(e.target.checked);
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[#0D3B2E] shrink-0 disabled:cursor-not-allowed"
              />
              <span>
                I confirm that the above {payoutMethod === 'bank' ? 'bank account details' : 'UPI ID'} are correct and consent to Ayurveez Connect using them for consultation fee settlements.{' '}
                <strong>Once ticked and saved, consent cannot be unticked and these details are locked.</strong>
              </span>
            </label>

            {isPayoutLocked ? (
              <a
                href={whatsAppChangeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-[#FAF6EE] text-xs sm:text-sm font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#D8B45F]" />
                <span>WhatsApp {AYURVEEZ_SUPPORT_WHATSAPP} to change details</span>
              </a>
            ) : (
              <button
                type="submit"
                disabled={savingPayout || !consentChecked || !isPayoutDirty}
                className={saveBtnCls}
              >
                <Lock className="w-4 h-4 text-[#D8B45F]" />
                <span>{savingPayout ? 'Saving & Locking...' : 'Save & Lock Payout Details'}</span>
              </button>
            )}
          </>
        )}
      </form>
      )}

      {/* Available Slots by Consultation Type (Horizontal summary box by default + Edit button) */}
      {activeSection === 'slots' && doctorProfile && (
        <section className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-5 sm:p-7 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E4D9BE]">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                Available Slots by Consultation Type
              </h2>
              <p className="text-xs text-[#4A645B]">
                Days, time slots, and linked clinic for Clinic Visit, Online, and Panchkarma.
              </p>
            </div>
            {!editingSlots ? (
              <button
                type="button"
                onClick={() => setEditingSlots(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setEditingSlots(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#5A736A] hover:text-[#0D3B2E] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            )}
          </div>

          {!editingSlots ? (
            <div className="space-y-2.5">
              {(
                [
                  { id: 'clinic', label: 'Clinic Visit', icon: <Building2 className="w-4 h-4 text-[#1B6650]" /> },
                  { id: 'online', label: 'Online Consultation', icon: <Video className="w-4 h-4 text-[#1B6650]" /> },
                  { id: 'panchkarma', label: 'Panchkarma Slot', icon: <Sparkles className="w-4 h-4 text-[#1B6650]" /> },
                ] as const
              ).map((m) => {
                const sc = schedules[m.id];
                return (
                  <div
                    key={m.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {m.icon}
                      <span className="font-semibold text-sm text-[#0D3B2E] whitespace-nowrap">
                        {m.label}
                      </span>
                      {m.id !== 'online' && sc.clinicName && (
                        <span className="text-[11px] font-medium text-[#5A736A] truncate">
                          · {sc.clinicName}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#355248]">
                      <span>
                        <CalendarDays className="w-3 h-3 inline mr-1 text-[#9E7420]" />
                        {sc.availableDays.join(', ') || 'No days'}
                      </span>
                      <span className="tabular-nums">
                        <Clock className="w-3 h-3 inline mr-1 text-[#9E7420]" />
                        {sc.timeSlots.length} slots
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Mode Tabs */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'clinic', label: 'Clinic Visit', icon: <Building2 className="w-4 h-4" /> },
                    { id: 'online', label: 'Online', icon: <Video className="w-4 h-4" /> },
                    { id: 'panchkarma', label: 'Panchkarma', icon: <Sparkles className="w-4 h-4" /> },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActiveSlotMode(m.id)}
                    className={`py-3 px-2 rounded-xl border text-xs sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      activeSlotMode === m.id
                        ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                        : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]'
                    }`}
                  >
                    <span className={activeSlotMode === m.id ? 'text-[#D8B45F]' : 'text-[#1B6650]'}>
                      {m.icon}
                    </span>
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>

              {/* Clinic selector for Clinic Visit & Panchkarma */}
              {(activeSlotMode === 'clinic' || activeSlotMode === 'panchkarma') &&
                clinicOptions.length > 0 && (
                  <div>
                    <label className={labelCls}>
                      Select Clinic for {activeSlotMode === 'clinic' ? 'Clinic Visits' : 'Panchkarma'}
                    </label>
                    <select
                      value={currentSchedule.clinicName || ''}
                      onChange={(e) =>
                        setSchedules((prev) => ({
                          ...prev,
                          [activeSlotMode]: {
                            ...prev[activeSlotMode],
                            clinicName: e.target.value,
                          },
                        }))
                      }
                      className={inputCls}
                    >
                      {clinicOptions.map((cName) => (
                        <option key={cName} value={cName}>
                          {cName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              {/* Days */}
              <div className="space-y-2">
                <label className={labelCls}>
                  <CalendarDays className="w-3.5 h-3.5 inline mr-1" />
                  Available Days ({currentSchedule.availableDays.length} selected)
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_DAYS.map((day) => {
                    const active = currentSchedule.availableDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDayForMode(activeSlotMode, day)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                            : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Slots */}
              <div className="space-y-2">
                <label className={labelCls}>
                  <Clock className="w-3.5 h-3.5 inline mr-1" />
                  Time Slots ({currentSchedule.timeSlots.length}/24 selected)
                </label>
                <div className="flex flex-wrap gap-2">
                  {allDisplayedSlots.map((slot) => {
                    const active = currentSchedule.timeSlots.includes(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => toggleSlotForMode(activeSlotMode, slot)}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold border tabular-nums cursor-pointer transition-colors inline-flex items-center gap-1 ${
                          active
                            ? 'bg-[#C49A3B] text-[#09261E] border-[#C49A3B]'
                            : 'bg-white text-[#355248] border-[#E4D9BE] hover:border-[#0D3B2E]'
                        }`}
                      >
                        <span>{slot}</span>
                        {active && !DEFAULT_SLOTS.includes(slot) && <X className="w-3 h-3" />}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <input
                    value={customSlotInput}
                    onChange={(e) => setCustomSlotInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomSlot();
                      }
                    }}
                    placeholder="Add custom slot (e.g. 08:30 AM)"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22]"
                  />
                  <button
                    type="button"
                    onClick={addCustomSlot}
                    className="px-4 py-2.5 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Slot</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={savingSlots || !isSlotsDirty}
                onClick={() => void handleSaveSlots()}
                className={saveBtnCls}
              >
                <Save className="w-4 h-4 text-[#D8B45F]" />
                <span>{savingSlots ? 'Saving...' : 'Save Slot Schedule'}</span>
              </button>
            </div>
          )}
        </section>
      )}
        </div>
      </div>

      {/* Doctor Dashboard FAQ (Centered at Bottom) */}
      <section className="max-w-3xl mx-auto w-full pt-2 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-5 sm:p-7 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-[#E4D9BE]">
          <HelpCircle className="w-5 h-5 text-[#9E7420]" />
          <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
            Frequently Asked Questions (Doctor Guide)
          </h2>
        </div>

        <div className="divide-y divide-[#E4D9BE]">
          {DOCTOR_FAQS.map((item, idx) => {
            const open = openFaqIdx === idx;
            return (
              <div key={idx} className="py-3">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(open ? null : idx)}
                  className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="text-sm font-semibold text-[#0D3B2E] leading-snug">
                    {item.q}
                  </span>
                  {open ? (
                    <ChevronUp className="w-4 h-4 text-[#9E7420] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#5A736A] shrink-0" />
                  )}
                </button>
                {open && (
                  <p className="mt-2 text-xs sm:text-sm text-[#355248] leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
