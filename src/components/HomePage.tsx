import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Stethoscope,
  Video,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getCopy } from '../lib/i18n';
import { listApprovedDoctors } from '../lib/firestoreService';
import type { DoctorPublic } from '../lib/types';
import type { AppRoute } from './ShellHeader';

interface HomePageProps {
  navigate: (next: AppRoute) => void;
  scrollToSection?: string;
}

export const HomePage: React.FC<HomePageProps> = ({ navigate, scrollToSection }) => {
  const { language } = useAuth();
  const copy = getCopy(language);
  const [doctors, setDoctors] = useState<DoctorPublic[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingDocs(true);
    listApprovedDoctors()
      .then((list) => {
        if (active) {
          setDoctors(list.slice(0, 6));
          setDocError(null);
        }
      })
      .catch(() => {
        if (active) setDocError('Could not load verified doctors right now.');
      })
      .finally(() => {
        if (active) setLoadingDocs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!scrollToSection) return;
    const el = document.getElementById(scrollToSection);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }, [scrollToSection]);

  return (
    <div className="space-y-0">
      {/* Hero Section */}
      <section className="relative bg-[#F2EBD9] overflow-hidden border-b border-[#E4D9BE]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 px-5 sm:px-8 lg:px-12 py-12 sm:py-16 lg:py-24 flex flex-col justify-center space-y-6 relative z-10">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
              Ayurveez Teleconsultation
            </p>
            <div className="space-y-3">
              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold text-[#0D3B2E] leading-[1.06] tracking-tight">
                {copy.tagline}
              </h1>
              <p className="font-devanagari text-lg text-[#1B6650] font-medium">
                {copy.taglineHi}
              </p>
            </div>
            <p className="text-base sm:text-lg text-[#2C4A3F] max-w-xl leading-relaxed">
              {copy.heroLead}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate({ view: 'find_doctor' })}
                className="inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer transition-colors"
              >
                <span>{copy.bookAppointment}</span>
                <ArrowRight className="w-5 h-5 text-[#D8B45F]" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ view: 'join_doctor' })}
                className="inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl border-2 border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-base font-semibold cursor-pointer transition-colors"
              >
                <Stethoscope className="w-5 h-5" />
                <span>{copy.joinAsDoctor}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[260px] sm:min-h-[340px]">
            <img
              src="/src/assets/images/ayurveez_hero_1798117832607.jpg"
              alt="Ayurvedic herbs, brass mortar, golden turmeric, and warm decoction for home consultation"
              className="w-full h-full object-cover object-right"
            />
          </div>
        </div>
      </section>

      {/* How It Works (3 Steps) */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20 space-y-10">
        <div className="max-w-xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
            Simple &amp; Trusted
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            {copy.howItWorksTitle}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              num: '01',
              icon: <Stethoscope className="w-6 h-6 text-[#0D3B2E]" />,
              title: copy.step1Title,
              body: copy.step1Body,
            },
            {
              num: '02',
              icon: <CalendarDays className="w-6 h-6 text-[#0D3B2E]" />,
              title: copy.step2Title,
              body: copy.step2Body,
            },
            {
              num: '03',
              icon: <Video className="w-6 h-6 text-[#0D3B2E]" />,
              title: copy.step3Title,
              body: copy.step3Body,
            },
          ].map((step) => (
            <div
              key={step.num}
              className="p-7 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-xl bg-[#E3EFEA] flex items-center justify-center">
                  {step.icon}
                </div>
                <span className="font-display text-3xl font-semibold text-[#C49A3B] tabular-nums">
                  {step.num}
                </span>
              </div>
              <h3 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                {step.title}
              </h3>
              <p className="text-sm text-[#355248] leading-relaxed">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Verified Doctors */}
      <section className="bg-[#FDFBF6] border-y border-[#E4D9BE] py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
                Council Verified
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
                {copy.verifiedDoctorsTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate({ view: 'find_doctor' })}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D3B2E] hover:text-[#9E7420] cursor-pointer"
            >
              <span>View all doctors</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {loadingDocs ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-44 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]"
                />
              ))}
            </div>
          ) : docError ? (
            <div className="p-6 rounded-2xl border border-[#E4D9BE] bg-[#FAF6EE] text-sm text-[#7A3E1D]">
              {docError}
            </div>
          ) : doctors.length === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-[#C49A3B]/60 bg-[#FAF6EE] text-center space-y-4">
              <p className="font-display text-2xl font-semibold text-[#0D3B2E]">
                Doctor onboarding is open
              </p>
              <p className="text-sm text-[#355248] max-w-lg mx-auto">
                Verified Ayurvedic doctors appear here automatically once reviewed and approved by the Ayurveez Connect admin team.
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'join_doctor' })}
                className="px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C]"
              >
                {copy.joinAsDoctor}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {doctors.map((doc) => (
                <article
                  key={doc.doctorId}
                  className="p-6 rounded-2xl bg-[#FAF6EE] border border-[#E4D9BE] flex flex-col justify-between gap-5"
                >
                  <div className="flex items-start gap-4">
                    {doc.photoURL ? (
                      <img
                        src={doc.photoURL}
                        alt={doc.name}
                        className="w-16 h-16 rounded-2xl object-cover border border-[#C49A3B]/40 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-[#0D3B2E] text-[#D8B45F] flex items-center justify-center font-display text-2xl font-semibold shrink-0">
                        {doc.name.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-display text-xl font-semibold text-[#0D3B2E] truncate">
                        {doc.name}
                      </h3>
                      <p className="text-xs font-medium text-[#1B6650]">{doc.degree}</p>
                      <p className="text-xs text-[#4A645B] tabular-nums">
                        {doc.experienceYears} yrs exp · {doc.stateCouncil}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-[#E4D9BE]">
                    <span className="text-xs font-medium text-[#0D3B2E] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1B6650]" />
                      Verified
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate({ view: 'doctor_profile', slug: doc.slug })}
                      className="px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Book slot
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
              Our Mission
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
              {copy.aboutTitle}
            </h2>
          </div>
          <div className="lg:col-span-7 space-y-4 text-base text-[#2C4A3F] leading-relaxed">
            <p>
              Ayurveez Connect brings classical Ayurvedic consultation into the comfort of every home. Every practitioner on the platform submits registration credentials and state council certificates for manual verification before seeing patients.
            </p>
            <p>
              Patients enjoy simple Google sign-in, transparent time slots without double bookings, direct video or phone consultation links, and clear digital prescriptions with medicines, Pathya-Apathya diet advice, and lifestyle guidance.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
