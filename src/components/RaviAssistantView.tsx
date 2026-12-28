import React, { useState, useMemo, useEffect } from 'react';
import { getQuestionSpecificQuickAnswers } from '../utils/prashnaQuickAnswers';
import {
  ShieldCheck,
  CheckCircle2,
  BookOpen,
  Stethoscope,
  Search,
  Printer,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  FileText,
  Info,
  RotateCcw,
  HelpCircle,
  AlertTriangle,
  X,
  Compass,
  BookmarkCheck,
} from 'lucide-react';
import {
  queryMedicalAssistant,
  getInstantClinicalAnalysis,
  getInvestigationReferenceDetails,
  searchShlokasWithAI,
  type AIShlokaSearchResult,
  type InvestigationReferenceGuide,
  type MedicalAnalysisResult,
} from '../services/geminiMedical';
import { CLINICAL_DISEASE_PRESETS } from '../data/clinicalDiseasePresets';
import { PrakritiAssessmentModal, type PrakritiAssessmentResult } from './PrakritiAssessmentModal';
import { PrescriptionPadView, type PrescriptionDoctorInfo } from './PrescriptionPadView';
import { DifferentialDiagnosisModal } from './DifferentialDiagnosisModal';
import type { SavedPrescriptionRecord } from '../utils/prescriptionArchive';

export interface MedicosInitialPatient {
  name?: string;
  contact?: string;
  address?: string;
  age?: string | number;
  gender?: 'Male' | 'Female' | 'Other' | '';
  symptoms?: string;
  notes?: string;
}

export interface MedicosPrescriptionActionPayload {
  result: MedicalAnalysisResult;
  patientName: string;
  patientAddress: string;
  patientContact: string;
  patientAge: string | number;
  patientGender: string;
  patientPrakriti: string;
  patientAgni: string;
  patientKostha: string;
  diseaseInput: string;
  selectedAcharya: string;
  confirmedMedicines: Record<string, boolean>;
  confirmedShodhana: Record<string, boolean>;
  confirmedInvestigations: Record<string, boolean>;
  confirmedModernMedicines: Record<string, boolean>;
}

export interface MedicosInitialSnapshot {
  result: MedicalAnalysisResult;
  patientAddress?: string;
  patientContact?: string;
  diseaseInput: string;
  selectedAcharya: string;
  confirmedMedicines: Record<string, boolean>;
  confirmedShodhana: Record<string, boolean>;
  confirmedInvestigations: Record<string, boolean>;
  confirmedModernMedicines: Record<string, boolean>;
  prakriti?: string;
  agni?: string;
  kostha?: string;
  openPadInitially?: boolean;
}

const getStoredData = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const setStoredData = <T,>(key: string, value: T): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
};

const ACHARYA_TABS = [
  { id: 'charaka', label: 'Charaka', text: 'Charaka Samhita' },
  { id: 'sushruta', label: 'Sushruta', text: 'Sushruta Samhita' },
  { id: 'vagbhata', label: 'Vagbhata', text: 'Ashtanga Hridaya' },
  { id: 'chakradatta', label: 'Chakradatta', text: 'Chakradatta' },
  { id: 'sharangadhara', label: 'Sharangadhara', text: 'Sharangadhara Samhita' },
];

export interface MedicosAssistantViewProps {
  isDark?: boolean;
  externalPresetId?: string | null;
  externalAcharyaId?: string | null;
  externalRecord?: SavedPrescriptionRecord | null;
  onClearExternalTriggers?: () => void;
  onSavePrescriptionToArchive?: (
    record: Omit<SavedPrescriptionRecord, 'id' | 'createdAt'>
  ) => void;
  onResetSignal?: number;
  initialPatient?: MedicosInitialPatient;
  initialSnapshot?: MedicosInitialSnapshot | null;
  doctorInfo?: PrescriptionDoctorInfo;
  onApprovePrescription?: (payload: MedicosPrescriptionActionPayload) => void | Promise<void>;
  approveBusy?: boolean;
  approveLabel?: string;
  onSaveDraftPrescription?: (payload: MedicosPrescriptionActionPayload) => void | Promise<void>;
  saveDraftBusy?: boolean;
  dateOverride?: string;
  customFooterNote?: string;
  hideHeading?: boolean;
}

