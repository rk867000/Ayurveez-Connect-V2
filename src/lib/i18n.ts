import type { Language } from './types';

export const COPY = {
  en: {
    brand: 'Ayurveez Connect',
    tagline: 'Ayurvedic care, from home.',
    taglineHi: 'घर बैठे आयुर्वेदिक परामर्श।',
    signIn: 'Sign in',
    signOut: 'Sign out',
    bookAppointment: 'Book Appointment',
    joinAsDoctor: 'Join as Doctor',
    heroLead:
      'Consult verified BAMS doctors over video or phone, get personalized diet and lifestyle guidance, and receive signed digital prescriptions.',
    howItWorksTitle: 'How it works',
    step1Title: 'Choose a verified doctor',
    step1Body: 'Browse approved Ayurvedic doctors or open a doctor’s personal booking link (/dr/name).',
    step2Title: 'Book a convenient slot',
    step2Body: 'Sign in with Google, pick your date and time, share symptoms securely, and give consent.',
    step3Title: 'Consult & get prescription',
    step3Body: 'Join by video or phone link, then download or print your signed digital prescription.',
    verifiedDoctorsTitle: 'Verified Ayurvedic Doctors',
    aboutTitle: 'About Ayurveez Connect',
    contactTitle: 'Contact',
    privacyTitle: 'Privacy Policy',
    termsTitle: 'Terms of Care',
  },
  hi: {
    brand: 'Ayurveez Connect',
    tagline: 'घर बैठे आयुर्वेदिक परामर्श।',
    taglineHi: 'Ayurvedic care, from home.',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    bookAppointment: 'अपॉइंटमेंट बुक करें',
    joinAsDoctor: 'डॉक्टर के रूप में जुड़ें',
    heroLead:
      'सत्यापित BAMS डॉक्टरों से वीडियो या फोन पर परामर्श लें, आहार-विहार सलाह पाएं और हस्ताक्षरित डिजिटल प्रिस्क्रिप्शन प्राप्त करें।',
    howItWorksTitle: 'यह कैसे काम करता है',
    step1Title: 'सत्यापित डॉक्टर चुनें',
    step1Body: 'स्वीकृत आयुर्वेदिक डॉक्टरों को देखें या डॉक्टर का बुकिंग लिंक (/dr/name) खोलें।',
    step2Title: 'सुविधाजनक समय बुक करें',
    step2Body: 'Google से साइन इन करें, तारीख और समय चुनें, लक्षण साझा करें और सहमति दें।',
    step3Title: 'परामर्श और प्रिस्क्रिप्शन',
    step3Body: 'वीडियो या फोन लिंक से जुड़ें और अपना हस्ताक्षरित डिजिटल प्रिस्क्रिप्शन प्राप्त करें।',
    verifiedDoctorsTitle: 'सत्यापित आयुर्वेदिक डॉक्टर',
    aboutTitle: 'Ayurveez Connect के बारे में',
    contactTitle: 'संपर्क करें',
    privacyTitle: 'गोपनीयता नीति',
    termsTitle: 'उपयोग की शर्तें',
  },
} as const;

export function getCopy(lang: Language) {
  return COPY[lang] || COPY.en;
}
