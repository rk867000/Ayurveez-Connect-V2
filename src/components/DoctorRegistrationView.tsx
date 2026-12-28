import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { registerDoctorApplication } from '../lib/firestoreService';
import { ALL_DAYS, DEFAULT_SLOTS, type ClinicInfo, type ScheduleByMode } from '../lib/types';
import type { AppRoute } from './ShellHeader';

interface DoctorRegistrationViewProps {
  navigate: (next: AppRoute) => void;
}

async function compressImageToDataUrl(file: File, maxDim = 640, quality = 0.72): Promise<string> {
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

export const DoctorRegistrationView: React.FC<DoctorRegistrationViewProps> = ({ navigate }) => {
  const { user, doctorProfile, signInWithGoogle, refreshProfile } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedSlug, setSubmittedSlug] = useState<string | null>(null);

  // Step 1
  const [name, setName] = useState(doctorProfile?.name || user?.displayName || '');
  const [photoURL, setPhotoURL] = useState(doctorProfile?.photoURL || user?.photoURL || '');
  const [mobile, setMobile] = useState('');

  // Step 2
  const [degree, setDegree] = useState(doctorProfile?.degree || 'BAMS');
  const [experienceYears, setExperienceYears] = useState(String(doctorProfile?.experienceYears ?? ''));
  const [registrationNumber, setRegistrationNumber] = useState(doctorProfile?.registrationNumber || '');
  const [stateCouncil, setStateCouncil] = useState(doctorProfile?.stateCouncil || '');
  const [specialization, setSpecialization] = useState(doctorProfile?.specialization || 'Kayachikitsa & General Ayurveda');
  const [consultationFee, setConsultationFee] = useState(String(doctorProfile?.consultationFee ?? '500'));
  const [videoConsultationFee, setVideoConsultationFee] = useState(
    String(doctorProfile?.videoConsultationFee ?? doctorProfile?.consultationFee ?? '500')
  );
  const [phoneConsultationFee, setPhoneConsultationFee] = useState(
    String(doctorProfile?.phoneConsultationFee ?? doctorProfile?.consultationFee ?? '400')
  );
  const [bio, setBio] = useState(doctorProfile?.bio || '');
  const [certificateName, setCertificateName] = useState('');
  const [certificateDataUrl, setCertificateDataUrl] = useState('');

  // Step 3
  const [homeAddress, setHomeAddress] = useState('');
  const [clinics, setClinics] = useState<ClinicInfo[]>(
    doctorProfile?.clinics?.length
      ? doctorProfile.clinics
      : [{ name: '', address: '', timings: '10:00 AM – 2:00 PM', phone: '' }]
  );
  const [availableDays, setAvailableDays] = useState<string[]>(
    doctorProfile?.availableDays?.length ? doctorProfile.availableDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  );
  const [timeSlots, setTimeSlots] = useState<string[]>(
    doctorProfile?.timeSlots?.length ? doctorProfile.timeSlots : DEFAULT_SLOTS.slice(2, 8)
  );
  const [runsPanchkarmaClinic, setRunsPanchkarmaClinic] = useState<boolean>(
    Boolean(doctorProfile?.runsPanchkarmaClinic)
  );
  const [panchkarmaClinicSameAsMain, setPanchkarmaClinicSameAsMain] = useState<boolean>(
    doctorProfile?.panchkarmaClinicSameAsMain !== false
  );
  const [panchkarmaClinic, setPanchkarmaClinic] = useState<ClinicInfo>(
    doctorProfile?.panchkarmaClinic || {
      name: '',
      address: '',
      timings: '08:00 AM – 12:00 PM',
      phone: '',
    }
  );
  const [panchkarmaDays, setPanchkarmaDays] = useState<string[]>(
    doctorProfile?.scheduleByMode?.panchkarma?.availableDays?.length
      ? doctorProfile.scheduleByMode.panchkarma.availableDays
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  );
  const [panchkarmaSlots, setPanchkarmaSlots] = useState<string[]>(
    doctorProfile?.scheduleByMode?.panchkarma?.timeSlots?.length
      ? doctorProfile.scheduleByMode.panchkarma.timeSlots
      : DEFAULT_SLOTS.slice(0, 6)
  );

  // 1. Require Google sign-in first
  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
            For BAMS &amp; Ayurvedic Doctors
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            Join Ayurveez Connect
          </h1>
          <p className="text-sm text-[#355248] leading-relaxed">
            Sign in with your Google account to begin the 3-step verification form. Your registration certificate is kept private and visible only to you and the admin team.
          </p>
          <button
            type="button"
            onClick={async () => {
              const loaded = await signInWithGoogle('doctor');
              if (loaded?.displayName && !name) setName(loaded.displayName);
            }}
            className="w-full py-4 px-6 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer transition-colors"
          >
            Continue with Google
          </button>
        </div>
      </div>
    );
  }

  // 2. Show status if already registered
  if (doctorProfile && !submittedSlug && doctorProfile.approvalStatus !== 'rejected') {
    const isApproved = doctorProfile.approvalStatus === 'approved';
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-5">
          {isApproved ? (
            <CheckCircle2 className="w-12 h-12 text-[#1B6650] mx-auto" />
          ) : (
            <Clock className="w-12 h-12 text-[#C49A3B] mx-auto" />
          )}
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            {isApproved ? 'Your doctor profile is approved' : 'Verification pending'}
          </h1>
          <p className="text-sm text-[#355248] leading-relaxed">
            {isApproved
              ? `Your personal booking link /dr/${doctorProfile.slug} is live. Manage your queue, clinics, and prescriptions from your dashboard.`
              : 'Thank you for submitting your credentials. Our admin team will review your registration certificate. Until approved, your profile will not appear publicly or receive patient bookings.'}
          </p>
          {isApproved ? (
            <button
              type="button"
              onClick={() => navigate({ view: 'doctor_dashboard' })}
              className="w-full py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C]"
            >
              Open Doctor Dashboard
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate({ view: 'home' })}
              className="w-full py-3.5 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-sm font-semibold cursor-pointer hover:bg-[#0D3B2E]/5"
            >
              Back to Home
            </button>
          )}
        </div>
      </div>
    );
  }

  if (submittedSlug) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-5">
          <Clock className="w-12 h-12 text-[#C49A3B] mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            Application submitted
          </h1>
          <p className="text-sm text-[#355248] leading-relaxed">
            Status: <strong className="text-[#9E7420]">Pending admin approval</strong>. Once verified, your public booking link will be <span className="font-mono text-[#0D3B2E]">/dr/{submittedSlug}</span>.
          </p>
          <button
            type="button"
            onClick={() => navigate({ view: 'home' })}
            className="w-full py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C]"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 420, 0.72);
      setPhotoURL(dataUrl);
      setError(null);
    } catch {
      setError('Could not process photo. Please choose a JPG or PNG image.');
    }
  };

  const handleCertificateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.type.startsWith('image/')) {
        const dataUrl = await compressImageToDataUrl(file, 1000, 0.72);
        setCertificateDataUrl(dataUrl);
        setCertificateName(file.name);
        setError(null);
      } else if (file.type === 'application/pdf') {
        if (file.size > 450 * 1024) {
          setError('PDF certificate must be under 450 KB. You may upload a clear photo instead.');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          setCertificateDataUrl(String(reader.result));
          setCertificateName(file.name);
          setError(null);
        };
        reader.readAsDataURL(file);
      } else {
        setError('Please upload a JPG, PNG, or small PDF certificate.');
      }
    } catch {
      setError('Could not read certificate file.');
    }
  };

  const validateStep = (s: 1 | 2 | 3): boolean => {
    if (s === 1) {
      if (name.trim().length < 2) {
        setError('Please enter your full name.');
        return false;
      }
      if (mobile.trim().length < 8) {
        setError('Please enter a valid mobile number.');
        return false;
      }
    }
    if (s === 2) {
      if (degree.trim().length < 2 || !registrationNumber.trim() || !stateCouncil.trim()) {
        setError('Please fill degree, registration number, and state council.');
        return false;
      }
      if (!certificateDataUrl && !certificateName) {
        setError('Please upload your registration certificate for verification.');
        return false;
      }
    }
    if (s === 3) {
      if (homeAddress.trim().length < 5) {
        setError('Please enter your home address (kept private).');
        return false;
      }
      const validClinics = clinics.filter((c) => c.name.trim() && c.address.trim());
      if (validClinics.length === 0) {
        setError('Please add at least one clinic with name and address.');
        return false;
      }
      if (runsPanchkarmaClinic && !panchkarmaClinicSameAsMain) {
        if (!panchkarmaClinic.name.trim() || !panchkarmaClinic.address.trim()) {
          setError('Please enter your separate Panchkarma clinic name and address.');
          return false;
        }
      }
    }
    setError(null);
    return true;
  };

  const handleSubmit = async () => {
    if (!validateStep(3)) return;
    setSubmitting(true);
    setError(null);
    try {
      const validClinics = clinics.filter((c) => c.name.trim() && c.address.trim());
      const mainClinicName = validClinics[0]?.name.trim() || '';
      const pkClinicName = runsPanchkarmaClinic
        ? panchkarmaClinicSameAsMain
          ? mainClinicName
          : panchkarmaClinic.name.trim()
        : '';
      const baseDays = availableDays.length ? availableDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
      const baseSlots = timeSlots.length ? timeSlots : DEFAULT_SLOTS.slice(2, 8);
      const scheduleByMode: ScheduleByMode = {
        online: { availableDays: baseDays, timeSlots: baseSlots },
        clinic: {
          availableDays: baseDays,
          timeSlots: baseSlots,
          ...(mainClinicName ? { clinicName: mainClinicName } : {}),
        },
        ...(runsPanchkarmaClinic
          ? {
              panchkarma: {
                availableDays: panchkarmaDays.length ? panchkarmaDays : baseDays,
                timeSlots: panchkarmaSlots.length ? panchkarmaSlots : DEFAULT_SLOTS.slice(0, 6),
                ...(pkClinicName ? { clinicName: pkClinicName } : {}),
              },
            }
          : {}),
      };

      const slug = await registerDoctorApplication({
        doctorId: user.uid,
        email: user.email || '',
        name: name.trim(),
        photoURL,
        mobile: mobile.trim(),
        whatsappNumber: mobile.trim(),
        degree: degree.trim(),
        experienceYears: Number(experienceYears) || 0,
        registrationNumber: registrationNumber.trim(),
        stateCouncil: stateCouncil.trim(),
        specialization: specialization.trim(),
        bio: bio.trim(),
        consultationFee: Number(consultationFee) || 0,
        videoConsultationFee: Number(videoConsultationFee) || Number(consultationFee) || 0,
        phoneConsultationFee: Number(phoneConsultationFee) || Number(consultationFee) || 0,
        homeAddress: homeAddress.trim(),
        certificateName,
        certificateDataUrl,
        clinics: validClinics,
        runsPanchkarmaClinic,
        panchkarmaClinicSameAsMain: runsPanchkarmaClinic ? panchkarmaClinicSameAsMain : false,
        ...(runsPanchkarmaClinic && !panchkarmaClinicSameAsMain ? { panchkarmaClinic } : {}),
        availableDays: baseDays,
        timeSlots: baseSlots,
        scheduleByMode,
        languages: ['English', 'Hindi'],
      });
      await refreshProfile();
      setSubmittedSlug(slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full px-4 py-3 rounded-xl bg-white border border-[#E4D9BE] text-base text-[#102A22] placeholder:text-[#789087] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';
  const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5';

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
          Doctor Registration · Step {step} of 3
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
          {step === 1
            ? 'Personal details'
            : step === 2
              ? 'Credentials & certificate'
              : 'Address & clinics'}
        </h1>
        {doctorProfile?.approvalStatus === 'rejected' && doctorProfile.rejectionReason && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            Previous submission note: {doctorProfile.rejectionReason}
          </div>
        )}
      </div>

      {/* Clean Progress Bar */}
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className={`h-2 rounded-full transition-colors ${
              n <= step ? 'bg-[#0D3B2E]' : 'bg-[#E4D9BE]'
            }`}
          />
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-6 sm:p-8 space-y-5">
        {step === 1 && (
          <>
            <div>
              <label className={labelCls}>Full name (with Dr. prefix)</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dr. Ravi Shankar Kumar"
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Profile photo</label>
              <div className="flex items-center gap-4">
                {photoURL ? (
                  <img
                    src={photoURL}
                    alt="Doctor preview"
                    className="w-16 h-16 rounded-2xl object-cover border border-[#C49A3B]/50"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-[#E3EFEA] flex items-center justify-center text-[#0D3B2E] font-semibold">
                    Photo
                  </div>
                )}
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#0D3B2E] text-sm font-semibold text-[#0D3B2E] cursor-pointer hover:bg-[#0D3B2E]/5">
                  <Upload className="w-4 h-4" />
                  <span>Upload photo</span>
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="sr-only" />
                </label>
              </div>
            </div>

            <div>
              <label className={labelCls}>
                Mobile / WhatsApp number (private, used for patient reminders)
              </label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+91 98765 43210"
                className={inputCls}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (validateStep(1)) setStep(2);
              }}
              className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Next: Credentials</span>
              <ArrowRight className="w-5 h-5 text-[#D8B45F]" />
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Degree / Qualification</label>
                <input
                  type="text"
                  value={degree}
                  onChange={(e) => setDegree(e.target.value)}
                  placeholder="BAMS (U.A.U, U.K)"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Experience (years)</label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  placeholder="8"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Registration number</label>
                <input
                  type="text"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder="Council Reg. No."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>State council</label>
                <input
                  type="text"
                  value={stateCouncil}
                  onChange={(e) => setStateCouncil(e.target.value)}
                  placeholder="e.g. Bihar State Council"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Specialization</label>
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Clinic / Base fee (₹)</label>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] p-4">
              <div>
                <label className={labelCls}>Online Video Call fee (₹)</label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={videoConsultationFee}
                  onChange={(e) => setVideoConsultationFee(e.target.value)}
                  className={inputCls}
                />
                <p className="text-[11px] text-[#4A645B] mt-1">Shown when patient chooses Video Call online.</p>
              </div>
              <div>
                <label className={labelCls}>Online Phone Call fee (₹)</label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={phoneConsultationFee}
                  onChange={(e) => setPhoneConsultationFee(e.target.value)}
                  className={inputCls}
                />
                <p className="text-[11px] text-[#4A645B] mt-1">Shown when patient chooses Phone Call online.</p>
              </div>
            </div>

            <div>
              <label className={labelCls}>Registration certificate (private: doctor &amp; admin only)</label>
              <label className="w-full flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-[#C49A3B]/60 bg-[#FAF6EE] cursor-pointer hover:bg-[#F2EBD9] transition-colors">
                <Upload className="w-6 h-6 text-[#9E7420]" />
                <span className="text-sm font-medium text-[#0D3B2E]">
                  {certificateName || 'Tap to upload JPG, PNG, or PDF certificate'}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleCertificateUpload}
                  className="sr-only"
                />
              </label>
            </div>

            <div>
              <label className={labelCls}>Short introduction (optional)</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Share your clinical focus and languages..."
                className={inputCls}
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-4 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validateStep(2)) setStep(3);
                }}
                className="flex-1 py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Next: Clinics</span>
                <ArrowRight className="w-5 h-5 text-[#D8B45F]" />
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <label className={labelCls}>Home address (private)</label>
              <textarea
                rows={2}
                value={homeAddress}
                onChange={(e) => setHomeAddress(e.target.value)}
                placeholder="Full residential address"
                className={inputCls}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className={labelCls}>Clinics</label>
                <button
                  type="button"
                  onClick={() =>
                    setClinics((prev) => [...prev, { name: '', address: '', timings: '', phone: '' }])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D3B2E] hover:text-[#9E7420] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add clinic
                </button>
              </div>
              {clinics.map((clinic, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0D3B2E]">
                      Clinic {idx + 1}
                    </span>
                    {clinics.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setClinics((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-700 hover:text-rose-900 cursor-pointer"
                        aria-label="Remove clinic"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={clinic.name}
                    onChange={(e) =>
                      setClinics((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                      )
                    }
                    placeholder="Clinic name"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={clinic.address}
                    onChange={(e) =>
                      setClinics((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, address: e.target.value } : c))
                      )
                    }
                    placeholder="Clinic address"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={clinic.timings}
                    onChange={(e) =>
                      setClinics((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, timings: e.target.value } : c))
                      )
                    }
                    placeholder="Timings (e.g. 10:00 AM – 2:00 PM)"
                    className={inputCls}
                  />
                  <input
                    type="tel"
                    value={clinic.phone || ''}
                    onChange={(e) =>
                      setClinics((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, phone: e.target.value } : c))
                      )
                    }
                    placeholder="Clinic contact number (shown on prescriptions)"
                    className={inputCls}
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <label className={labelCls}>Available days</label>
              <div className="flex flex-wrap gap-2">
                {ALL_DAYS.map((day) => {
                  const active = availableDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() =>
                        setAvailableDays((prev) =>
                          prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                        )
                      }
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer border transition-colors ${
                        active
                          ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                          : 'bg-white text-[#0D3B2E] border-[#E4D9BE]'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className={labelCls}>Time slots</label>
              <div className="flex flex-wrap gap-2">
                {DEFAULT_SLOTS.map((slot) => {
                  const active = timeSlots.includes(slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() =>
                        setTimeSlots((prev) =>
                          prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
                        )
                      }
                      className={`px-3 py-2 rounded-xl text-xs font-medium cursor-pointer border tabular-nums transition-colors ${
                        active
                          ? 'bg-[#C49A3B] text-[#09261E] border-[#C49A3B] font-semibold'
                          : 'bg-white text-[#355248] border-[#E4D9BE]'
                      }`}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Panchkarma Clinic Question */}
            <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] space-y-4">
              <div className="space-y-2">
                <label className={labelCls}>Do you run a Panchkarma clinic?</label>
                <div className="grid grid-cols-2 gap-2.5 max-w-xs">
                  <button
                    type="button"
                    onClick={() => setRunsPanchkarmaClinic(true)}
                    className={`py-2.5 px-4 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                      runsPanchkarmaClinic
                        ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                        : 'bg-white text-[#0D3B2E] border-[#E4D9BE]'
                    }`}
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setRunsPanchkarmaClinic(false)}
                    className={`py-2.5 px-4 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                      !runsPanchkarmaClinic
                        ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                        : 'bg-white text-[#0D3B2E] border-[#E4D9BE]'
                    }`}
                  >
                    No
                  </button>
                </div>
              </div>

              {runsPanchkarmaClinic && (
                <div className="space-y-4 pt-2 border-t border-[#E4D9BE]">
                  <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#102A22] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={panchkarmaClinicSameAsMain}
                      onChange={(e) => setPanchkarmaClinicSameAsMain(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#0D3B2E] shrink-0"
                    />
                    <span>Panchkarma clinic is the same as my main practice clinic</span>
                  </label>

                  {!panchkarmaClinicSameAsMain && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-[#0D3B2E]">
                        Panchkarma clinic details
                      </p>
                      <input
                        type="text"
                        value={panchkarmaClinic.name}
                        onChange={(e) =>
                          setPanchkarmaClinic((prev) => ({ ...prev, name: e.target.value }))
                        }
                        placeholder="Panchkarma clinic name"
                        className={inputCls}
                      />
                      <input
                        type="text"
                        value={panchkarmaClinic.address}
                        onChange={(e) =>
                          setPanchkarmaClinic((prev) => ({ ...prev, address: e.target.value }))
                        }
                        placeholder="Panchkarma clinic address"
                        className={inputCls}
                      />
                      <input
                        type="text"
                        value={panchkarmaClinic.timings}
                        onChange={(e) =>
                          setPanchkarmaClinic((prev) => ({ ...prev, timings: e.target.value }))
                        }
                        placeholder="Timings (e.g. 8:00 AM – 12:00 PM)"
                        className={inputCls}
                      />
                      <input
                        type="tel"
                        value={panchkarmaClinic.phone || ''}
                        onChange={(e) =>
                          setPanchkarmaClinic((prev) => ({ ...prev, phone: e.target.value }))
                        }
                        placeholder="Panchkarma clinic contact number"
                        className={inputCls}
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className={labelCls}>Panchkarma available days</label>
                    <div className="flex flex-wrap gap-2">
                      {ALL_DAYS.map((day) => {
                        const active = panchkarmaDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() =>
                              setPanchkarmaDays((prev) =>
                                prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                              )
                            }
                            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer border transition-colors ${
                              active
                                ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                                : 'bg-white text-[#0D3B2E] border-[#E4D9BE]'
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className={labelCls}>Panchkarma time slots</label>
                    <div className="flex flex-wrap gap-2">
                      {DEFAULT_SLOTS.map((slot) => {
                        const active = panchkarmaSlots.includes(slot);
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() =>
                              setPanchkarmaSlots((prev) =>
                                prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
                              )
                            }
                            className={`px-3 py-2 rounded-xl text-xs font-medium cursor-pointer border tabular-nums transition-colors ${
                              active
                                ? 'bg-[#C49A3B] text-[#09261E] border-[#C49A3B] font-semibold'
                                : 'bg-white text-[#355248] border-[#E4D9BE]'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-4 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="flex-1 py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit for Approval'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
