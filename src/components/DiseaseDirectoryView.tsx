import React, { useMemo, useState } from 'react';
import { Search, ArrowUpRight, BookOpen } from 'lucide-react';
import { CLINICAL_DISEASE_PRESETS, type ClinicalDiseasePreset } from '../data/clinicalDiseasePresets';

interface DiseaseDirectoryViewProps {
  onSelectDisease: (preset: ClinicalDiseasePreset) => void;
}

export const DiseaseDirectoryView: React.FC<DiseaseDirectoryViewProps> = ({
  onSelectDisease,
}) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const set = new Set<string>();
    CLINICAL_DISEASE_PRESETS.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['All', ...Array.from(set).sort()];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CLINICAL_DISEASE_PRESETS.filter((p) => {
      const catMatch = activeCategory === 'All' || p.category === activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.symptoms.toLowerCase().includes(q)
      );
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [query, activeCategory]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
            Clinical Reference Compendium
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">
            A–Z Disease Presets
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Browse <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">{CLINICAL_DISEASE_PRESETS.length}</span> classical Ayurvedic and modern integrative disease profiles ready to open directly inside the clinical workspace.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by disease or symptom..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Category filter row (interactive tabs) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
        {categories.map((cat) => {
          const active = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 text-center border border-dashed border-slate-300 dark:border-slate-800 rounded-xl space-y-2">
          <BookOpen className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No matching conditions found
          </p>
          <p className="text-xs text-slate-500">
            Try clearing your search term or switching back to All categories.
          </p>
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <div className="grid grid-cols-1 md:grid-cols-12 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
            <div className="md:col-span-4">Condition</div>
            <div className="md:col-span-2 hidden md:block">Specialty</div>
            <div className="md:col-span-5 hidden md:block">Typical Clinical Presentation</div>
            <div className="md:col-span-1 hidden md:block text-right">Action</div>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectDisease(preset)}
                className="w-full text-left grid grid-cols-1 md:grid-cols-12 gap-2 px-4 py-3.5 items-center hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
              >
                <div className="md:col-span-4">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                    {preset.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 md:hidden mt-0.5">
                    {preset.category} · {preset.typicalDuration}
                  </div>
                </div>
                <div className="md:col-span-2 hidden md:block text-xs text-slate-600 dark:text-slate-400">
                  {preset.category}
                </div>
                <div className="md:col-span-5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 pr-4">
                  {preset.symptoms}
                </div>
                <div className="md:col-span-1 hidden md:flex justify-end">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Open
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
