import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, Flame, Droplets, Wind, Compass } from 'lucide-react';

export interface PrakritiAssessmentResult {
  prakriti: string;
  dominantDoshas: string[];
  agni: string;
  kostha: string;
  scores: {
    vata: number;
    pitta: number;
    kapha: number;
  };
  summary: string;
}

interface PrakritiAssessmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (result: PrakritiAssessmentResult) => void;
  isDark?: boolean;
}

export const PrakritiAssessmentModal: React.FC<PrakritiAssessmentModalProps> = ({
  isOpen,
  onClose,
  onSave,
}) => {
  const [qBodyFrame, setQBodyFrame] = useState<'vata' | 'pitta' | 'kapha'>('vata');
  const [qSkinHair, setQSkinHair] = useState<'vata' | 'pitta' | 'kapha'>('pitta');
  const [qWeather, setQWeather] = useState<'vata' | 'pitta' | 'kapha'>('vata');
  const [qSleepMind, setQSleepMind] = useState<'vata' | 'pitta' | 'kapha'>('pitta');
  const [qJointsMove, setQJointsMove] = useState<'vata' | 'pitta' | 'kapha'>('vata');

  const [selectedAgni, setSelectedAgni] = useState<'Vishamagni' | 'Tikshnagni' | 'Mandagni' | 'Samagni'>('Vishamagni');
  const [selectedKostha, setSelectedKostha] = useState<'Krura Kostha' | 'Mridu Kostha' | 'Madhyama Kostha'>('Krura Kostha');

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const calculatePrakriti = (): PrakritiAssessmentResult => {
    const scores = { vata: 0, pitta: 0, kapha: 0 };
    [qBodyFrame, qSkinHair, qWeather, qSleepMind, qJointsMove].forEach((val) => {
      scores[val]++;
    });

    const entries = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    const first = entries[0];
    const second = entries[1];

    let computedPrakriti = '';
    const dominant: string[] = [];

    if (first[1] >= 4) {
      computedPrakriti =
        first[0] === 'vata'
          ? 'Vata Pradhana'
          : first[0] === 'pitta'
            ? 'Pitta Pradhana'
            : 'Kapha Pradhana';
      dominant.push(first[0]);
    } else {
      const d1 = first[0].charAt(0).toUpperCase() + first[0].slice(1);
      const d2 = second[0].charAt(0).toUpperCase() + second[0].slice(1);
      computedPrakriti = `${d1}-${d2}`;
      dominant.push(first[0], second[0]);
    }

    if (scores.vata === scores.pitta && scores.pitta === scores.kapha) {
      computedPrakriti = 'Sama-Prakriti (Tridoshic)';
      dominant.splice(0, dominant.length, 'vata', 'pitta', 'kapha');
    }

    const agniMap: Record<string, string> = {
      Vishamagni: 'Vishamagni (Irregular / Vata)',
      Tikshnagni: 'Tikshnagni (Sharp / Pitta)',
      Mandagni: 'Mandagni (Sluggish / Kapha)',
      Samagni: 'Samagni (Balanced / Homeostatic)',
    };

    const kosthaMap: Record<string, string> = {
      'Krura Kostha': 'Krura Kostha (Hard / Dry Tendency)',
      'Mridu Kostha': 'Mridu Kostha (Soft / Rapid Transit)',
      'Madhyama Kostha': 'Madhyama Kostha (Balanced Bowel)',
    };

    const summary = `Analyzed Prakriti: ${computedPrakriti} | Agni: ${agniMap[selectedAgni]} | Kostha: ${kosthaMap[selectedKostha]}`;

    return {
      prakriti: computedPrakriti,
      dominantDoshas: dominant,
      agni: selectedAgni,
      kostha: selectedKostha,
      scores,
      summary,
    };
  };

  const preview = calculatePrakriti();

  const handleSaveAndApply = () => {
    onSave(preview);
    onClose();
  };

  const selectCls =
    'w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 cursor-pointer';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prakriti-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <Compass className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div>
              <h3 id="prakriti-modal-title" className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                Prakriti, Agni &amp; Kostha Pariksha
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sharirika Dosha constitution, Jatharagni strength &amp; bowel transit evaluation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Result Summary Strip */}
        <div className="px-6 py-3 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/70 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-emerald-900 dark:text-emerald-200">
            <span className="font-semibold">Computed Result:</span>{' '}
            <span>{preview.prakriti}</span>
            <span className="mx-2 text-emerald-400">·</span>
            <span>{preview.agni}</span>
            <span className="mx-2 text-emerald-400">·</span>
            <span>{preview.kostha}</span>
          </div>
          <div className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300 tabular-nums">
            V:{preview.scores.vata} · P:{preview.scores.pitta} · K:{preview.scores.kapha}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 scrollbar-thin">
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Select the patient’s phenotypic characteristics below. Saving automatically updates the active clinical case sheet for Ayurveez B2B analysis and dosing personalization.
          </p>

          <section className="space-y-3.5">
            <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
              <Wind className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                1. Sharirika Dosha Traits
              </h4>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Sharira Rachana — Body Frame &amp; Physical Stature
              </label>
              <select
                value={qBodyFrame}
                onChange={(e) => setQBodyFrame(e.target.value as 'vata' | 'pitta' | 'kapha')}
                className={selectCls}
              >
                <option value="vata">Vata — Slender, lean frame, prominent veins/bones, hard to gain weight</option>
                <option value="pitta">Pitta — Medium build, well-proportioned musculature, stable weight</option>
                <option value="kapha">Kapha — Broad, sturdy frame, gains weight easily, broad shoulders</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Twak &amp; Kesha — Skin Texture &amp; Hair Quality
              </label>
              <select
                value={qSkinHair}
                onChange={(e) => setQSkinHair(e.target.value as 'vata' | 'pitta' | 'kapha')}
                className={selectCls}
              >
                <option value="vata">Vata — Dry, rough, cool skin; dry, brittle, thin hair</option>
                <option value="pitta">Pitta — Warm, sensitive, prone to redness; early graying or thinning</option>
                <option value="kapha">Kapha — Thick, smooth, cool skin; dense, dark, lustrous hair</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Ritu Satmya — Weather &amp; Thermal Tolerance
              </label>
              <select
                value={qWeather}
                onChange={(e) => setQWeather(e.target.value as 'vata' | 'pitta' | 'kapha')}
                className={selectCls}
              >
                <option value="vata">Vata — Dislikes cold dry wind; prefers warmth and warm drinks</option>
                <option value="pitta">Pitta — Intolerant to summer heat; prefers cool air and beverages</option>
                <option value="kapha">Kapha — Dislikes cold damp weather; tolerates sunny weather well</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Nidra &amp; Manas — Sleep Pattern &amp; Mental Agility
              </label>
              <select
                value={qSleepMind}
                onChange={(e) => setQSleepMind(e.target.value as 'vata' | 'pitta' | 'kapha')}
                className={selectCls}
              >
                <option value="vata">Vata — Light, restless sleep; quick, anxious, creative mind</option>
                <option value="pitta">Pitta — Moderate sound sleep (6–7h); sharp, focused, irritable under stress</option>
                <option value="kapha">Kapha — Deep, prolonged sleep (&gt;8h); calm, patient, steady temperament</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Sandhi &amp; Cheshta — Joint Mobility &amp; Pace
              </label>
              <select
                value={qJointsMove}
                onChange={(e) => setQJointsMove(e.target.value as 'vata' | 'pitta' | 'kapha')}
                className={selectCls}
              >
                <option value="vata">Vata — Crepitus/clicking joints, prominent tendons; swift pace</option>
                <option value="pitta">Pitta — Flexible, warm joints; purposeful, brisk gait</option>
                <option value="kapha">Kapha — Well-cushioned, stable joints; deliberate, calm movement</option>
              </select>
            </div>
          </section>

          <section className="space-y-2.5 pt-2">
            <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                2. Agni Pariksha (Digestive Fire)
              </h4>
            </div>
            <select
              value={selectedAgni}
              onChange={(e) => setSelectedAgni(e.target.value as 'Vishamagni' | 'Tikshnagni' | 'Mandagni' | 'Samagni')}
              className={selectCls}
            >
              <option value="Vishamagni">Vishamagni (Erratic / Vata) — Variable appetite, gas &amp; distension</option>
              <option value="Tikshnagni">Tikshnagni (Sharp / Pitta) — Strong hunger, acidity &amp; burning</option>
              <option value="Mandagni">Mandagni (Sluggish / Kapha) — Low appetite, prolonged fullness</option>
              <option value="Samagni">Samagni (Balanced) — Regular appetite, comfortable digestion</option>
            </select>
          </section>

          <section className="space-y-2.5 pt-2">
            <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
              <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                3. Kostha Pariksha (Bowel Tendency)
              </h4>
            </div>
            <select
              value={selectedKostha}
              onChange={(e) => setSelectedKostha(e.target.value as 'Krura Kostha' | 'Mridu Kostha' | 'Madhyama Kostha')}
              className={selectCls}
            >
              <option value="Krura Kostha">Krura Kostha (Hard / Vata) — Dry hard stools, constipation tendency</option>
              <option value="Mridu Kostha">Mridu Kostha (Soft / Pitta) — Loose/frequent stools, sensitive to mild laxatives</option>
              <option value="Madhyama Kostha">Madhyama Kostha (Medium / Balanced) — Regular once-daily formed stools</option>
            </select>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/60 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveAndApply}
            className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Apply to Clinical Case</span>
          </button>
        </div>
      </div>
    </div>
  );
};
