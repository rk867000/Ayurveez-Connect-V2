export interface AiSuggestionInput {
  patientAge?: number | string;
  patientGender?: string;
  symptoms?: string;
  medicalHistory?: string;
  doctorNotes?: string;
}

export interface AiSuggestionMedicine {
  name: string;
  dose: string;
  timing: string;
  duration: string;
}

export interface AiSuggestionOutput {
  isSampleData: boolean;
  label: string;
  disclaimer: string;
  suggestedDiagnosis: string;
  suggestedNotes: string;
  medicines: AiSuggestionMedicine[];
  dietAdvice: string;
  lifestyleAdvice: string;
}

/**
 * Single server-side AI suggestion hook for Ayurveez Connect.
 *
 * Currently returns clearly labelled SAMPLE draft data so you can plug in
 * your own AI model / clinical logic later without changing frontend code.
 * Never expose private API keys in browser code.
 */
export async function getAiSuggestion(
  input: AiSuggestionInput
): Promise<AiSuggestionOutput> {
  const symptomsText = (input.symptoms || '').toLowerCase();

  let suggestedDiagnosis = 'Agnimandya / Sama Dosha';
  let medicines: AiSuggestionMedicine[] = [
    {
      name: 'Trikatu Churna',
      dose: '1/2 tsp with warm water',
      timing: 'Before meals (BD)',
      duration: '14 days',
    },
    {
      name: 'Avipattikar Churna',
      dose: '1 tsp with lukewarm water',
      timing: 'After dinner (HS)',
      duration: '14 days',
    },
    {
      name: 'Guduchi Ghan Vati',
      dose: '2 tablets',
      timing: 'After breakfast & dinner (BD)',
      duration: '21 days',
    },
  ];
  let dietAdvice =
    'Prefer warm, freshly cooked moong dal khichdi, ginger-infused warm water, cumin-coriander-fennel tea, and steamed seasonal vegetables. Avoid cold drinks, curd at night, fried snacks, and heavy refined flour.';
  let lifestyleAdvice =
    'Maintain fixed meal timings, take a gentle 15-minute walk after lunch and dinner (Shatapavali), sleep before 10:30 PM, and practice 10 minutes of Anulom Vilom pranayama each morning.';

  if (
    symptomsText.includes('joint') ||
    symptomsText.includes('pain') ||
    symptomsText.includes('stiff') ||
    symptomsText.includes('arthritis') ||
    symptomsText.includes('knee')
  ) {
    suggestedDiagnosis = 'Sandhivata / Amavata Consideration';
    medicines = [
      {
        name: 'Yogaraj Guggulu',
        dose: '2 tablets with lukewarm water',
        timing: 'After meals (BD)',
        duration: '21 days',
      },
      {
        name: 'Rasna Saptaka Kwatha',
        dose: '20 ml diluted with warm water',
        timing: 'Empty stomach morning & evening',
        duration: '15 days',
      },
      {
        name: 'Mahanarayan Taila (External)',
        dose: 'Gentle warm Abhyanga',
        timing: 'Once daily before warm bath',
        duration: '21 days',
      },
    ];
    dietAdvice =
      'Warm light diet with ginger, garlic, turmeric, and moong soup. Strictly avoid cold fermented foods, curd, chilled water, and daytime sleep.';
    lifestyleAdvice =
      'Apply dry warm fomentation if morning stiffness is present; avoid direct cold draft or sitting on damp floors.';
  } else if (
    symptomsText.includes('skin') ||
    symptomsText.includes('itch') ||
    symptomsText.includes('rash') ||
    symptomsText.includes('eczema') ||
    symptomsText.includes('acne')
  ) {
    suggestedDiagnosis = 'Kshudra Kushtha / Rakta-Pitta Dusti';
    medicines = [
      {
        name: 'Khadirarishta',
        dose: '15 ml with equal warm water',
        timing: 'After meals (BD)',
        duration: '28 days',
      },
      {
        name: 'Kaishore Guggulu',
        dose: '2 tablets',
        timing: 'After meals (BD)',
        duration: '21 days',
      },
      {
        name: 'Mahatikta Ghrita',
        dose: '1/2 tsp with warm water',
        timing: 'Early morning empty stomach',
        duration: '14 days',
      },
    ];
    dietAdvice =
      'Favor bitter vegetables (karela, neem shoots, methi), bottle gourd, coconut water, and pomegranate. Avoid sour, salty, spicy, seafood, and milk-with-salt combinations.';
    lifestyleAdvice =
      'Wear breathable cotton clothing, avoid harsh chemical soaps, and keep stress low with evening cooling Sheetali breathing.';
  } else if (
    symptomsText.includes('cough') ||
    symptomsText.includes('cold') ||
    symptomsText.includes('breath') ||
    symptomsText.includes('asthma') ||
    symptomsText.includes('fever')
  ) {
    suggestedDiagnosis = 'Kasa / Pratishyaya / Pranavaha Srotas Dushti';
    medicines = [
      {
        name: 'Sitopaladi Churna',
        dose: '1/2 tsp mixed with honey',
        timing: '3 times daily (TDS)',
        duration: '10 days',
      },
      {
        name: 'Talisadi Churna',
        dose: '1/2 tsp with warm water',
        timing: 'After meals (BD)',
        duration: '10 days',
      },
      {
        name: 'Sudarshan Ghan Vati',
        dose: '1 tablet',
        timing: 'After breakfast & dinner (BD)',
        duration: '7 days',
      },
    ];
    dietAdvice =
      'Sip tulsi-ginger-black pepper warm decoction, light vegetable soups, and warm gruel. Avoid cold beverages, ice cream, bananas, and curd.';
    lifestyleAdvice =
      'Warm saline gargles twice daily, gentle steam inhalation, adequate rest, and protect chest and neck from cold wind.';
  }

  return {
    isSampleData: true,
    label: 'SAMPLE AI DRAFT — Doctor review required',
    disclaimer:
      'Placeholder sample output generated by server function getAiSuggestion(). Nothing is saved or shown to the patient until the doctor edits and approves.',
    suggestedDiagnosis,
    suggestedNotes: `Sample clinical draft based on reported symptoms: "${(
      input.symptoms || 'general wellness consultation'
    ).slice(0, 180)}". Review patient age (${input.patientAge || 'N/A'}), gender (${
      input.patientGender || 'N/A'
    }), allergies, and medical history before approving.`,
    medicines,
    dietAdvice,
    lifestyleAdvice,
  };
}
