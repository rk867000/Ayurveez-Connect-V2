import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface LegalPageProps {
  type: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ type, onBack }) => {
  const isPrivacy = type === 'privacy';
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D3B2E] hover:underline cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Home
      </button>

      <h1 className="font-display text-4xl font-semibold text-[#0D3B2E]">
        {isPrivacy ? 'Privacy Policy' : 'Terms of Care'}
      </h1>

      <div className="p-6 sm:p-8 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4 text-sm text-[#2C4A3F] leading-relaxed">
        {isPrivacy ? (
          <>
            <p>
              <strong>Data isolation:</strong> Patient records, appointments, and approved prescriptions are accessible only to that patient, their assigned approved doctor, and authorized platform administrators.
            </p>
            <p>
              <strong>Doctor verification files:</strong> Mobile numbers, home addresses, and registration certificates are stored separately and visible exclusively to the submitting doctor and admin team.
            </p>
            <p>
              <strong>Draft consultations:</strong> Unapproved consultation drafts and AI sample suggestions are never shown to patients until the doctor explicitly reviews and approves them.
            </p>
            <p>
              <strong>Authentication:</strong> Ayurveez Connect uses Google sign-in only and never stores your Google password.
            </p>
          </>
        ) : (
          <>
            <p>
              <strong>Teleconsultation consent:</strong> By booking an appointment, the patient consents to receive Ayurvedic consultation via the video or phone link provided by their selected doctor.
            </p>
            <p>
              <strong>Emergency notice:</strong> Teleconsultation is not intended for life-threatening emergencies. Seek immediate in-person hospital care for acute distress.
            </p>
            <p>
              <strong>Practitioner responsibility:</strong> Only council-registered Ayurvedic doctors approved by Ayurveez Connect may issue prescriptions. All AI drafts are sample decision-support aids requiring doctor approval.
            </p>
          </>
        )}
      </div>
    </div>
  );
};
