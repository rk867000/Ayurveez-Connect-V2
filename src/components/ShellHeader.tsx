import React, { useEffect } from 'react';
import {
  Menu,
  X,
  Leaf,
  Home,
  Search,
  Stethoscope,
  Info,
  Mail,
  LogIn,
  LogOut,
  CalendarDays,
  FileText,
  User,
  LayoutDashboard,
  Users,
  Link2,
  ShieldCheck,
  UserCheck,
  Settings,
  Package,
  CreditCard,
  UserPlus,
  ShoppingBag,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getCopy } from '../lib/i18n';
import { AYURVEEZ_PAY_CONFIG } from '../lib/types';

export type AppRoute =
  | { view: 'home'; section?: string }
  | { view: 'find_doctor' }
  | { view: 'join_doctor' }
  | { view: 'doctor_profile'; slug: string }
  | { view: 'my_appointments' }
  | { view: 'my_prescriptions' }
  | { view: 'view_prescription'; prescriptionId: string }
  | { view: 'profile' }
  | { view: 'doctor_dashboard' }
  | { view: 'doctor_queue' }
  | { view: 'doctor_prescriptions' }
  | { view: 'doctor_clinics' }
  | { view: 'doctor_link' }
  | { view: 'doctor_inventory' }
  | { view: 'doctor_team' }
  | { view: 'consultation'; appointmentId: string }
  | { view: 'admin_dashboard'; tab?: 'overview' | 'orders' | 'payments' | 'settings' | 'catalog' }
  | { view: 'admin_pending' }
  | { view: 'admin_all' }
  | { view: 'admin_patients' }
  | { view: 'admin_google_users' }
  | { view: 'team_portal'; slug: string }
  | { view: 'privacy' }
  | { view: 'terms' };

interface ShellHeaderProps {
  route: AppRoute;
  menuOpen: boolean;
  setMenuOpen: (v: boolean) => void;
  navigate: (next: AppRoute) => void;
}

