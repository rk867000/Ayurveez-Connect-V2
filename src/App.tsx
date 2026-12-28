import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert, LogIn, X, Lock, LogOut, MapPin, Phone, Mail } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ShellHeader, type AppRoute } from './components/ShellHeader';
import { HomePage } from './components/HomePage';
import { LegalPage } from './components/LegalPages';
import { getCopy } from './lib/i18n';
import { isAppointmentConfirmed, type Appointment } from './lib/types';

const FindDoctorView = lazy(() =>
  import('./components/FindDoctorView').then((m) => ({ default: m.FindDoctorView }))
);
const DoctorRegistrationView = lazy(() =>
  import('./components/DoctorRegistrationView').then((m) => ({ default: m.DoctorRegistrationView }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
const AdminGatewayConsole = lazy(() =>
  import('./components/AdminGatewayConsole').then((m) => ({ default: m.AdminGatewayConsole }))
);
const DoctorBookingPage = lazy(() =>
  import('./components/DoctorBookingPage').then((m) => ({ default: m.DoctorBookingPage }))
);
const DoctorDashboardView = lazy(() =>
  import('./components/DoctorDashboardView').then((m) => ({ default: m.DoctorDashboardView }))
);
const DoctorProfileView = lazy(() =>
  import('./components/DoctorProfileView').then((m) => ({ default: m.DoctorProfileView }))
);
const DoctorInventoryView = lazy(() =>
  import('./components/DoctorInventoryView').then((m) => ({ default: m.DoctorInventoryView }))
);
const DoctorTeamView = lazy(() =>
  import('./components/DoctorTeamView').then((m) => ({ default: m.DoctorTeamView }))
);
const TeamPortalView = lazy(() =>
  import('./components/TeamPortalView').then((m) => ({ default: m.TeamPortalView }))
);
const ConsultationView = lazy(() =>
  import('./components/ConsultationView').then((m) => ({ default: m.ConsultationView }))
);
const MyAppointmentsView = lazy(() =>
  import('./components/PatientViews').then((m) => ({ default: m.MyAppointmentsView }))
);
const MyPrescriptionsView = lazy(() =>
  import('./components/PatientViews').then((m) => ({ default: m.MyPrescriptionsView }))
);
const ProfileView = lazy(() =>
  import('./components/PatientViews').then((m) => ({ default: m.ProfileView }))
);
const SinglePrescriptionView = lazy(() =>
  import('./components/PatientViews').then((m) => ({ default: m.SinglePrescriptionView }))
);

const RouteLoadingFallback = (
  <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-4">
    <div className="h-10 w-56 rounded-xl bg-[#F2EBD9] animate-pulse" />
    <div className="h-44 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
  </div>
);

function parseRouteFromPath(pathname: string, search = '', hash = ''): AppRoute {
  const drMatch = pathname.match(/^\/dr\/([a-z0-9-]+)\/?$/i);
  if (drMatch && drMatch[1]) {
    return { view: 'doctor_profile', slug: drMatch[1].toLowerCase() };
  }
  const teamMatch = pathname.match(/^\/team\/([a-z0-9-]+)\/?$/i);
  if (teamMatch && teamMatch[1]) {
    return { view: 'team_portal', slug: teamMatch[1].toLowerCase() };
  }
  const rxMatch = pathname.match(/^\/rx\/([a-zA-Z0-9_-]+)\/?$/);
  if (rxMatch && rxMatch[1]) {
    return { view: 'view_prescription', prescriptionId: rxMatch[1] };
  }
  const params = new URLSearchParams(search);
  const drParam = params.get('dr')?.trim().toLowerCase();
  if (drParam && /^[a-z0-9-]+$/.test(drParam)) {
    return { view: 'doctor_profile', slug: drParam };
  }
  const teamParam = params.get('team')?.trim().toLowerCase();
  if (teamParam && /^[a-z0-9-]+$/.test(teamParam)) {
    return { view: 'team_portal', slug: teamParam };
  }
  const rxParam = params.get('rx')?.trim();
  if (rxParam && /^[a-zA-Z0-9_-]+$/.test(rxParam)) {
    return { view: 'view_prescription', prescriptionId: rxParam };
  }
  const cleanHash = hash.replace(/^#/, '');
  const hashDrMatch = cleanHash.match(/^\/dr\/([a-z0-9-]+)\/?$/i);
  if (hashDrMatch && hashDrMatch[1]) {
    return { view: 'doctor_profile', slug: hashDrMatch[1].toLowerCase() };
  }
  const hashTeamMatch = cleanHash.match(/^\/team\/([a-z0-9-]+)\/?$/i);
  if (hashTeamMatch && hashTeamMatch[1]) {
    return { view: 'team_portal', slug: hashTeamMatch[1].toLowerCase() };
  }
  const hashRxMatch = cleanHash.match(/^\/rx\/([a-zA-Z0-9_-]+)\/?$/);
  if (hashRxMatch && hashRxMatch[1]) {
    return { view: 'view_prescription', prescriptionId: hashRxMatch[1] };
  }
  if (pathname === '/find-doctor') return { view: 'find_doctor' };
  if (pathname === '/join-doctor') return { view: 'join_doctor' };
  if (pathname === '/my-appointments') return { view: 'my_appointments' };
  if (pathname === '/my-prescriptions') return { view: 'my_prescriptions' };
  if (pathname === '/profile') return { view: 'profile' };
  if (pathname === '/doctor-inventory') return { view: 'doctor_inventory' };
  if (pathname === '/doctor-team') return { view: 'doctor_team' };
  if (pathname === '/privacy') return { view: 'privacy' };
  if (pathname === '/terms') return { view: 'terms' };
  return { view: 'home' };
}

function pathForRoute(route: AppRoute): string {
  if (route.view === 'doctor_profile') return `/dr/${route.slug}`;
  if (route.view === 'team_portal') return `/team/${route.slug}`;
  if (route.view === 'view_prescription') return `/rx/${encodeURIComponent(route.prescriptionId)}`;
  if (route.view === 'find_doctor') return '/find-doctor';
  if (route.view === 'join_doctor') return '/join-doctor';
  if (route.view === 'my_appointments') return '/my-appointments';
  if (route.view === 'my_prescriptions') return '/my-prescriptions';
  if (route.view === 'profile') return '/profile';
  if (route.view === 'doctor_inventory') return '/doctor-inventory';
  if (route.view === 'doctor_team') return '/doctor-team';
  if (route.view === 'privacy') return '/privacy';
  if (route.view === 'terms') return '/terms';
  return '/';
}

const AppShell: React.FC = () => {
  const { user, profile, doctorProfile, language, authReady, authError, clearAuthError, signInWithGoogle, logout } =
    useAuth();
  const copy = getCopy(language);
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRouteFromPath(window.location.pathname, window.location.search, window.location.hash)
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeConsultation, setActiveConsultation] = useState<{
    appointment: Appointment;
    pastVisits: Appointment[];
  } | null>(null);
  const prevUidRef = useRef<string | null>(null);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    const targetPath = pathForRoute(next);
    if (window.location.pathname !== targetPath || window.location.search || window.location.hash) {
      window.history.pushState({}, '', targetPath);
    }
    if (next.view !== 'home' || !next.section) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRouteFromPath(window.location.pathname, window.location.search, window.location.hash));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const role = profile?.role;

  // Automatically redirect ayurveez@gmail.com admin straight to the Admin Dashboard after Google login
  useEffect(() => {
    if (!authReady) return;
    const currentUid = user?.uid || null;
    const isFreshLogin = !prevUidRef.current && currentUid;
    if (currentUid && role === 'admin') {
      if (isFreshLogin && (route.view === 'home' || route.view === 'join_doctor' || route.view === 'find_doctor')) {
        navigate({ view: 'admin_dashboard', tab: 'overview' });
      }
      prevUidRef.current = currentUid;
    } else if (!currentUid) {
      prevUidRef.current = null;
    } else if (role) {
      prevUidRef.current = currentUid;
    }
  }, [authReady, user, role, route.view, navigate]);

  const requireSignInPrompt = (title: string, subtitle: string) => (
    <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-5">
      <div className="w-12 h-12 rounded-2xl bg-[#0D3B2E] text-[#D8B45F] flex items-center justify-center mx-auto">
        <LogIn className="w-6 h-6" />
      </div>
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">{title}</h1>
        <p className="text-sm text-[#355248]">{subtitle}</p>
      </div>
      <button
        type="button"
        onClick={() => void signInWithGoogle('patient')}
        className="px-7 py-3.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold cursor-pointer transition-colors"
      >
        Sign in with Google
      </button>
    </div>
  );

  const renderUnauthorized = (message: string) => (
    <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
      <ShieldAlert className="w-10 h-10 text-[#9E7420] mx-auto" />
      <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">Access restricted</h1>
      <p className="text-sm text-[#355248]">{message}</p>
      <button
        type="button"
        onClick={() => navigate({ view: 'home' })}
        className="px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
      >
        Back to Home
      </button>
    </div>
  );

  const renderView = () => {
    if (
      user &&
      role !== 'admin' &&
      (profile?.blocked === true || doctorProfile?.blocked === true)
    ) {
      const reason =
        profile?.blockedReason ||
        doctorProfile?.blockedReason ||
        'Your access has been locked by the Ayurveez Connect administrator.';
      return (
        <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-800 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">Account locked</h1>
            <p className="text-sm text-[#355248]">{reason}</p>
            <p className="text-xs text-[#4A645B]">
              For assistance, contact{' '}
              <a href="mailto:ayurveez@gmail.com" className="text-[#0D3B2E] font-semibold underline">
                ayurveez@gmail.com
              </a>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              navigate({ view: 'home' });
              void logout();
            }}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#D8B45F]" />
            <span>Sign out</span>
          </button>
        </div>
      );
    }

    if (!authReady && route.view !== 'home' && route.view !== 'privacy' && route.view !== 'terms') {
      return (
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-4">
          <div className="h-10 w-56 rounded-xl bg-[#F2EBD9] animate-pulse" />
          <div className="h-44 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
        </div>
      );
    }

    switch (route.view) {
      case 'home':
        return <HomePage navigate={navigate} scrollToSection={route.section} />;

      case 'find_doctor':
        return (
          <FindDoctorView
            onSelectDoctor={(slug) => navigate({ view: 'doctor_profile', slug })}
          />
        );

      case 'join_doctor':
        return <DoctorRegistrationView navigate={navigate} />;

      case 'doctor_profile':
        return <DoctorBookingPage slug={route.slug} navigate={navigate} />;

      case 'team_portal':
        return <TeamPortalView slug={route.slug} />;

      case 'my_appointments':
        if (!user) {
          return requireSignInPrompt(
            'Sign in to view appointments',
            'Use your Google account to see your booked teleconsultations and video links.'
          );
        }
        return <MyAppointmentsView navigate={navigate} />;

      case 'my_prescriptions':
        if (!user) {
          return requireSignInPrompt(
            'Sign in to view prescriptions',
            'Only doctor-approved prescriptions linked to your account are shown here.'
          );
        }
        return <MyPrescriptionsView />;

      case 'view_prescription':
        if (!user) {
          return requireSignInPrompt(
            'Sign in to view your prescription',
            'Please sign in with the Google account registered for this consultation to open, download, or print your prescription.'
          );
        }
        return (
          <SinglePrescriptionView
            prescriptionId={route.prescriptionId}
            navigate={navigate}
          />
        );

      case 'profile':
        if (!user) {
          return requireSignInPrompt(
            'Sign in to manage profile',
            'Update your contact details, age, gender, and preferred language.'
          );
        }
        return role === 'doctor' ? <DoctorProfileView /> : <ProfileView />;

      case 'doctor_clinics':
        if (!user) {
          return requireSignInPrompt(
            'Doctor sign-in required',
            'Sign in with Google to manage your clinics and schedule from your profile.'
          );
        }
        return role === 'doctor' ? <DoctorProfileView /> : <ProfileView />;

      case 'doctor_dashboard':
      case 'doctor_queue':
      case 'doctor_prescriptions':
      case 'doctor_link': {
        if (!user) {
          return requireSignInPrompt(
            'Doctor sign-in required',
            'Sign in with Google to access your clinic queue, booking link, and prescriptions.'
          );
        }
        const tabMap = {
          doctor_dashboard: 'dashboard',
          doctor_queue: 'queue',
          doctor_prescriptions: 'prescriptions',
          doctor_link: 'link',
        } as const;
        return (
          <DoctorDashboardView
            tab={tabMap[route.view]}
            navigate={navigate}
            onOpenConsultation={(appointment, pastVisits) => {
              setActiveConsultation({ appointment, pastVisits });
              navigate({ view: 'consultation', appointmentId: appointment.appointmentId });
            }}
          />
        );
      }

      case 'doctor_inventory':
        if (!user) {
          return requireSignInPrompt(
            'Doctor sign-in required',
            'Sign in with Google to manage your clinic inventory, billing slips, and stock reports.'
          );
        }
        if (role !== 'doctor' || !doctorProfile) {
          return renderUnauthorized(
            'Clinic inventory and billing are available only to registered Ayurveez Connect doctors.'
          );
        }
        if (doctorProfile.approvalStatus !== 'approved') {
          return (
            <DoctorDashboardView
              tab="dashboard"
              navigate={navigate}
              onOpenConsultation={(appointment, pastVisits) => {
                setActiveConsultation({ appointment, pastVisits });
                navigate({ view: 'consultation', appointmentId: appointment.appointmentId });
              }}
            />
          );
        }
        return <DoctorInventoryView doctor={doctorProfile} />;

      case 'doctor_team':
        if (!user) {
          return requireSignInPrompt(
            'Doctor sign-in required',
            'Sign in with Google to manage your clinic team and salary records.'
          );
        }
        if (!doctorProfile) {
          return renderUnauthorized(
            'Only registered doctors can access Team Manage.'
          );
        }
        if (doctorProfile.approvalStatus !== 'approved') {
          return (
            <DoctorDashboardView
              tab="dashboard"
              navigate={navigate}
              onOpenConsultation={(appointment, pastVisits) => {
                setActiveConsultation({ appointment, pastVisits });
                navigate({ view: 'consultation', appointmentId: appointment.appointmentId });
              }}
            />
          );
        }
        return <DoctorTeamView doctor={doctorProfile} />;

      case 'consultation':
        if (!user || !doctorProfile || doctorProfile.approvalStatus !== 'approved') {
          return renderUnauthorized(
            'Only approved doctors can open patient consultations and write prescriptions.'
          );
        }
        if (!activeConsultation) {
          return (
            <DoctorDashboardView
              tab="queue"
              navigate={navigate}
              onOpenConsultation={(appointment, pastVisits) => {
                setActiveConsultation({ appointment, pastVisits });
                navigate({ view: 'consultation', appointmentId: appointment.appointmentId });
              }}
            />
          );
        }
        if (!isAppointmentConfirmed(activeConsultation.appointment)) {
          return renderUnauthorized(
            'Consultation and prescription open only after payment is verified and the booking is confirmed by the Ayurveez admin team.'
          );
        }
        return (
          <ConsultationView
            appointment={activeConsultation.appointment}
            pastVisits={activeConsultation.pastVisits}
            doctor={doctorProfile}
            onBack={() => navigate({ view: 'doctor_queue' })}
            onApproved={() => {
              setActiveConsultation((prev) =>
                prev
                  ? {
                      ...prev,
                      appointment: { ...prev.appointment, status: 'done' },
                    }
                  : null
              );
            }}
          />
        );

      case 'admin_dashboard':
        if (!user) {
          return requireSignInPrompt(
            'Admin sign-in required',
            'Sign in with the ayurveez@gmail.com Google account to open the Dashboard.'
          );
        }
        if (role !== 'admin') {
          return renderUnauthorized(
            'Only the Ayurveez Connect administrator (ayurveez@gmail.com) can access the Dashboard.'
          );
        }
        return (
          <AdminGatewayConsole
            activeTab={route.tab || 'overview'}
            onChangeTab={(tab) => navigate({ view: 'admin_dashboard', tab })}
            onOpenDoctors={() => navigate({ view: 'admin_all' })}
            onOpenPendingDoctors={() => navigate({ view: 'admin_pending' })}
            onOpenPatients={() => navigate({ view: 'admin_patients' })}
            onOpenGoogleUsers={() => navigate({ view: 'admin_google_users' })}
          />
        );

      case 'admin_pending':
      case 'admin_all':
      case 'admin_patients':
      case 'admin_google_users':
        if (!user) {
          return requireSignInPrompt(
            'Admin sign-in required',
            'Sign in with the ayurveez@gmail.com Google account to open the admin dashboard.'
          );
        }
        if (role !== 'admin') {
          return renderUnauthorized(
            'Only the Ayurveez Connect administrator (ayurveez@gmail.com) can access the admin dashboard.'
          );
        }
        return (
          <AdminDashboardView
            mode={
              route.view === 'admin_pending'
                ? 'pending'
                : route.view === 'admin_patients'
                  ? 'patients'
                  : route.view === 'admin_google_users'
                    ? 'google_users'
                    : 'all'
            }
            onSwitchMode={(nextMode) =>
              navigate({
                view:
                  nextMode === 'pending'
                    ? 'admin_pending'
                    : nextMode === 'patients'
                      ? 'admin_patients'
                      : nextMode === 'google_users'
                        ? 'admin_google_users'
                        : 'admin_all',
              })
            }
            onOpenPayments={() => navigate({ view: 'admin_dashboard', tab: 'overview' })}
          />
        );

      case 'privacy':
        return <LegalPage type="privacy" onBack={() => navigate({ view: 'home' })} />;

      case 'terms':
        return <LegalPage type="terms" onBack={() => navigate({ view: 'home' })} />;

      default:
        return <HomePage navigate={navigate} />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6EE] text-[#102A22]">
      <ShellHeader
        route={route}
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
        navigate={navigate}
      />

      {authError && (
        <div className="no-print bg-rose-50 border-b border-rose-200 px-4 py-3">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 text-sm text-rose-800">
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              aria-label="Dismiss error"
              className="p-1 rounded-lg hover:bg-rose-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        <Suspense fallback={RouteLoadingFallback}>{renderView()}</Suspense>
      </main>

      <footer id="contact" className="no-print bg-[#0D3B2E] text-[#FAF6EE] pt-14 sm:pt-16 pb-8">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2">
            <h2 className="font-display text-3xl font-semibold text-[#FAF6EE]">
              {copy.contactTitle}
            </h2>
            <p className="text-sm text-[#D6E4DE]">
              Ayurveez Healthcare · Patient &amp; doctor onboarding support.
            </p>
          </div>

          <div className="space-y-3 text-sm text-[#E9F2EE]">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#D8B45F] mt-1 shrink-0" />
              <span>Vishnupuri Colony, Near Bengali Ashram, Gaya (823001), Bihar, India</span>
            </div>
            <div className="flex items-center gap-2.5 tabular-nums">
              <Phone className="w-4 h-4 text-[#D8B45F] shrink-0" />
              <span>+91-8271890090</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-[#D8B45F] shrink-0" />
              <a href="mailto:ayurveez@gmail.com" className="hover:text-[#D8B45F] transition-colors">
                ayurveez@gmail.com
              </a>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col items-start md:items-end justify-center gap-2 text-sm text-[#D6E4DE]">
            <p className="text-xs uppercase tracking-[0.18em] text-[#D8B45F] font-semibold">
              Ayurveez Connect
            </p>
            <p className="text-xs text-[#B6CFC5] md:text-right max-w-xs leading-relaxed">
              Verified Ayurvedic consultations, digital prescriptions, and clinic care — from home.
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 mt-10 pt-6 border-t border-[#FAF6EE]/15 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#B6CFC5]">
          <span>© {new Date().getFullYear()} Ayurveez Connect — Ayurvedic care, from home.</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate({ view: 'privacy' })}
              className="hover:text-[#D8B45F] cursor-pointer transition-colors"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigate({ view: 'terms' })}
              className="hover:text-[#D8B45F] cursor-pointer transition-colors"
            >
              Terms
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
