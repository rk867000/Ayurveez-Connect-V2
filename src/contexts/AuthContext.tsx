import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { triggerWelcomeEmail } from '../lib/firestoreService';
import type { DoctorPublic, Language, UserProfile, UserRole } from '../lib/types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  doctorProfile: DoctorPublic | null;
  authReady: boolean;
  authError: string | null;
  language: Language;
  setLanguage: (lang: Language) => void;
  signInWithGoogle: (intendedRole?: 'patient' | 'doctor') => Promise<UserProfile | null>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [doctorProfile, setDoctorProfile] = useState<DoctorPublic | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      return localStorage.getItem('ayurveez_connect_lang') === 'hi' ? 'hi' : 'en';
    } catch {
      return 'en';
    }
  });

  // Prevent concurrent getDoc/setDoc race between onAuthStateChanged and signInWithPopup
  const inFlightLoadsRef = useRef<Map<string, Promise<UserProfile | null>>>(new Map());
  const pendingRoleRef = useRef<'patient' | 'doctor' | undefined>(undefined);
  const authGenerationRef = useRef(0);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('ayurveez_connect_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadUserRecords = useCallback(
    async (firebaseUser: User, intendedRole?: 'patient' | 'doctor'): Promise<UserProfile | null> => {
      const uid = firebaseUser.uid;
      const existingPromise = inFlightLoadsRef.current.get(uid);
      if (existingPromise) {
        return existingPromise;
      }

      const genAtStart = authGenerationRef.current;
      const task = (async () => {
        const effectiveRole = intendedRole || pendingRoleRef.current;
        pendingRoleRef.current = undefined;

        const userRef = doc(db, 'users', uid);
        const userPath = `users/${uid}`;
        const isRuntimeAdmin =
          firebaseUser.emailVerified &&
          firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

        let snap;
        try {
          snap = await getDoc(userRef);
        } catch (firstErr) {
          const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
          const code = (firstErr as { code?: string })?.code || '';
          const isTransientOffline =
            code === 'unavailable' ||
            msg.includes('client is offline') ||
            msg.includes('unavailable');
          if (isTransientOffline) {
            await new Promise((r) => setTimeout(r, 1200));
            try {
              snap = await getDoc(userRef);
            } catch (retryErr) {
              handleFirestoreError(retryErr, OperationType.GET, userPath);
            }
          } else {
            handleFirestoreError(firstErr, OperationType.GET, userPath);
          }
        }

        let loadedProfile: UserProfile | null = null;

        if (snap.exists()) {
          loadedProfile = snap.data() as UserProfile;
          // Automatically promote verified ayurveez@gmail.com if created before admin email change
          if (isRuntimeAdmin && loadedProfile.role !== 'admin') {
            try {
              await updateDoc(userRef, {
                role: 'admin',
                blocked: false,
                blockedReason: '',
                updatedAt: serverTimestamp(),
              });
              loadedProfile = { ...loadedProfile, role: 'admin', blocked: false, blockedReason: '' };
            } catch (error) {
              handleFirestoreError(error, OperationType.UPDATE, userPath);
            }
          }
        } else {
          const assignedRole: UserRole = isRuntimeAdmin
            ? 'admin'
            : effectiveRole === 'doctor'
              ? 'doctor'
              : 'patient';

          const rawName = (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User').trim();
          const newDoc = {
            uid,
            displayName: (rawName || 'User').slice(0, 120),
            email: (firebaseUser.email || '').trim().slice(0, 200),
            photoURL: typeof firebaseUser.photoURL === 'string' ? firebaseUser.photoURL.slice(0, 600) : '',
            role: assignedRole,
            preferredLanguage: 'en' as Language,
            blocked: false,
            welcomeEmailSent: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          try {
            await setDoc(userRef, newDoc);
            loadedProfile = newDoc;
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, userPath);
          }

          // Send welcome email from ayurveez@gmail.com for new patient/doctor registrations
          if (!isRuntimeAdmin && newDoc.email) {
            void triggerWelcomeEmail({
              uid: newDoc.uid,
              email: newDoc.email,
              name: newDoc.displayName,
              role: assignedRole === 'doctor' ? 'doctor' : 'patient',
            }).then(async (sent) => {
              if (sent) {
                try {
                  await updateDoc(userRef, {
                    welcomeEmailSent: true,
                    updatedAt: serverTimestamp(),
                  });
                } catch {
                  // non-fatal
                }
              }
            });
          }
        }

        if (authGenerationRef.current !== genAtStart || auth.currentUser?.uid !== uid) {
          return null;
        }
        setProfile(loadedProfile);

        // Fetch doctor profile if user is a doctor or admin (to support dual view)
        try {
          const docSnap = await getDoc(doc(db, 'doctors', uid));
          if (authGenerationRef.current === genAtStart && auth.currentUser?.uid === uid) {
            setDoctorProfile(docSnap.exists() ? (docSnap.data() as DoctorPublic) : null);
          }
        } catch {
          if (authGenerationRef.current === genAtStart && auth.currentUser?.uid === uid) {
            setDoctorProfile(null);
          }
        }

        return loadedProfile;
      })();

      inFlightLoadsRef.current.set(uid, task);
      try {
        return await task;
      } finally {
        inFlightLoadsRef.current.delete(uid);
      }
    },
    []
  );

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          await loadUserRecords(firebaseUser);
          setAuthError(null);
        } catch (err) {
          console.error('Auth profile load failed:', err);
          setAuthError('Unable to load your account profile right now. Please try again.');
        }
      } else {
        setProfile(null);
        setDoctorProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadUserRecords]);

  const signInWithGoogle = useCallback(
    async (intendedRole?: 'patient' | 'doctor') => {
      setAuthError(null);
      pendingRoleRef.current = intendedRole;
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        const loaded = await loadUserRecords(cred.user, intendedRole);
        return loaded;
      } catch (err: unknown) {
        pendingRoleRef.current = undefined;
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return null;
        }
        if (code === 'auth/unauthorized-domain') {
          const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
          setAuthError(
            `Google sign-in is blocked for "${host}". Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains (project: ninth-primer-r71nt), then try again.`
          );
          return null;
        }
        const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
        setAuthError(msg);
        return null;
      }
    },
    [loadUserRecords]
  );

  const logout = useCallback(async () => {
    authGenerationRef.current += 1;
    inFlightLoadsRef.current.clear();
    setUser(null);
    setProfile(null);
    setDoctorProfile(null);
    await signOut(auth);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await loadUserRecords(auth.currentUser);
  }, [loadUserRecords]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        doctorProfile,
        authReady,
        authError,
        language,
        setLanguage,
        signInWithGoogle,
        logout,
        refreshProfile,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