export const ShellHeader: React.FC<ShellHeaderProps> = ({
  menuOpen,
  setMenuOpen,
  navigate,
}) => {
  const { user, profile, language, setLanguage, signInWithGoogle, logout } = useAuth();
  const copy = getCopy(language);
  const role = user && profile ? profile.role : 'visitor';

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, setMenuOpen]);

  const go = (next: AppRoute) => {
    setMenuOpen(false);
    navigate(next);
  };

  const handleSignIn = async () => {
    setMenuOpen(false);
    const loaded = await signInWithGoogle('patient');
    if (loaded?.role === 'admin') navigate({ view: 'admin_dashboard', tab: 'overview' });
    else if (loaded?.role === 'doctor') navigate({ view: 'doctor_dashboard' });
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    navigate({ view: 'home' });
    await logout();
  };

  return (
    <>
      {/* Clean Header: hamburger menu, logo text, Sign in button */}
      <header className="sticky top-0 z-40 h-16 bg-[#0D3B2E] text-[#FAF6EE] border-b border-[#C49A3B]/30 no-print">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#FAF6EE] hover:bg-[#134E3C] cursor-pointer transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'home' })}
              className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Leaf className="w-5 h-5 text-[#D8B45F] shrink-0" />
              <span className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#FAF6EE]">
                {copy.brand}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  if (role === 'admin') go({ view: 'admin_dashboard', tab: 'overview' });
                  else if (role === 'doctor') go({ view: 'doctor_dashboard' });
                  else go({ view: 'my_appointments' });
                }}
                className="px-4 py-2 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {role === 'admin'
                  ? 'Admin'
                  : role === 'doctor'
                    ? 'Dashboard'
                    : profile?.displayName?.split(' ')[0] || 'Account'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {copy.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Role-aware Hamburger Menu Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#09261E]/60 backdrop-blur-xs"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="relative w-80 max-w-[85vw] h-full bg-[#FAF6EE] text-[#102A22] shadow-2xl flex flex-col border-r border-[#E4D9BE]">
            <div className="px-5 py-4 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Leaf className="w-5 h-5 text-[#D8B45F] shrink-0" />
                <div className="min-w-0">
                  <div className="font-display text-xl font-semibold leading-tight truncate">
                    Ayurveez Connect
                  </div>
                  {user && profile?.email && (
                    <div className="text-[11px] text-[#D8B45F] truncate mt-0.5">
                      {profile.email}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {role === 'visitor' && (
                <>
                  <DrawerItem icon={<Home className="w-4 h-4" />} label="Home" onClick={() => go({ view: 'home' })} />
                  <DrawerItem icon={<Search className="w-4 h-4" />} label="Find a doctor" onClick={() => go({ view: 'find_doctor' })} />
                  <DrawerItem icon={<Stethoscope className="w-4 h-4" />} label="Join as doctor" onClick={() => go({ view: 'join_doctor' })} />
                  <DrawerItem icon={<Info className="w-4 h-4" />} label="About" onClick={() => go({ view: 'home', section: 'about' })} />
                  <DrawerItem icon={<Mail className="w-4 h-4" />} label="Contact" onClick={() => go({ view: 'home', section: 'contact' })} />
                  <div className="pt-2 mt-2 border-t border-[#E4D9BE]">
                    <DrawerItem icon={<LogIn className="w-4 h-4" />} label="Sign in" onClick={handleSignIn} accent />
                  </div>
                </>
              )}

              {role === 'patient' && (
                <>
                  <DrawerItem icon={<CalendarDays className="w-4 h-4" />} label="My appointments" onClick={() => go({ view: 'my_appointments' })} />
                  <DrawerItem icon={<FileText className="w-4 h-4" />} label="My prescriptions" onClick={() => go({ view: 'my_prescriptions' })} />
                  <DrawerItem icon={<Search className="w-4 h-4" />} label="Find a doctor" onClick={() => go({ view: 'find_doctor' })} />
                  <DrawerItem icon={<User className="w-4 h-4" />} label="Profile" onClick={() => go({ view: 'profile' })} />
                  <div className="pt-2 mt-2 border-t border-[#E4D9BE]">
                    <DrawerItem icon={<LogOut className="w-4 h-4" />} label="Sign out" onClick={handleSignOut} />
                  </div>
                </>
              )}

              {role === 'doctor' && (
                <>
                  <DrawerItem icon={<LayoutDashboard className="w-4 h-4" />} label="Dashboard" onClick={() => go({ view: 'doctor_dashboard' })} />
                  <DrawerItem icon={<Users className="w-4 h-4" />} label="Today's queue" onClick={() => go({ view: 'doctor_queue' })} />
                  <DrawerItem icon={<FileText className="w-4 h-4" />} label="Patients & Prescription" onClick={() => go({ view: 'doctor_prescriptions' })} />
                  <DrawerItem icon={<Package className="w-4 h-4" />} label="Inventory" onClick={() => go({ view: 'doctor_inventory' })} />
                  <DrawerItem icon={<UserPlus className="w-4 h-4" />} label="Team Manage" onClick={() => go({ view: 'doctor_team' })} />
                  <DrawerItem icon={<Link2 className="w-4 h-4" />} label="My link" onClick={() => go({ view: 'doctor_link' })} />
                  <DrawerItem icon={<User className="w-4 h-4" />} label="Profile" onClick={() => go({ view: 'profile' })} />
                  <div className="pt-2 mt-2 border-t border-[#E4D9BE]">
                    <DrawerItem icon={<LogOut className="w-4 h-4" />} label="Sign out" onClick={handleSignOut} />
                  </div>
                </>
              )}

              {role === 'admin' && (
                <>
                  <DrawerItem icon={<LayoutDashboard className="w-4 h-4" />} label="Dashboard" onClick={() => go({ view: 'admin_dashboard', tab: 'overview' })} />
                  <DrawerItem icon={<ShoppingBag className="w-4 h-4" />} label="Order Details" onClick={() => go({ view: 'admin_dashboard', tab: 'orders' })} />
                  <DrawerItem icon={<Package className="w-4 h-4" />} label="Catalog" onClick={() => go({ view: 'admin_dashboard', tab: 'catalog' })} />
                  <DrawerItem icon={<CreditCard className="w-4 h-4" />} label="Payment Gateway" onClick={() => go({ view: 'admin_dashboard', tab: 'payments' })} />
                  <a
                    href={AYURVEEZ_PAY_CONFIG.consoleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuOpen(false)}
                    className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-left text-[#0D3B2E] hover:bg-[#E3EFEA] transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 text-[#9E7420]" />
                    <span>Open AYURVEEZ PAY</span>
                  </a>
                  <DrawerItem icon={<UserCheck className="w-4 h-4" />} label="Pending doctors" onClick={() => go({ view: 'admin_pending' })} />
                  <DrawerItem icon={<ShieldCheck className="w-4 h-4" />} label="All doctors" onClick={() => go({ view: 'admin_all' })} />
                  <DrawerItem icon={<Users className="w-4 h-4" />} label="Patients" onClick={() => go({ view: 'admin_patients' })} />
                  <DrawerItem icon={<User className="w-4 h-4" />} label="Google Sign-Ins" onClick={() => go({ view: 'admin_google_users' })} />
                  <DrawerItem icon={<Settings className="w-4 h-4" />} label="Settings" onClick={() => go({ view: 'admin_dashboard', tab: 'settings' })} />
                  <div className="pt-2 mt-2 border-t border-[#E4D9BE]">
                    <DrawerItem icon={<LogOut className="w-4 h-4" />} label="Sign out" onClick={handleSignOut} />
                  </div>
                </>
              )}
            </nav>

            {/* English / Hindi Toggle inside drawer */}
            <div className="p-4 border-t border-[#E4D9BE] bg-[#F2EBD9]/50 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#355248]">Language / भाषा</span>
              <div className="flex rounded-lg overflow-hidden border border-[#0D3B2E]/20">
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    language === 'en' ? 'bg-[#0D3B2E] text-[#FAF6EE]' : 'bg-white text-[#0D3B2E]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('hi')}
                  className={`px-3 py-1.5 text-xs font-semibold cursor-pointer font-devanagari ${
                    language === 'hi' ? 'bg-[#0D3B2E] text-[#FAF6EE]' : 'bg-white text-[#0D3B2E]'
                  }`}
                >
                  हिंदी
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

const DrawerItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  accent?: boolean;
}> = ({ icon, label, onClick, accent }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-left cursor-pointer transition-colors ${
      accent
        ? 'bg-[#0D3B2E] text-[#FAF6EE] hover:bg-[#134E3C]'
        : 'text-[#102A22] hover:bg-[#E3EFEA]'
    }`}
  >
    <span className={accent ? 'text-[#D8B45F]' : 'text-[#0D3B2E]'}>{icon}</span>
    <span>{label}</span>
  </button>
);
