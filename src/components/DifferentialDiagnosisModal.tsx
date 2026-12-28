import React, { useEffect } from 'react';
import { X, ShieldCheck, HelpCircle, BookOpen, Layers, Search } from 'lucide-react';
import type { MedicalAnalysisResult } from '../services/geminiMedical';
import { getQuestionSpecificQuickAnswers } from '../utils/prashnaQuickAnswers';

interface DifferentialDiagnosisModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: MedicalAnalysisResult | null;
  activeDiseaseName: string;
  prashnaAnswers?: Record<number, string>;
  onUpdatePrashnaAnswer?: (idx: number, val: string) => void;
  onSubmitPrashnaAnswers?: () => void;
  isRefreshingPrashna?: boolean;
  isDark?: boolean;
}

export const DifferentialDiagnosisModal: React.FC<DifferentialDiagnosisModalProps> = ({
  isOpen,
  onClose,
  result,
  activeDiseaseName,
  prashnaAnswers = {},
  onUpdatePrashnaAnswer,
  onSubmitPrashnaAnswers,
  isRefreshingPrashna = false,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const confirmation = result?.differentialDiagnosis?.confirmationProtocol;
  const competing = result?.differentialDiagnosis?.competingConditions || [];
  const questions = result?.differentialDiagnosis?.suggestedClinicalQuestions || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ddx-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <Search className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div>
              <h3 id="ddx-modal-title" className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                Differential Diagnosis (Vyavacchedaka Nidana)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Disease confirmation criteria, symptom correlation &amp; exclusion of rival conditions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Target Disease Band */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Primary Diagnosis Under Review
            </span>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
              {confirmation?.targetDisease ||
                activeDiseaseName ||
                result?.ayurvedicAnalysis.vyadhiVinischaya ||
                'Clinical Case'}
            </h4>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Vyavacchedaka Nidana Protocol
          </span>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-xs scrollbar-thin">
          {/* Section 1: Confirmation */}
          {confirmation && (
            <section className="space-y-4">
              <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  1. Confirmation Standards for {confirmation.targetDisease}
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Classical Ayurvedic Criteria
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    <span className="font-semibold">Pratyatma Lakshana:</span>{' '}
                    {confirmation.ayurvedicConfirmation.pratyatmaLakshana}
                  </p>
                  {confirmation.ayurvedicConfirmation.confirmatorySigns?.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {confirmation.ayurvedicConfirmation.confirmatorySigns.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span className="font-semibold">Upashaya (Therapeutic Trial):</span>{' '}
                    {confirmation.ayurvedicConfirmation.therapeuticTrialConfirmation}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                    Modern Gold-Standard Criteria
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    <span className="font-semibold">Diagnostic Standard:</span>{' '}
                    {confirmation.modernConfirmation.goldStandardCriteria}
                  </p>
                  {confirmation.modernConfirmation.confirmatoryBiomarkers?.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block mb-1">
                        Confirmatory Lab / Imaging Findings
                      </span>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {confirmation.modernConfirmation.confirmatoryBiomarkers.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {confirmation.eliminationOfOtherConditions?.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <h5 className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                    Elimination of Competing Conditions
                  </h5>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {confirmation.eliminationOfOtherConditions.map((elim, idx) => (
                      <div key={idx} className="p-3.5 bg-white dark:bg-slate-900 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <strong className="text-slate-900 dark:text-white text-xs">
                            {elim.competingDisease}
                          </strong>
                          <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400">
                            Ruled out
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">
                          <span className="font-medium text-slate-800 dark:text-slate-200">Overlap:</span>{' '}
                          {elim.correlatedSymptoms}
                        </p>
                        <p className="text-rose-800 dark:text-rose-300">
                          <span className="font-medium">Why excluded:</span> {elim.whyRuledOut}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300">
                          <span className="font-medium">Key differentiating test/sign:</span>{' '}
                          {elim.distinguishingSignOrTest}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Section 2: Nidana Panchaka */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
              <BookOpen className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                2. Five Classical Pillars (Nidana Panchaka)
              </h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
              {[
                {
                  num: '01',
                  title: 'Hetu (Etiology)',
                  body: 'Dietary (Ahara), lifestyle (Vihara), and seasonal (Kala) triggers provoking the dominant Dosha.',
                },
                {
                  num: '02',
                  title: 'Purvarupa (Premonitory Signs)',
                  body: 'Early prodromal indicators during Sthana-Samshraya pointing to the vulnerable Srotas.',
                },
                {
                  num: '03',
                  title: 'Rupa & Pratyatma Lakshana',
                  body: 'Hallmark signs such as prolonged morning stiffness in Amavata versus mechanical crepitus in Sandhivata.',
                },
                {
                  num: '04',
                  title: 'Upashaya–Anupashaya',
                  body: 'Diagnostic trial response (e.g., dry Valuka Sweda relieves Amavata while oily Abhyanga worsens it).',
                },
                {
                  num: '05',
                  title: 'Samprapti (Pathogenesis)',
                  body: 'Disease staging across Shatkriyakala and Srotodushti type (Sanga, Atipravritti, Siragranthi, Vimargagamana).',
                  span: true,
                },
              ].map((item) => (
                <div key={item.num} className={item.span ? 'sm:col-span-2 pt-1' : 'pt-1'}>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                      {item.num}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">{item.title}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed mt-1 pl-6">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Section 3: Competing Conditions */}
          {competing.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                <Layers className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  3. Rival Differential Conditions
                </h4>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {competing.map((comp, idx) => (
                  <div key={idx} className="p-4 bg-white dark:bg-slate-900 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h5 className="font-semibold text-slate-900 dark:text-white">{comp.condition}</h5>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{comp.category}</span>
                    </div>
                    {comp.correlatedSymptoms && (
                      <p className="text-slate-600 dark:text-slate-300">
                        <span className="font-medium text-slate-800 dark:text-slate-200">Overlapping symptoms:</span>{' '}
                        {comp.correlatedSymptoms}
                      </p>
                    )}
                    {comp.whyNotThisCondition && (
                      <p className="text-rose-700 dark:text-rose-400">
                        <span className="font-medium">Why excluded:</span> {comp.whyNotThisCondition}
                      </p>
                    )}
                    <p className="text-slate-700 dark:text-slate-300">
                      <span className="font-medium">Differentiating sign:</span> {comp.pratyatmaLakshana}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-[11px]">
                      <div className="text-emerald-800 dark:text-emerald-300">
                        <span className="font-semibold">Rule in:</span> {comp.ruleInPoints}
                      </div>
                      <div className="text-rose-800 dark:text-rose-300">
                        <span className="font-semibold">Rule out:</span> {comp.ruleOutPoints}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Section 4: Prashna Pariksha */}
          {questions.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                <HelpCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  4. Patient Interrogation (Prashna Pariksha)
                </h4>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Record the patient’s responses below and refresh to refine the diagnosis and treatment plan.
              </p>
              <div className="space-y-3">
                {questions.map((q, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 space-y-2"
                  >
                    <div className="flex items-start gap-2 font-medium text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-emerald-700 dark:text-emerald-400 shrink-0">
                        {idx + 1}.
                      </span>
                      <span>{q}</span>
                    </div>
                    {onUpdatePrashnaAnswer && (
                      <div className="space-y-2 pl-5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {getQuestionSpecificQuickAnswers(q).map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() =>
                                onUpdatePrashnaAnswer(
                                  idx,
                                  prashnaAnswers[idx] ? `${prashnaAnswers[idx]}; ${chip}` : chip
                                )
                              }
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 text-[11px] text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer transition-colors"
                            >
                              + {chip}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={prashnaAnswers[idx] || ''}
                          onChange={(e) => onUpdatePrashnaAnswer(idx, e.target.value)}
                          placeholder="Enter patient's answer..."
                          className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                        />
                      </div>
                    )}
                  </div>
                ))}

                {onSubmitPrashnaAnswers && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={isRefreshingPrashna}
                      onClick={() => {
                        onSubmitPrashnaAnswers();
                        onClose();
                      }}
                      className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {isRefreshingPrashna
                        ? 'Refreshing Diagnosis...'
                        : 'Update Case with Answers'}
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/60 dark:bg-slate-900">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Madhava Nidana · Charaka Nidanasthana · Harrison’s 21st Ed.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            Return to Case
          </button>
        </div>
      </div>
    </div>
  );
};
