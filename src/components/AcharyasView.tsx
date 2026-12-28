import React from 'react';
import { BookOpen, ArrowUpRight } from 'lucide-react';

interface AcharyasViewProps {
  onOpenAcharya: (acharyaId: string) => void;
}

const ACHARYA_PROFILES = [
  {
    id: 'charaka',
    name: 'Acharya Charaka',
    text: 'Charaka Samhita',
    era: 'Brihattrayi · Kayachikitsa Authority',
    focus:
      'Foundational treatise on internal medicine, Tridosha homeostasis, Agni-centric diagnosis, Rasayana, Vajikarana, and Panchakarma Chikitsa Sutras.',
    highlights: [
      'Nidana Panchaka diagnostic framework',
      'Shad-Upakrama & Dhatu-level Shamana',
      'Detailed Basti, Virechana & Vamana indications',
    ],
  },
  {
    id: 'sushruta',
    name: 'Acharya Sushruta',
    text: 'Sushruta Samhita',
    era: 'Brihattrayi · Shalya Tantra Authority',
    focus:
      'Premier surgical and para-surgical compendium detailing Marma science, Vrana management, Raktamokshana, Agnikarma, and Kshara therapies.',
    highlights: [
      'Jalaukavacharana & Siravedha bloodletting protocols',
      'Agnikarma & Kshara Sutra para-surgical care',
      'Shatkriyakala six-stage disease progression',
    ],
  },
  {
    id: 'vagbhata',
    name: 'Acharya Vagbhata',
    text: 'Ashtanga Hridaya',
    era: 'Brihattrayi · Clinical Synthesis',
    focus:
      'Concise clinical synthesis integrating Charaka and Sushruta into practical bedside verses ideal for daily BAMS OPD decision-making.',
    highlights: [
      'Streamlined Dinacharya & Ritucharya regimens',
      'High-utility classical Kwatha, Churna & Ghrita yogas',
      'Balanced Shodhana-Shamana sequencing',
    ],
  },
  {
    id: 'chakradatta',
    name: 'Acharya Chakrapani Datta',
    text: 'Chakradatta',
    era: 'Laghutrayi Companion · Chikitsa Sangraha',
    focus:
      'Clinical formulary celebrated for concise, tested therapeutic prescriptions—especially authoritative for Amavata, Grahani, and Vata Vyadhi.',
    highlights: [
      'Classic Amavata Chikitsa (Langhana, Swedana, Tikta-Katu)',
      'Simhanada Guggulu, Rasna Saptaka & Eranda Sneha',
      'Direct bedside formulations with clear Anupana',
    ],
  },
  {
    id: 'sharangadhara',
    name: 'Acharya Sharangadhara',
    text: 'Sharangadhara Samhita',
    era: 'Laghutrayi · Bhaishajya Kalpana & Nadi',
    focus:
      'Definitive pharmaceutical and dosing reference standardizing Kwatha ratios, Asava-Arishta, Vati/Guggulu preparation, and pulse examination.',
    highlights: [
      'Standardized Panchavidha Kashaya Kalpana dosing',
      'Exact Anupana, Kala (administration timing) & Matra',
      'Classical Nadi Pariksha pulse diagnostic correlations',
    ],
  },
];

export const AcharyasView: React.FC<AcharyasViewProps> = ({ onOpenAcharya }) => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-6">
        <p className="text-xs font-medium uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
          Classical Lineage
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Samhita Authorities
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          Switch the active clinical authority in the workspace to view disease-specific Chikitsa Sutras, authentic Devanagari shlokas, and formulation protocols directly from each classical text.
        </p>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {ACHARYA_PROFILES.map((item) => (
          <div
            key={item.id}
            className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-6 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
          >
            <div className="space-y-2.5 max-w-3xl">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  {item.name}
                </h2>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {item.text}
                </span>
                <span className="text-xs text-slate-400">·</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {item.era}
                </span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.focus}
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs text-slate-600 dark:text-slate-400">
                {item.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onOpenAcharya(item.id)}
              className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 hover:text-emerald-700 dark:hover:text-emerald-400 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              Use in Workspace
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