export const RaviAssistantView: React.FC<MedicosAssistantViewProps> = ({
  isDark = false,
  externalPresetId = null,
  externalAcharyaId = null,
  externalRecord = null,
  onClearExternalTriggers,
  onSavePrescriptionToArchive,
  onResetSignal = 0,
  initialPatient,
  initialSnapshot = null,
  doctorInfo,
  onApprovePrescription,
  approveBusy = false,
  approveLabel = 'Approve & Send to Patient',
  onSaveDraftPrescription,
  saveDraftBusy = false,
  dateOverride,
  customFooterNote,
  hideHeading = false,
}) => {
  const isCheckupMode = Boolean(initialPatient || initialSnapshot);

  const savedMedicsDraft = useMemo(
    () => {
      if (isCheckupMode) {
        return {
          patientName: initialPatient?.name ?? '',
          patientAddress: initialSnapshot?.patientAddress ?? initialPatient?.address ?? '',
          patientContact: initialSnapshot?.patientContact ?? initialPatient?.contact ?? '',
          patientAge: initialPatient?.age ?? '',
          patientGender: initialPatient?.gender ?? 'Female',
          patientPrakriti: initialSnapshot?.prakriti || 'Vata-Pitta',
          patientAgni: initialSnapshot?.agni || 'Vishamagni',
          patientKostha: initialSnapshot?.kostha || 'Krura Kostha',
          selectedPresetId: initialSnapshot ? '' : 'amavata',
          diseaseInput: initialSnapshot?.diseaseInput || '',
          symptomsInput: initialPatient?.symptoms ?? '',
          durationInput: '',
          notesInput: initialPatient?.notes ?? '',
        };
      }
      return getStoredData<Record<string, any>>('ayurlife_medics_state', {
        patientName: '',
        patientAddress: '',
        patientContact: '',
        patientAge: '38',
        patientGender: 'Female',
        patientPrakriti: 'Vata-Pitta',
        patientAgni: 'Vishamagni',
        patientKostha: 'Krura Kostha',
        selectedPresetId: 'amavata',
        diseaseInput: 'Amavata (Rheumatoid Arthritis)',
        symptomsInput: '',
        durationInput: '',
        notesInput: '',
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [patientName, setPatientName] = useState<string>(savedMedicsDraft.patientName ?? '');
  const [patientAddress, setPatientAddress] = useState<string>(savedMedicsDraft.patientAddress ?? '');
  const [patientContact, setPatientContact] = useState<string>(savedMedicsDraft.patientContact ?? '');
  const [patientAge, setPatientAge] = useState<string | number>(savedMedicsDraft.patientAge ?? '38');
  const [patientGender, setPatientGender] = useState<'Male' | 'Female' | 'Other' | ''>(
    savedMedicsDraft.patientGender ?? 'Female'
  );
  const [patientPrakriti, setPatientPrakriti] = useState(savedMedicsDraft.patientPrakriti || 'Vata-Pitta');
  const [patientAgni, setPatientAgni] = useState<string>(savedMedicsDraft.patientAgni || 'Vishamagni');
  const [patientKostha, setPatientKostha] = useState<string>(savedMedicsDraft.patientKostha || 'Krura Kostha');
  const [isPrakritiModalOpen, setIsPrakritiModalOpen] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(savedMedicsDraft.selectedPresetId ?? 'amavata');

  const [diseaseInput, setDiseaseInput] = useState(
    savedMedicsDraft.diseaseInput ?? (isCheckupMode ? '' : 'Amavata (Rheumatoid Arthritis)')
  );
  const [symptomsInput, setSymptomsInput] = useState(savedMedicsDraft.symptomsInput ?? '');
  const [durationInput, setDurationInput] = useState(savedMedicsDraft.durationInput ?? '');
  const [notesInput, setNotesInput] = useState(savedMedicsDraft.notesInput ?? '');

  useEffect(() => {
    if (isCheckupMode) return;
    setStoredData('ayurlife_medics_state', {
      patientName,
      patientAddress,
      patientContact,
      patientAge,
      patientGender,
      patientPrakriti,
      patientAgni,
      patientKostha,
      selectedPresetId,
      diseaseInput,
      symptomsInput,
      durationInput,
      notesInput,
    });
  }, [
    isCheckupMode,
    patientName,
    patientAddress,
    patientContact,
    patientAge,
    patientGender,
    patientPrakriti,
    patientAgni,
    patientKostha,
    selectedPresetId,
    diseaseInput,
    symptomsInput,
    durationInput,
    notesInput,
  ]);

  const [isSearchingMedics, setIsSearchingMedics] = useState(false);
  const [medicsResult, setMedicsResult] = useState<MedicalAnalysisResult | null>(() => {
    if (initialSnapshot?.result) return initialSnapshot.result;
    return getInstantClinicalAnalysis({
      diseaseName:
        savedMedicsDraft.diseaseInput || (isCheckupMode ? '' : 'Amavata (Rheumatoid Arthritis)'),
      symptoms: savedMedicsDraft.symptomsInput || '',
      patientAge: Number(savedMedicsDraft.patientAge) || 38,
      patientGender: savedMedicsDraft.patientGender || 'Female',
      prakriti: `${savedMedicsDraft.patientPrakriti || 'Vata-Pitta'} (Agni: ${
        savedMedicsDraft.patientAgni || 'Vishamagni'
      }, Kostha: ${savedMedicsDraft.patientKostha || 'Krura Kostha'})`,
      agni: savedMedicsDraft.patientAgni || 'Vishamagni',
      kostha: savedMedicsDraft.patientKostha || 'Krura Kostha',
    });
  });

  const [notice, setNotice] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [isCopiedRx, setIsCopiedRx] = useState(false);
  const [isCopiedDDx, setIsCopiedDDx] = useState(false);
  const [selectedAcharya, setSelectedAcharya] = useState<string>(
    initialSnapshot?.selectedAcharya || 'charaka'
  );
  const [activeShlokaIndex, setActiveShlokaIndex] = useState<number>(0);
  const [showAllChikitsaShlokas, setShowAllChikitsaShlokas] = useState<boolean>(false);
  const [aiShlokaQuery, setAiShlokaQuery] = useState<string>(
    savedMedicsDraft.diseaseInput || (isCheckupMode ? savedMedicsDraft.symptomsInput || '' : 'Amavata (Rheumatoid Arthritis)')
  );
  const [isSearchingShlokaAI, setIsSearchingShlokaAI] = useState<boolean>(false);
  const [isShlokaAISourced, setIsShlokaAISourced] = useState<boolean>(false);
  const [confirmedMedicines, setConfirmedMedicines] = useState<Record<string, boolean>>(
    initialSnapshot?.confirmedMedicines || {}
  );
  const [confirmedShodhana, setConfirmedShodhana] = useState<Record<string, boolean>>(
    initialSnapshot?.confirmedShodhana || {}
  );
  const [confirmedInvestigations, setConfirmedInvestigations] = useState<Record<string, boolean>>(
    initialSnapshot?.confirmedInvestigations || {}
  );
  const [confirmedModernMedicines, setConfirmedModernMedicines] = useState<Record<string, boolean>>(
    initialSnapshot?.confirmedModernMedicines || {}
  );
  const [prashnaAnswers, setPrashnaAnswers] = useState<Record<number, string>>({});
  const [additionalPrashnaNote, setAdditionalPrashnaNote] = useState<string>('');
  const [isRefreshingPrashna, setIsRefreshingPrashna] = useState<boolean>(false);
  const [prashnaRefreshedBanner, setPrashnaRefreshedBanner] = useState<string | null>(null);
  const [activeInvestigationInfo, setActiveInvestigationInfo] =
    useState<InvestigationReferenceGuide | null>(null);
  const [showPrescriptionPad, setShowPrescriptionPad] = useState<boolean>(
    Boolean(initialSnapshot?.openPadInitially)
  );
  const [isDDxModalOpen, setIsDDxModalOpen] = useState(false);

  const showNotice = (type: 'info' | 'error' | 'success', text: string) => {
    setNotice({ type, text });
    if (type !== 'error') {
      setTimeout(() => {
        setNotice((cur) => (cur?.text === text ? null : cur));
      }, 4500);
    }
  };

  useEffect(() => {
    if (!activeInvestigationInfo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveInvestigationInfo(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeInvestigationInfo]);

  const applyAIShlokaToMedicsResult = (
    aiShloka: AIShlokaSearchResult,
    targetAcharyaKey: string
  ) => {
    setIsShlokaAISourced(Boolean(aiShloka.isLiveAI));
    setActiveShlokaIndex(0);
    setMedicsResult((prev) => {
      if (!prev) return prev;
      const acharyaNames: Record<string, string> = {
        charaka: 'Acharya Charaka (Charaka Samhita)',
        sushruta: 'Acharya Sushruta (Sushruta Samhita)',
        vagbhata: 'Acharya Vagbhata (Ashtanga Hridaya)',
        chakradatta: 'Acharya Chakrapani Datta (Chakradatta)',
        sharangadhara: 'Acharya Sharangadhara (Sharangadhara Samhita)',
      };
      const existingProtocols = prev.ayurvedicAnalysis.acharyaProtocols || {};
      const currentProto = existingProtocols[targetAcharyaKey];

      const updatedProto = {
        acharyaId: targetAcharyaKey,
        acharyaName:
          currentProto?.acharyaName ||
          acharyaNames[targetAcharyaKey] ||
          aiShloka.acharyaAuthority ||
          'Classical Samhita',
        sourceTextbook:
          aiShloka.diseaseShloka.sourceBook ||
          currentProto?.sourceTextbook ||
          'Classical Samhita',
        isDirectlyMentioned: true,
        mentionStatusNote:
          currentProto?.mentionStatusNote ||
          `Classical verse from ${aiShloka.diseaseShloka.sourceBook} (${aiShloka.diseaseShloka.chapterAndVerse}).`,
        clinicalPhilosophy:
          currentProto?.clinicalPhilosophy || aiShloka.diseaseShloka.meaning,
        diseaseReference: `${aiShloka.diseaseShloka.sourceBook} (${aiShloka.diseaseShloka.chapterAndVerse})`,
        shlokaReference: aiShloka.diseaseShloka,
        chikitsaSutra: aiShloka.chikitsaSutra || prev.ayurvedicAnalysis.chikitsaSutra,
        chikitsaSutraReference:
          aiShloka.chikitsaSutraReference ||
          `${aiShloka.diseaseShloka.sourceBook} (${aiShloka.diseaseShloka.chapterAndVerse})`,
        chikitsaShlokas:
          aiShloka.chikitsaShlokas && aiShloka.chikitsaShlokas.length > 0
            ? aiShloka.chikitsaShlokas
            : currentProto?.chikitsaShlokas || [],
        shamanaChikitsa: currentProto?.shamanaChikitsa || prev.ayurvedicAnalysis.shamanaChikitsa,
        shodhanaChikitsa: currentProto?.shodhanaChikitsa || prev.ayurvedicAnalysis.shodhanaChikitsa,
        paraSurgicalTherapy:
          currentProto?.paraSurgicalTherapy || prev.ayurvedicAnalysis.paraSurgicalTherapy,
      };

      return {
        ...prev,
        ayurvedicAnalysis: {
          ...prev.ayurvedicAnalysis,
          shlokaReference: aiShloka.diseaseShloka,
          chikitsaSutra: aiShloka.chikitsaSutra || prev.ayurvedicAnalysis.chikitsaSutra,
          chikitsaShlokas:
            aiShloka.chikitsaShlokas && aiShloka.chikitsaShlokas.length > 0
              ? aiShloka.chikitsaShlokas
              : prev.ayurvedicAnalysis.chikitsaShlokas,
          acharyaProtocols: {
            ...existingProtocols,
            [targetAcharyaKey]: updatedProto,
          },
        },
      };
    });
  };

  const handleSearchShlokaWithAI = async (customQuery?: string, customAcharya?: string) => {
    const queryToUse =
      (customQuery !== undefined ? customQuery : aiShlokaQuery).trim() ||
      diseaseInput.trim() ||
      symptomsInput.trim() ||
      medicsResult?.ayurvedicAnalysis.vyadhiVinischaya ||
      'Amavata';
    const acharyaToUse = customAcharya || selectedAcharya || 'charaka';

    setAiShlokaQuery(queryToUse);
    setIsSearchingShlokaAI(true);
    try {
      const aiRes = await searchShlokasWithAI(queryToUse, acharyaToUse);
      applyAIShlokaToMedicsResult(aiRes, acharyaToUse);
    } catch {
      showNotice('info', 'Showing classical Samhita library reference for this condition.');
    } finally {
      setIsSearchingShlokaAI(false);
    }
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    if (!presetId) return;
    const p = CLINICAL_DISEASE_PRESETS.find((d) => d.id === presetId);
    if (p) {
      setDiseaseInput(p.name);
      setAiShlokaQuery(p.name);
      setSymptomsInput('');
      setDurationInput('');
      setNotesInput('');
      setPatientAge('');
      setPrashnaAnswers({});
      setAdditionalPrashnaNote('');
      setPrashnaRefreshedBanner(null);
      setActiveShlokaIndex(0);
      setShowPrescriptionPad(false);

      const instantRes = getInstantClinicalAnalysis({
        diseaseName: p.name,
        symptoms: p.symptoms,
        prakriti: `${patientPrakriti} (Agni: ${patientAgni}, Kostha: ${patientKostha})`,
        agni: patientAgni,
        kostha: patientKostha,
      });
      setMedicsResult(instantRes);

      let targetAcharya = selectedAcharya;
      if (
        instantRes.ayurvedicAnalysis.acharyaProtocols &&
        instantRes.ayurvedicAnalysis.acharyaProtocols[selectedAcharya]?.isDirectlyMentioned === false
      ) {
        const firstDirect = Object.keys(instantRes.ayurvedicAnalysis.acharyaProtocols).find(
          (k) => instantRes.ayurvedicAnalysis.acharyaProtocols?.[k]?.isDirectlyMentioned
        );
        if (firstDirect) {
          targetAcharya = firstDirect;
          setSelectedAcharya(firstDirect);
        }
      }
      void handleSearchShlokaWithAI(p.name, targetAcharya);
    }
  };

  // Sync external navigation triggers (from Disease Directory, Acharyas, Saved Rx, or New Case)
  useEffect(() => {
    if (externalPresetId) {
      handleSelectPreset(externalPresetId);
      onClearExternalTriggers?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPresetId]);

  useEffect(() => {
    if (externalAcharyaId) {
      setSelectedAcharya(externalAcharyaId);
      setActiveShlokaIndex(0);
      setShowPrescriptionPad(false);
      onClearExternalTriggers?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalAcharyaId]);

  useEffect(() => {
    if (externalRecord) {
      setPatientName(externalRecord.patientName);
      setPatientAddress(externalRecord.patientAddress);
      setPatientContact(externalRecord.patientContact);
      setPatientAge(externalRecord.patientAge);
      setPatientGender(externalRecord.patientGender as 'Male' | 'Female' | 'Other' | '');
      setPatientPrakriti(externalRecord.patientPrakriti);
      setPatientAgni(externalRecord.patientAgni);
      setPatientKostha(externalRecord.patientKostha);
      setDiseaseInput(externalRecord.diseaseInput);
      setSelectedAcharya(externalRecord.selectedAcharya);
      setConfirmedMedicines(externalRecord.confirmedMedicines);
      setConfirmedShodhana(externalRecord.confirmedShodhana);
      setConfirmedInvestigations(externalRecord.confirmedInvestigations);
      setConfirmedModernMedicines(externalRecord.confirmedModernMedicines);
      setMedicsResult(externalRecord.result);
      setShowPrescriptionPad(true);
      onClearExternalTriggers?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalRecord]);

  useEffect(() => {
    if (onResetSignal > 0) {
      setSelectedPresetId('');
      setDiseaseInput('');
      setSymptomsInput('');
      setDurationInput('');
      setNotesInput('');
      setPatientName('');
      setPatientAddress('');
      setPatientContact('');
      setPatientAge('');
      setPrashnaAnswers({});
      setAdditionalPrashnaNote('');
      setPrashnaRefreshedBanner(null);
      setShowPrescriptionPad(false);
      showNotice('info', 'Started a fresh consultation sheet.');
    }
  }, [onResetSignal]);

  const handleClearAllFields = () => {
    setSelectedPresetId('');
    setDiseaseInput('');
    setSymptomsInput('');
    setDurationInput('');
    setNotesInput('');
    setPatientName('');
    setPatientAddress('');
    setPatientContact('');
    setPatientAge('');
    setNotice(null);
  };

  const handleFillPresetDefaultSymptoms = () => {
    if (!selectedPresetId) return;
    const p = CLINICAL_DISEASE_PRESETS.find((d) => d.id === selectedPresetId);
    if (p) {
      setSymptomsInput(p.symptoms);
      setDurationInput(p.typicalDuration);
    }
  };

  const handleSavePrakritiAssessment = (result: PrakritiAssessmentResult) => {
    setPatientPrakriti(result.prakriti);
    setPatientAgni(result.agni);
    setPatientKostha(result.kostha);
    showNotice('success', `Updated constitution: ${result.prakriti} · ${result.agni} · ${result.kostha}.`);
  };

  const initializeChecksFromResult = (res: MedicalAnalysisResult) => {
    const initChecks: Record<string, boolean> = {};
    res.ayurvedicAnalysis.shamanaChikitsa.forEach((m) => {
      initChecks[m.medicineName] = true;
    });
    if (res.ayurvedicAnalysis.acharyaProtocols) {
      Object.values(res.ayurvedicAnalysis.acharyaProtocols).forEach((proto) => {
        proto.shamanaChikitsa?.forEach((m) => {
          initChecks[m.medicineName] = true;
        });
      });
    }
    setConfirmedMedicines(initChecks);

    const initShodh: Record<string, boolean> = {};
    res.ayurvedicAnalysis.shodhanaChikitsa.forEach((s) => {
      initShodh[s.procedure] = true;
    });
    if (res.ayurvedicAnalysis.acharyaProtocols) {
      Object.values(res.ayurvedicAnalysis.acharyaProtocols).forEach((proto) => {
        proto.shodhanaChikitsa?.forEach((s) => {
          initShodh[s.procedure] = true;
        });
      });
    }
    setConfirmedShodhana(initShodh);

    const initInv: Record<string, boolean> = {};
    res.modernMedicineAnalysis.recommendedInvestigations.forEach((inv) => {
      const key = typeof inv === 'string' ? inv : inv.testName;
      initInv[key] = true;
    });
    setConfirmedInvestigations(initInv);

    const initModern: Record<string, boolean> = {};
    res.modernMedicineAnalysis.pharmacotherapyStandard.forEach((p) => {
      initModern[p.genericName] = true;
    });
    setConfirmedModernMedicines(initModern);
  };

  const handleExecuteMedicsSearch = async () => {
    if (!diseaseInput.trim() && !symptomsInput.trim()) {
      showNotice('error', 'Select a disease preset or enter a disease name before analyzing.');
      return;
    }
    setNotice(null);
    setIsSearchingMedics(true);
    setPrashnaAnswers({});
    setAdditionalPrashnaNote('');
    setPrashnaRefreshedBanner(null);

    try {
      const res = await queryMedicalAssistant({
        patientAge: patientAge ? Number(patientAge) || patientAge : undefined,
        patientGender: patientGender || undefined,
        prakriti: `${patientPrakriti} (Agni: ${patientAgni}, Kostha: ${patientKostha})`,
        agni: patientAgni,
        kostha: patientKostha,
        diseaseName: diseaseInput.trim() || undefined,
        symptoms:
          symptomsInput.trim() ||
          (diseaseInput
            ? `Suspected case of ${diseaseInput}. Classical Ayurvedic Shlokas, differential diagnosis inquiry and Modern Medicine therapeutics requested.`
            : ''),
        duration: durationInput.trim() || undefined,
        notes: notesInput.trim() || undefined,
      });
      setMedicsResult(res);
      setActiveShlokaIndex(0);
      initializeChecksFromResult(res);

      let targetAcharya = selectedAcharya;
      if (
        res.ayurvedicAnalysis.acharyaProtocols &&
        res.ayurvedicAnalysis.acharyaProtocols[selectedAcharya]?.isDirectlyMentioned === false
      ) {
        const firstDirect = Object.keys(res.ayurvedicAnalysis.acharyaProtocols).find(
          (k) => res.ayurvedicAnalysis.acharyaProtocols?.[k]?.isDirectlyMentioned
        );
        if (firstDirect) {
          targetAcharya = firstDirect;
          setSelectedAcharya(firstDirect);
        }
      }

      const shlokaSearchTerm =
        diseaseInput.trim() || res.ayurvedicAnalysis.vyadhiVinischaya || symptomsInput.trim();
      setAiShlokaQuery(shlokaSearchTerm);
      void handleSearchShlokaWithAI(shlokaSearchTerm, targetAcharya);
      showNotice('success', `Clinical analysis ready for ${res.ayurvedicAnalysis.vyadhiVinischaya}.`);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Unable to analyze case right now.';
      showNotice('error', message);
    } finally {
      setIsSearchingMedics(false);
    }
  };

  const handleSaveCurrentToArchive = () => {
    if (!medicsResult || !onSavePrescriptionToArchive) return;
    onSavePrescriptionToArchive({
      patientName,
      patientAddress,
      patientContact,
      patientAge,
      patientGender,
      patientPrakriti,
      patientAgni,
      patientKostha,
      diseaseInput,
      diagnosisTitle: medicsResult.ayurvedicAnalysis.vyadhiVinischaya || diseaseInput,
      selectedAcharya,
      confirmedMedicines,
      confirmedShodhana,
      confirmedInvestigations,
      confirmedModernMedicines,
      result: medicsResult,
    });
    showNotice('success', 'Prescription saved to local Clinic Archive.');
  };

  const handleCopyPrescription = () => {
    if (!medicsResult) return;
    const ageStr = patientAge ? `${patientAge}Y` : 'Adult';
    const patientHeaderParts = [
      patientName.trim() ? `Name: ${patientName.trim()}` : null,
      `${ageStr} / ${patientGender || 'Unspecified'}`,
      patientContact.trim() ? `Contact: ${patientContact.trim()}` : null,
      patientAddress.trim() ? `Address: ${patientAddress.trim()}` : null,
    ].filter(Boolean);
    const activeAcharyaProto = medicsResult.ayurvedicAnalysis.acharyaProtocols?.[selectedAcharya];
    const activeShloka =
      activeAcharyaProto?.shlokaReference || medicsResult.ayurvedicAnalysis.shlokaReference;
    const activeShamanaList =
      activeAcharyaProto?.shamanaChikitsa && activeAcharyaProto.shamanaChikitsa.length > 0
        ? activeAcharyaProto.shamanaChikitsa
        : medicsResult.ayurvedicAnalysis.shamanaChikitsa;

    const text = `AYURVEEZ B2B — DR. RAVI SHANKAR KUMAR, BAMS (U.A.U, U.K)
Ayurveez Healthcare, Vishnupuri Colony Near Bengali Ashram, Gaya (823001), Bihar | +91-8271890090
Patient: ${patientHeaderParts.join(' | ')} | Prakriti: ${patientPrakriti} (Agni: ${patientAgni}, Kostha: ${patientKostha})
Clinical Diagnosis: ${medicsResult.ayurvedicAnalysis.vyadhiVinischaya}
Classical Reference: ${activeShloka.sourceBook} (${activeShloka.chapterAndVerse})${
      activeAcharyaProto ? ` · ${activeAcharyaProto.acharyaName}` : ''
    }

--- AYURVEDIC SHAMANA CHIKITSA ---
${activeShamanaList
  .filter((m) => confirmedMedicines[m.medicineName] !== false)
  .map(
    (m, idx) =>
      `${idx + 1}. ${m.medicineName} (${m.category}) - Dose: ${m.dosage} | Anupana: ${m.anupana} | Timing: ${m.timing}`
  )
  .join('\n')}

--- PATHYA / DIET GUIDELINES ---
Beneficial (Pathya): ${medicsResult.ayurvedicAnalysis.pathyaApathya.pathyaAhara.join(', ')}
To Avoid (Apathya): ${medicsResult.ayurvedicAnalysis.pathyaApathya.apathyaAhara.join(', ')}

--- RECOMMENDED INVESTIGATIONS ---
${medicsResult.modernMedicineAnalysis.recommendedInvestigations
  .filter((inv) => {
    const key = typeof inv === 'string' ? inv : inv.testName;
    return confirmedInvestigations[key] !== false;
  })
  .map((inv) => (typeof inv === 'string' ? inv.replace(/^★\s*/, '').trim() : inv.testName))
  .join('\n')}

Signed: Dr. Ravi Shankar Kumar, BAMS (U.A.U, U.K)`;

    navigator.clipboard?.writeText(text);
    setIsCopiedRx(true);
    setTimeout(() => setIsCopiedRx(false), 2000);
  };

  const handleUpdatePrashnaAnswer = (idx: number, val: string) => {
    setPrashnaAnswers((prev) => ({ ...prev, [idx]: val }));
  };

  const handleRefreshWithPrashnaAnswers = async () => {
    if (!medicsResult) return;
    const questions = medicsResult.differentialDiagnosis?.suggestedClinicalQuestions || [];
    const answeredList: { question: string; answer: string }[] = [];

    questions.forEach((q, idx) => {
      const ans = prashnaAnswers[idx]?.trim();
      if (ans) answeredList.push({ question: q, answer: ans });
    });

    if (additionalPrashnaNote.trim()) {
      answeredList.push({
        question: 'Additional Patient History / Clinical Observation',
        answer: additionalPrashnaNote.trim(),
      });
    }

    if (answeredList.length === 0) {
      showNotice('error', 'Enter at least one patient response before refreshing the diagnosis.');
      return;
    }

    setIsRefreshingPrashna(true);
    setPrashnaRefreshedBanner(null);
    setNotice(null);

    try {
      const combinedNotes = [
        notesInput.trim(),
        `Prashna Pariksha Answers: ${answeredList
          .map((a) => `${a.question} -> ${a.answer}`)
          .join(' | ')}`,
      ]
        .filter(Boolean)
        .join('\n');

      const res = await queryMedicalAssistant({
        patientAge: patientAge ? Number(patientAge) || patientAge : undefined,
        patientGender: patientGender || undefined,
        prakriti: `${patientPrakriti} (Agni: ${patientAgni}, Kostha: ${patientKostha})`,
        agni: patientAgni,
        kostha: patientKostha,
        diseaseName: diseaseInput.trim() || undefined,
        symptoms:
          symptomsInput.trim() ||
          (diseaseInput
            ? `Suspected case of ${diseaseInput}. Refined with patient Prashna Pariksha answers.`
            : ''),
        duration: durationInput.trim() || undefined,
        notes: combinedNotes,
        prashnaAnswers: answeredList,
      });

      setMedicsResult(res);
      setConfirmedMedicines((prev) => {
        const next = { ...prev };
        res.ayurvedicAnalysis.shamanaChikitsa.forEach((m) => {
          if (next[m.medicineName] === undefined) next[m.medicineName] = true;
        });
        if (res.ayurvedicAnalysis.acharyaProtocols) {
          Object.values(res.ayurvedicAnalysis.acharyaProtocols).forEach((proto) => {
            proto.shamanaChikitsa?.forEach((m) => {
              if (next[m.medicineName] === undefined) next[m.medicineName] = true;
            });
          });
        }
        return next;
      });

      setPrashnaRefreshedBanner(
        `Diagnosis & protocol refreshed using ${answeredList.length} Prashna Pariksha response(s): ${res.ayurvedicAnalysis.vyadhiVinischaya}`
      );
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Unable to refresh diagnosis.';
      showNotice('error', message);
    } finally {
      setIsRefreshingPrashna(false);
    }
  };

  const handleCopyDifferentialQuestions = () => {
    if (!medicsResult?.differentialDiagnosis?.suggestedClinicalQuestions) return;
    const qList = medicsResult.differentialDiagnosis.suggestedClinicalQuestions
      .map((q, idx) => {
        const ans = prashnaAnswers[idx]?.trim();
        return `${idx + 1}. ${q}${ans ? `\n   Answer: ${ans}` : ''}`;
      })
      .join('\n');
    const ageStr = patientAge ? `${patientAge}Y` : 'Adult';
    const text = `AYURVEEZ B2B — PRASHNA PARIKSHA
Case: ${diseaseInput || medicsResult.ayurvedicAnalysis.vyadhiVinischaya}
Patient: ${patientName || 'Patient'} · ${ageStr} / ${patientGender || 'Unspecified'} · ${patientPrakriti}

${qList}

Dr. Ravi Shankar Kumar, BAMS (U.A.U, U.K)`;

    navigator.clipboard?.writeText(text);
    setIsCopiedDDx(true);
    setTimeout(() => setIsCopiedDDx(false), 2000);
  };

  const buildCurrentActionPayload = (): MedicosPrescriptionActionPayload | null => {
    if (!medicsResult) return null;
    return {
      result: medicsResult,
      patientName,
      patientAddress,
      patientContact,
      patientAge,
      patientGender,
      patientPrakriti,
      patientAgni,
      patientKostha,
      diseaseInput,
      selectedAcharya,
      confirmedMedicines,
      confirmedShodhana,
      confirmedInvestigations,
      confirmedModernMedicines,
    };
  };

  // Properly render Prescription Pad when toggled
  if (showPrescriptionPad && medicsResult) {
    const actionPayload = buildCurrentActionPayload();
    return (
      <PrescriptionPadView
        result={medicsResult}
        patientName={patientName}
        patientAddress={patientAddress}
        patientContact={patientContact}
        patientAge={patientAge}
        patientGender={patientGender}
        patientPrakriti={patientPrakriti}
        patientAgni={patientAgni}
        patientKostha={patientKostha}
        diseaseInput={diseaseInput}
        confirmedMedicines={confirmedMedicines}
        confirmedShodhana={confirmedShodhana}
        confirmedInvestigations={confirmedInvestigations}
        confirmedModernMedicines={confirmedModernMedicines}
        selectedAcharya={selectedAcharya}
        onBack={() => setShowPrescriptionPad(false)}
        onSaveToArchive={onSavePrescriptionToArchive ? handleSaveCurrentToArchive : undefined}
        onApproveAndSend={
          onApprovePrescription && actionPayload
            ? () => onApprovePrescription(actionPayload)
            : undefined
        }
        approveBusy={approveBusy}
        approveLabel={approveLabel}
        backLabel={isCheckupMode ? 'Back to Diagnosis & Protocols' : 'Back to Workspace'}
        dateOverride={dateOverride}
        doctorInfo={doctorInfo}
        customFooterNote={customFooterNote}
        isEmbedded={isCheckupMode}
        isDark={isDark}
      />
    );
  }

  const activeAcharyaProto = medicsResult?.ayurvedicAnalysis.acharyaProtocols?.[selectedAcharya];
  const displayShloka =
    activeAcharyaProto?.shlokaReference || medicsResult?.ayurvedicAnalysis.shlokaReference;
  const displayChikitsaSutra =
    activeAcharyaProto?.chikitsaSutra || medicsResult?.ayurvedicAnalysis.chikitsaSutra;
  const displayChikitsaSutraRef =
    activeAcharyaProto?.chikitsaSutraReference ||
    (displayShloka ? `${displayShloka.sourceBook} (${displayShloka.chapterAndVerse})` : '');
  const displayChikitsaShlokas =
    activeAcharyaProto?.chikitsaShlokas && activeAcharyaProto.chikitsaShlokas.length > 0
      ? activeAcharyaProto.chikitsaShlokas
      : medicsResult?.ayurvedicAnalysis.chikitsaShlokas || [];
  const displayShamana =
    activeAcharyaProto?.shamanaChikitsa && activeAcharyaProto.shamanaChikitsa.length > 0
      ? activeAcharyaProto.shamanaChikitsa
      : medicsResult?.ayurvedicAnalysis.shamanaChikitsa || [];
  const displayShodhana =
    activeAcharyaProto?.shodhanaChikitsa && activeAcharyaProto.shodhanaChikitsa.length > 0
      ? activeAcharyaProto.shodhanaChikitsa
      : medicsResult?.ayurvedicAnalysis.shodhanaChikitsa || [];
  const displayParaSurgical =
    activeAcharyaProto?.paraSurgicalTherapy || medicsResult?.ayurvedicAnalysis.paraSurgicalTherapy;

  const currentCarouselShloka =
    displayChikitsaShlokas[Math.min(activeShlokaIndex, Math.max(0, displayChikitsaShlokas.length - 1))];

  const inputCls =
    'w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 transition-colors';

  const labelCls =
    'block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1';

  return (
    <div className={`${hideHeading ? 'space-y-6' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8'}`}>
      {/* Compact Editorial Clinic Heading */}
      {!hideHeading && (
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
              Ayurveez Healthcare · Gaya, Bihar
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.08]">
              BAMS Clinical Workspace
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Classical Samhita shlokas, Acharya-wise Chikitsa protocols, differential diagnosis, integrative investigations, and print-ready prescriptions for Dr. Ravi Shankar Kumar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsPrakritiModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
            >
              <Compass className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Prakriti Assessment</span>
            </button>

            {medicsResult && (
              <button
                type="button"
                onClick={() => setShowPrescriptionPad(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Open Prescription Pad</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Inline Feedback Banner (replaces window.alert) */}
      {notice && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            notice.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
              : notice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Case Intake Panel */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/30">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Patient Case Sheet &amp; Clinical Intake
            </h2>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <button
              type="button"
              onClick={handleClearAllFields}
              className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear sheet</span>
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Row 1: Patient Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-3">
              <label className={labelCls}>Patient Name</label>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Full name"
                className={inputCls}
              />
            </div>
            <div className="lg:col-span-2">
              <label className={labelCls}>Contact</label>
              <input
                type="tel"
                value={patientContact}
                onChange={(e) => setPatientContact(e.target.value)}
                placeholder="+91-..."
                className={inputCls}
              />
            </div>
            <div className="lg:col-span-3">
              <label className={labelCls}>Address</label>
              <input
                type="text"
                value={patientAddress}
                onChange={(e) => setPatientAddress(e.target.value)}
                placeholder="City / Colony"
                className={inputCls}
              />
            </div>
            <div className="lg:col-span-2">
              <label className={labelCls}>Age (Years)</label>
              <input
                type="text"
                inputMode="numeric"
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
                placeholder="e.g. 38"
                className={`${inputCls} tabular-nums`}
              />
            </div>
            <div className="lg:col-span-2">
              <label className={labelCls}>Gender</label>
              <select
                value={patientGender}
                onChange={(e) => setPatientGender(e.target.value as 'Male' | 'Female' | 'Other' | '')}
                className={inputCls}
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
                <option value="">Unspecified</option>
              </select>
            </div>
          </div>

          {/* Row 2: Disease Preset + Custom Disease + Constitution Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4">
              <label className={labelCls}>A–Z Disease Preset ({CLINICAL_DISEASE_PRESETS.length})</label>
              <select
                value={selectedPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className={inputCls}
              >
                <option value="">Select classical or modern preset...</option>
                {CLINICAL_DISEASE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-4">
              <label className={labelCls}>Disease / Provisional Diagnosis</label>
              <input
                type="text"
                value={diseaseInput}
                onChange={(e) => setDiseaseInput(e.target.value)}
                placeholder="e.g. Amavata, Prameha, PCOS..."
                className={inputCls}
              />
            </div>
            <div className="lg:col-span-4">
              <label className={labelCls}>Constitution (Prakriti · Agni · Kostha)</label>
              <button
                type="button"
                onClick={() => setIsPrakritiModalOpen(true)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-emerald-600 text-left text-sm text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span className="truncate">
                  {patientPrakriti} · {patientAgni} · {patientKostha}
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                  Assess
                </span>
              </button>
            </div>
          </div>

          {/* Row 3: Symptoms, Duration, Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Chief complaint and duration
                </label>
                {selectedPresetId && (
                  <button
                    type="button"
                    onClick={handleFillPresetDefaultSymptoms}
                    className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Fill typical symptoms
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={symptomsInput}
                onChange={(e) => setSymptomsInput(e.target.value)}
                placeholder="Optional: describe pain, stiffness, fever, bowel habits, lab reports..."
                className={inputCls}
              />
            </div>
            <div className="lg:col-span-2">
              <label className={labelCls}>Duration</label>
              <input
                type="text"
                value={durationInput}
                onChange={(e) => setDurationInput(e.target.value)}
                placeholder="e.g. 6 months"
                className={inputCls}
              />
            </div>
            <div className="lg:col-span-4">
              <label className={labelCls}>Clinical Notes / Comorbidities</label>
              <textarea
                rows={2}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Current medications, allergies, BP/sugar readings..."
                className={inputCls}
              />
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select any preset or enter custom complaints to compute classical &amp; modern protocols.
            </p>
            <button
              type="button"
              onClick={handleExecuteMedicsSearch}
              disabled={isSearchingMedics}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
            >
              {isSearchingMedics ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Analyzing Case...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Analyze Clinical Case</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Results Area */}
      {medicsResult && (
        <div className="space-y-8">
          {/* Diagnosis Summary Strip */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  Vyadhi Vinischaya
                </span>
                <span>·</span>
                <span>{patientPrakriti}</span>
                <span>·</span>
                <span>{patientAgni}</span>
                <span>·</span>
                <span>{patientKostha}</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white tracking-tight">
                {medicsResult.ayurvedicAnalysis.vyadhiVinischaya}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Dosha: <span className="text-slate-900 dark:text-slate-200 font-medium">{medicsResult.ayurvedicAnalysis.doshaDushya.dosha}</span>
                <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                Dushya: <span className="text-slate-900 dark:text-slate-200 font-medium">{medicsResult.ayurvedicAnalysis.doshaDushya.dushya}</span>
                <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                Srotas: <span className="text-slate-900 dark:text-slate-200 font-medium">{medicsResult.ayurvedicAnalysis.doshaDushya.srotas}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsDDxModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>DDx Protocol</span>
              </button>

              <button
                type="button"
                onClick={handleCopyPrescription}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
              >
                {isCopiedRx ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{isCopiedRx ? 'Copied Rx' : 'Copy Rx'}</span>
              </button>

              {onSavePrescriptionToArchive && (
                <button
                  type="button"
                  onClick={handleSaveCurrentToArchive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
                >
                  <BookmarkCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Save Rx</span>
                </button>
              )}

              {onSaveDraftPrescription && (
                <button
                  type="button"
                  disabled={saveDraftBusy}
                  onClick={() => {
                    const p = buildCurrentActionPayload();
                    if (p) void onSaveDraftPrescription(p);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <BookmarkCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>{saveDraftBusy ? 'Saving...' : 'Save Draft'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowPrescriptionPad(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Prescription Pad</span>
              </button>

              {onApprovePrescription && (
                <button
                  type="button"
                  disabled={approveBusy}
                  onClick={() => {
                    const p = buildCurrentActionPayload();
                    if (p) void onApprovePrescription(p);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{approveBusy ? 'Saving...' : approveLabel}</span>
                </button>
              )}
            </div>
          </section>

          {/* Acharya Authority Tabs + Samhita Shloka Search */}
          <section className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-thin">
                {ACHARYA_TABS.map((tab) => {
                  const active = selectedAcharya === tab.id;
                  const proto = medicsResult.ayurvedicAnalysis.acharyaProtocols?.[tab.id];
                  const isIndirect = proto?.isDirectlyMentioned === false;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setSelectedAcharya(tab.id);
                        setActiveShlokaIndex(0);
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                      title={isIndirect ? `${tab.label} (correlated classical reference)` : tab.text}
                    >
                      {tab.label}
                      {isIndirect ? ' *' : ''}
                    </button>
                  );
                })}
              </div>

              {/* Compact Samhita Shloka Lookup */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearchShlokaWithAI();
                }}
                className="flex items-center gap-2 w-full md:w-auto"
              >
                <input
                  type="text"
                  value={aiShlokaQuery}
                  onChange={(e) => setAiShlokaQuery(e.target.value)}
                  placeholder="Lookup Samhita shloka..."
                  className="flex-1 md:w-64 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={isSearchingShlokaAI}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-50"
                >
                  {isSearchingShlokaAI ? 'Searching...' : 'Find Shloka'}
                </button>
              </form>
            </div>

            {activeAcharyaProto?.mentionStatusNote && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {activeAcharyaProto.acharyaName}
                </span>
                {' · '}
                {activeAcharyaProto.mentionStatusNote}
              </p>
            )}

            {/* Primary Classical Shloka & Chikitsa Sutra Card */}
            {displayShloka && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/30">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <BookOpen className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>Classical Reference &amp; Chikitsa Sutra</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span>
                      {displayShloka.sourceBook} · {displayShloka.chapterAndVerse}
                    </span>
                    {isShlokaAISourced && (
                      <>
                        <span>·</span>
                        <span className="font-sans text-emerald-700 dark:text-emerald-400 font-medium">
                          Live search
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 space-y-3">
                    <p className="font-devanagari text-lg sm:text-xl leading-relaxed text-slate-900 dark:text-white">
                      {displayShloka.shlokaSanskrit}
                    </p>
                    <p className="text-xs italic text-slate-500 dark:text-slate-400 leading-relaxed">
                      {displayShloka.shlokaTransliteration}
                    </p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
                      {displayShloka.meaning}
                    </p>
                  </div>

                  <div className="lg:col-span-5 lg:border-l lg:border-slate-200 lg:dark:border-slate-800 lg:pl-6 space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Chikitsa Sutra
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      {displayChikitsaSutra}
                    </p>
                    {displayChikitsaSutraRef && (
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Ref: {displayChikitsaSutraRef}
                      </p>
                    )}

                    {/* Multi-shloka Carousel Controls */}
                    {displayChikitsaShlokas.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Therapeutic Shlokas ({displayChikitsaShlokas.length})
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowAllChikitsaShlokas((v) => !v)}
                              className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer mr-1"
                            >
                              {showAllChikitsaShlokas ? 'Single view' : 'View all'}
                            </button>
                            {!showAllChikitsaShlokas && (
                              <>
                                <button
                                  type="button"
                                  aria-label="Previous shloka"
                                  onClick={() =>
                                    setActiveShlokaIndex((i) =>
                                      i === 0 ? displayChikitsaShlokas.length - 1 : i - 1
                                    )
                                  }
                                  className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums px-1">
                                  {activeShlokaIndex + 1}/{displayChikitsaShlokas.length}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Next shloka"
                                  onClick={() =>
                                    setActiveShlokaIndex(
                                      (i) => (i + 1) % displayChikitsaShlokas.length
                                    )
                                  }
                                  className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {!showAllChikitsaShlokas && currentCarouselShloka && (
                          <div className="space-y-1.5 text-xs">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {currentCarouselShloka.title}
                            </div>
                            <div className="font-devanagari text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                              {currentCarouselShloka.shlokaSanskrit}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {currentCarouselShloka.reference}
                            </div>
                            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                              {currentCarouselShloka.meaning}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {showAllChikitsaShlokas && displayChikitsaShlokas.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 bg-slate-50/40 dark:bg-slate-800/20">
                    {displayChikitsaShlokas.map((s, idx) => (
                      <div key={idx} className="px-6 py-4 space-y-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            {s.title}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {s.reference}
                          </span>
                        </div>
                        <p className="font-devanagari text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                          {s.shlokaSanskrit}
                        </p>
                        <p className="text-xs italic text-slate-500 dark:text-slate-400">
                          {s.shlokaTransliteration}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {s.meaning}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Split Clinical Workbench: Ayurvedic Protocols & Modern Medicine */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
            {/* LEFT: Ayurvedic Management */}
            <div className="xl:col-span-7 space-y-6">
              {/* Shamana Chikitsa Table */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/30">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Shamana Chikitsa
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tick formulations to include on the official prescription pad
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {displayShamana.filter((m) => confirmedMedicines[m.medicineName] !== false).length}/
                    {displayShamana.length} selected
                  </span>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {displayShamana.map((med, idx) => {
                    const checked = confirmedMedicines[med.medicineName] !== false;
                    return (
                      <label
                        key={`${med.medicineName}-${idx}`}
                        className="flex items-start gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setConfirmedMedicines((prev) => ({
                              ...prev,
                              [med.medicineName]: e.target.checked,
                            }))
                          }
                          className="mt-1 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {med.medicineName}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {med.category}
                            </span>
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-300">
                            <span className="font-medium">Dose:</span> {med.dosage}
                            <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                            <span className="font-medium">Anupana:</span> {med.anupana}
                            <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                            <span className="font-medium">Timing:</span> {med.timing}
                          </div>
                          {med.indications && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                              {med.indications}
                            </p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </section>

              {/* Shodhana / Panchakarma */}
              {displayShodhana.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Shodhana &amp; Panchakarma Protocol
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {displayShodhana.map((sh, idx) => {
                      const checked = confirmedShodhana[sh.procedure] !== false;
                      return (
                        <label
                          key={`${sh.procedure}-${idx}`}
                          className="flex items-start gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setConfirmedShodhana((prev) => ({
                                ...prev,
                                [sh.procedure]: e.target.checked,
                              }))
                            }
                            className="mt-1 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                          />
                          <div className="flex-1 space-y-0.5 text-xs">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {sh.procedure}
                            </div>
                            <div className="text-slate-700 dark:text-slate-300">
                              {sh.details}
                            </div>
                            {sh.indication && (
                              <div className="text-slate-500 dark:text-slate-400 pt-0.5">
                                Indication: {sh.indication}
                              </div>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  {displayParaSurgical && (
                    <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 bg-slate-50/40 dark:bg-slate-800/20 space-y-0.5">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Para-surgical ({displayParaSurgical.therapyName}):
                        </span>{' '}
                        {displayParaSurgical.procedureNotes}
                      </div>
                      {displayParaSurgical.siteAndInstruments && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Site &amp; instruments: {displayParaSurgical.siteAndInstruments}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Pathya & Apathya */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Pathya &amp; Apathya (Diet &amp; Lifestyle)
                  </h3>
                </div>
                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Pathya (Recommended)
                    </div>
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-300 list-disc pl-4">
                      {medicsResult.ayurvedicAnalysis.pathyaApathya.pathyaAhara.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                      Apathya (Avoid)
                    </div>
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-300 list-disc pl-4">
                      {medicsResult.ayurvedicAnalysis.pathyaApathya.apathyaAhara.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            </div>

            {/* RIGHT: Modern Medicine Correlation */}
            <div className="xl:col-span-5 space-y-6">
              {/* Provisional Modern Diagnosis */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Modern Medicine Correlation
                  </h3>
                </div>
                <div className="p-5 space-y-3 text-xs">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                      Provisional Diagnosis
                    </span>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                      {medicsResult.modernMedicineAnalysis.diagnosisDifferential[0] || diseaseInput}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                      Pathophysiology
                    </span>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                      {medicsResult.modernMedicineAnalysis.pathophysiologySummary}
                    </p>
                  </div>
                </div>
              </section>

              {/* Recommended Investigations */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Recommended Investigations
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Click info for normal ranges
                  </span>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {medicsResult.modernMedicineAnalysis.recommendedInvestigations.map((inv, idx) => {
                    const name = typeof inv === 'string' ? inv : inv.testName;
                    const cleanName = name.replace(/^★\s*/g, '').trim();
                    const checked = confirmedInvestigations[name] !== false;
                    return (
                      <div
                        key={`${name}-${idx}`}
                        className="flex items-center justify-between gap-2 px-5 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer text-xs text-slate-800 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setConfirmedInvestigations((prev) => ({
                                ...prev,
                                [name]: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                          />
                          <span className="truncate">{cleanName}</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveInvestigationInfo(
                              getInvestigationReferenceDetails(cleanName)
                            )
                          }
                          aria-label={`View normal values for ${cleanName}`}
                          className="p-1 rounded text-slate-400 hover:text-sky-700 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer shrink-0 transition-colors"
                        >
                          <Info className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Standard Pharmacotherapy */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Standard Pharmacotherapy Reference
                  </h3>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {medicsResult.modernMedicineAnalysis.pharmacotherapyStandard.map((pharm, idx) => {
                    const checked = confirmedModernMedicines[pharm.genericName] !== false;
                    return (
                      <label
                        key={`${pharm.genericName}-${idx}`}
                        className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setConfirmedModernMedicines((prev) => ({
                              ...prev,
                              [pharm.genericName]: e.target.checked,
                            }))
                          }
                          className="mt-1 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0 text-xs space-y-0.5">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {pharm.genericName}
                          </div>
                          <div className="text-slate-600 dark:text-slate-400">
                            {pharm.drugClass} · {pharm.standardRegimen}
                          </div>
                          {pharm.cautionOrMonitoring && (
                            <div className="text-slate-500 dark:text-slate-400">
                              Monitoring: {pharm.cautionOrMonitoring}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </section>

              {/* Red Flags */}
              {medicsResult.modernMedicineAnalysis.redFlagsAndEmergency.length > 0 && (
                <section className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20 p-5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-800 dark:text-rose-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Red Flags &amp; Referral Indications</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-rose-900 dark:text-rose-200 list-disc pl-4">
                    {medicsResult.modernMedicineAnalysis.redFlagsAndEmergency.map((flag, i) => (
                      <li key={i}>{flag}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>

          {/* Inline Differential Diagnosis & Prashna Pariksha */}
          {medicsResult.differentialDiagnosis && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/30">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Prashna Pariksha &amp; Differential Inquiry
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Record patient responses to refine Sama/Nirama staging and treatment choices
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyDifferentialQuestions}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {isCopiedDDx ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopiedDDx ? 'Copied' : 'Copy Questions'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDDxModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer hover:opacity-90"
                  >
                    Full DDx Matrix
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-4">
                {prashnaRefreshedBanner && (
                  <div className="px-4 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    <span>{prashnaRefreshedBanner}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {medicsResult.differentialDiagnosis.suggestedClinicalQuestions.map((q, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 space-y-2.5"
                    >
                      <div className="flex items-start gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                        <span className="font-mono text-emerald-700 dark:text-emerald-400 shrink-0">
                          {idx + 1}.
                        </span>
                        <span>{q}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pl-5">
                        {getQuestionSpecificQuickAnswers(q).map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() =>
                              handleUpdatePrashnaAnswer(
                                idx,
                                prashnaAnswers[idx] ? `${prashnaAnswers[idx]}; ${chip}` : chip
                              )
                            }
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 text-[11px] text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer transition-colors"
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>
                      <div className="pl-5">
                        <input
                          type="text"
                          value={prashnaAnswers[idx] || ''}
                          onChange={(e) => handleUpdatePrashnaAnswer(idx, e.target.value)}
                          placeholder="Patient's response..."
                          className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <input
                    type="text"
                    value={additionalPrashnaNote}
                    onChange={(e) => setAdditionalPrashnaNote(e.target.value)}
                    placeholder="Additional clinical observation from Prashna Pariksha..."
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={handleRefreshWithPrashnaAnswers}
                    disabled={isRefreshingPrashna}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingPrashna ? 'animate-spin' : ''}`} />
                    <span>
                      {isRefreshingPrashna ? 'Refreshing...' : 'Update Diagnosis & Protocol'}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Modals */}
      <PrakritiAssessmentModal
        isOpen={isPrakritiModalOpen}
        onClose={() => setIsPrakritiModalOpen(false)}
        onSave={handleSavePrakritiAssessment}
        isDark={isDark}
      />

      <DifferentialDiagnosisModal
        isOpen={isDDxModalOpen}
        onClose={() => setIsDDxModalOpen(false)}
        result={medicsResult}
        activeDiseaseName={diseaseInput || medicsResult?.ayurvedicAnalysis.vyadhiVinischaya || ''}
        prashnaAnswers={prashnaAnswers}
        onUpdatePrashnaAnswer={handleUpdatePrashnaAnswer}
        onSubmitPrashnaAnswers={handleRefreshWithPrashnaAnswers}
        isRefreshingPrashna={isRefreshingPrashna}
        isDark={isDark}
      />

      {/* Investigation Reference Modal */}
      {activeInvestigationInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveInvestigationInfo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                  Diagnostic Reference Guide
                </p>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {activeInvestigationInfo.testName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveInvestigationInfo(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto scrollbar-thin">
              <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 block">
                  Normal Reference Range
                </span>
                <p className="text-sm font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {activeInvestigationInfo.normalRange}
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                  Clinical Purpose
                </span>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {activeInvestigationInfo.clinicalPurpose}
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                  Interpretation by Range
                </span>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {activeInvestigationInfo.interpretations.map((interp, i) => (
                    <div key={i} className="p-3.5 bg-white dark:bg-slate-900 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {interp.valueRange}
                        </span>
                        <span
                          className={`text-[11px] font-medium capitalize ${
                            interp.severity === 'normal'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : interp.severity === 'borderline'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {interp.severity}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {interp.indication}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end bg-slate-50/60 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setActiveInvestigationInfo(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
