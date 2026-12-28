import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Search, MapPin } from 'lucide-react';
import { listApprovedDoctors } from '../lib/firestoreService';
import type { DoctorPublic } from '../lib/types';

interface FindDoctorViewProps {
  onSelectDoctor: (slug: string) => void;
}

export const FindDoctorView: React.FC<FindDoctorViewProps> = ({ onSelectDoctor }) => {
  const [doctors, setDoctors] = useState<DoctorPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    listApprovedDoctors()
      .then((list) => {
        if (active) {
          setDoctors(list);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError('Unable to load doctors right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return doctors;
    return doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.degree.toLowerCase().includes(q) ||
        (d.specialization || '').toLowerCase().includes(q) ||
        d.stateCouncil.toLowerCase().includes(q) ||
        d.clinics.some((c) => c.address.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
    );
  }, [doctors, query]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
          Verified Directory
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
          Find an Ayurvedic doctor
        </h1>
      </div>

      <div className="relative">
        <Search className="w-5 h-5 text-[#4A645B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by doctor name, specialty, council, or city..."
          className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] text-base text-[#102A22] placeholder:text-[#6B847B] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]"
        />
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ))}
        </div>
      ) : error ? (
        <div className="p-6 rounded-2xl bg-[#FDFBF6] border border-rose-300 text-sm text-rose-800">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-2">
          <p className="font-display text-2xl font-semibold text-[#0D3B2E]">
            No verified doctors found
          </p>
          <p className="text-sm text-[#4A645B]">
            Try a different search term or check back once new doctors are approved.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((doc) => (
            <article
              key={doc.doctorId}
              className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-5"
            >
              <div className="flex items-start gap-4 min-w-0">
                {doc.photoURL ? (
                  <img
                    src={doc.photoURL}
                    alt={doc.name}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[#C49A3B]/40 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#0D3B2E] text-[#D8B45F] flex items-center justify-center font-display text-3xl font-semibold shrink-0">
                    {doc.name.charAt(0)}
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                      {doc.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1B6650]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[#1B6650]">
                    {doc.degree}
                    {doc.specialization ? ` · ${doc.specialization}` : ''}
                  </p>
                  <p className="text-xs text-[#4A645B] tabular-nums">
                    {doc.experienceYears} years experience · Reg: {doc.registrationNumber} ({doc.stateCouncil})
                  </p>
                  {doc.clinics[0] && (
                    <p className="text-xs text-[#4A645B] inline-flex items-center gap-1 pt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-[#9E7420] shrink-0" />
                      <span>{doc.clinics[0].name} — {doc.clinics[0].address}</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectDoctor(doc.slug)}
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Book Appointment
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
