import React, { useEffect, useState } from 'react';
import { Video, CalendarDays, FileText, Save, ExternalLink, ArrowLeft, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  cancelAppointmentByPatient,
  getPrescriptionByIdForViewer,
  listPatientApprovedPrescriptions,
  listPatientAppointments,
  updateUserProfileFields,
} from '../lib/firestoreService';
import {
  formatConsultationModeLabel,
  formatInr,
  formatStatusLabel,
  stripSampleDraftLabel,
  type Appointment,
  type Prescription,
} from '../lib/types';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';
import type { AppRoute } from './ShellHeader';

export const MyAppointmentsView: React.FC<{ navigate: (next: AppRoute) => void }> = ({ navigate }) => {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    listPatientAppointments(user.uid)
      .then((list) => {
        if (active) setAppointments(list);
      })
      .catch(() => {
        if (active) setError('Could not load your appointments.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleCancel = async (id: string) => {
    try {
      await cancelAppointmentByPatient(id);
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === id ? { ...a, status: 'cancelled' } : a))
      );
    } catch {
      setError('Could not cancel appointment.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">Patient Portal</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            My appointments
          </h1>
        </div>
        <button
          type="button"
          onClick={() => navigate({ view: 'find_doctor' })}
          className="px-5 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          Book Appointment
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">{error}</div>
      )}

      {loading ? (
        <div className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      ) : appointments.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-3">
          <CalendarDays className="w-8 h-8 text-[#9E7420] mx-auto" />
          <p className="font-display text-2xl font-semibold text-[#0D3B2E]">No appointments yet</p>
          <p className="text-sm text-[#4A645B]">Choose a verified Ayurvedic doctor to book your first consultation.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {appointments.map((apt) => {
            const isPendingPay = apt.paymentStatus === 'pending' || apt.status === 'payment_pending';
            const isRejectedPay = apt.paymentStatus === 'rejected';
            const canCancel =
              apt.status === 'payment_pending' ||
              apt.status === 'confirmed' ||
              apt.status === 'booked' ||
              apt.status === 'waiting';

            return (
              <article
                key={apt.appointmentId}
                className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                        {apt.doctorName}
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
                          isRejectedPay
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : isPendingPay
                              ? 'bg-[#FDF4DF] text-[#9E7420] border-[#C49A3B]/40'
                              : apt.status === 'cancelled'
                                ? 'bg-stone-100 text-stone-600 border-stone-200'
                                : 'bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30'
                        }`}
                      >
                        {isRejectedPay ? 'Payment rejected' : formatStatusLabel(apt.status)}
                      </span>
                    </div>
                    <p className="text-sm text-[#1B6650] tabular-nums">
                      {apt.date} · {apt.slot}
                      {apt.totalPayable !== undefined ? ` · Paid: ${formatInr(apt.totalPayable)}` : ''}
                    </p>
                    <p className="text-xs font-mono text-[#5A736A]">
                      Booking ID: {apt.bookingId || apt.appointmentId}
                    </p>
                  </div>
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => void handleCancel(apt.appointmentId)}
                      className="self-start px-4 py-2 rounded-xl border border-rose-300 text-rose-800 text-xs font-semibold cursor-pointer hover:bg-rose-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {apt.consultationMode === 'clinic' || apt.consultationMode === 'panchkarma' ? (
                  <p className="text-xs text-[#4A645B]">
                    <span className="font-semibold text-[#0D3B2E]">
                      {formatConsultationModeLabel(apt.consultationMode)}:
                    </span>{' '}
                    {apt.clinicName || 'Clinic location TBD'}
                    {apt.clinicAddress ? ` — ${apt.clinicAddress}` : ''}
                  </p>
                ) : (
                  <p className="text-xs font-medium text-[#1B6650]">Online consultation</p>
                )}

                {isPendingPay ? (
                  <div className="p-3.5 rounded-xl bg-[#FDF4DF] border border-[#C49A3B]/40 text-xs text-[#5E440C] leading-relaxed">
                    We are verifying your payment. This generally takes 3-4 hours. Your booking ID
                    and meeting link will be sent to your email and WhatsApp.
                  </div>
                ) : isRejectedPay ? (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
                    We could not verify this payment. If you transferred the amount, please contact{' '}
                    <a href="mailto:ayurveez@gmail.com" className="underline font-semibold">
                      ayurveez@gmail.com
                    </a>{' '}
                    with your booking ID ({apt.bookingId || apt.appointmentId}).
                  </div>
                ) : apt.consultationLink ? (
                  <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0D3B2E] truncate">
                      <Video className="w-4 h-4 text-[#1B6650] shrink-0" />
                      <span className="truncate">{apt.consultationLink}</span>
                    </span>
                    {apt.consultationLink.startsWith('http') && (
                      <a
                        href={apt.consultationLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold shrink-0"
                      >
                        Join <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#789087]">
                    Consultation meeting link will appear here once added.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const MyPrescriptionsView: React.FC = () => {
  const { user } = useAuth();
  const [rxs, setRxs] = useState<Prescription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    listPatientApprovedPrescriptions(user.uid)
      .then((list) => {
        if (active) setRxs(list);
      })
      .catch(() => {
        if (active) setError('Could not load prescriptions.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">Patient Records</p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
          My prescriptions
        </h1>
        <p className="text-xs text-[#4A645B]">
          Only doctor-approved prescriptions appear here. Drafts remain strictly private to your doctor.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">{error}</div>
      )}

      {loading ? (
        <div className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      ) : rxs.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-2">
          <FileText className="w-8 h-8 text-[#9E7420] mx-auto" />
          <p className="font-display text-2xl font-semibold text-[#0D3B2E]">No prescriptions yet</p>
          <p className="text-sm text-[#4A645B]">Approved prescriptions from your consultations will show up here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rxs.map((rx) => (
            <div
              key={rx.prescriptionId}
              className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  {stripSampleDraftLabel(rx.diagnosis)}
                </h2>
                <p className="text-sm text-[#1B6650]">{rx.doctorName} · {rx.doctorDegree}</p>
                <p className="text-xs text-[#4A645B] tabular-nums">{rx.date} · {rx.medicines.length} medicines</p>
              </div>
              <button
                type="button"
                onClick={() => setPrintRx(rx)}
                className="px-5 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer shrink-0"
              >
                View / Print PDF
              </button>
            </div>
          ))}
        </div>
      )}

      {printRx && <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />}
    </div>
  );
};

export const SinglePrescriptionView: React.FC<{
  prescriptionId: string;
  navigate: (next: AppRoute) => void;
}> = ({ prescriptionId, navigate }) => {
  const { user, profile } = useAuth();
  const [rx, setRx] = useState<Prescription | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    setDenied(false);
    setError(null);
    getPrescriptionByIdForViewer(prescriptionId)
      .then((res) => {
        if (!active) return;
        setDenied(res.denied);
        setRx(res.prescription);
        if (res.prescription) setShowModal(true);
      })
      .catch(() => {
        if (active) setError('Could not load this prescription. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, prescriptionId]);

  const backRoute: AppRoute =
    profile?.role === 'admin'
      ? { view: 'admin_pending' }
      : profile?.role === 'doctor'
        ? { view: 'doctor_prescriptions' }
        : { view: 'my_prescriptions' };

  const backLabel =
    profile?.role === 'admin'
      ? 'Back to Admin'
      : profile?.role === 'doctor'
        ? 'Back to Prescriptions'
        : 'Back to My prescriptions';

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-4">
        <div className="h-8 w-44 rounded-xl bg-[#F2EBD9] animate-pulse" />
        <div className="h-56 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      </div>
    );
  }

  if (error || denied || !rx) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#9E7420] mx-auto" />
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
          {error ? 'Unable to load prescription' : denied ? 'Access restricted' : 'Prescription not found'}
        </h1>
        <p className="text-sm text-[#355248]">
          {error
            ? error
            : denied
              ? 'This prescription belongs to a different Google account or has not been approved yet. Please sign in with the patient email address that received this link.'
              : `No approved prescription was found for ID "${prescriptionId}".`}
        </p>
        <button
          type="button"
          onClick={() => navigate(backRoute)}
          className="px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          {backLabel}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <button
        type="button"
        onClick={() => navigate(backRoute)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6650] hover:text-[#0D3B2E] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{backLabel}</span>
      </button>

      <section className="p-6 sm:p-8 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
            Ayurvedic Prescription
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            {stripSampleDraftLabel(rx.diagnosis)}
          </h1>
          <p className="text-sm text-[#1B6650]">
            {rx.doctorName} · {rx.doctorDegree} (Reg: {rx.doctorRegNumber})
          </p>
          <p className="text-xs text-[#4A645B] tabular-nums">
            Patient: {rx.patientName} · Date: {rx.date} · Rx ID: <span className="font-mono">{rx.prescriptionId}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          View / Download PDF &amp; Image
        </button>
      </section>

      {showModal && <PrescriptionPrintModal prescription={rx} onClose={() => setShowModal(false)} />}
    </div>
  );
};

export const ProfileView: React.FC = () => {
  const { user, profile, language, setLanguage, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [mobile, setMobile] = useState(profile?.mobile || '');
  const [age, setAge] = useState(profile?.age ? String(profile.age) : '');
  const [gender, setGender] = useState<'' | 'Female' | 'Male' | 'Other'>(profile?.gender || '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setMobile(profile.mobile || '');
    setAge(profile.age ? String(profile.age) : '');
    setGender(profile.gender || '');
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await updateUserProfileFields(user.uid, {
        displayName,
        mobile,
        age: age ? Number(age) : undefined,
        gender,
        preferredLanguage: language,
      });
      await refreshProfile();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full px-4 py-3 rounded-xl bg-white border border-[#E4D9BE] text-base text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">Account</p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">Profile</h1>
      </div>

      <form onSubmit={handleSave} className="p-6 sm:p-8 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
        {saved && (
          <div className="p-3 rounded-xl bg-[#E3EFEA] text-xs font-semibold text-[#0D3B2E]">
            Profile updated.
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
            Email (Google)
          </label>
          <input type="text" value={profile?.email || ''} disabled className={`${inputCls} opacity-65`} />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
            Name
          </label>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={inputCls} required />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
            Mobile
          </label>
          <input value={mobile} onChange={(e) => setMobile(e.target.value)} className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
              Age
            </label>
            <input type="number" min={0} max={120} value={age} onChange={(e) => setAge(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
              Gender
            </label>
            <select value={gender} onChange={(e) => setGender(e.target.value as '' | 'Female' | 'Male' | 'Other')} className={inputCls}>
              <option value="">Select</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
            Preferred language
          </label>
          <select value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'hi')} className={inputCls}>
            <option value="en">English</option>
            <option value="hi">हिंदी (Hindi)</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full py-4 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-base font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4 text-[#D8B45F]" />
          <span>{saving ? 'Saving...' : 'Save profile'}</span>
        </button>
      </form>
    </div>
  );
};
