export type MedicationRecommendation = {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  rationale: string;
  selected: boolean;
};

export type RecommendationSource = {
  title: string;
  url: string;
  domain: string;
};

export type PrescriptionRecommendationInput = {
  patientName?: string | null;
  patientAge?: string | null;
  illness?: string | null;
  visitReason?: string | null;
  doctorNote: string;
};

export type PrescriptionRecommendationResult = {
  suspectedDiagnosis: string;
  explanation: string;
  reasoning: string;
  followUp: string;
  interactionWarning: string;
  medications: MedicationRecommendation[];
  sources: RecommendationSource[];
  grounded: boolean;
};

type PartialMedicationRecommendation = Partial<MedicationRecommendation>;

type PartialPrescriptionRecommendationResult = Partial<
  Omit<PrescriptionRecommendationResult, "medications" | "sources">
> & {
  medications?: PartialMedicationRecommendation[];
  sources?: Array<Partial<RecommendationSource>>;
};

export function createManualMedicationRecommendation(): MedicationRecommendation {
  return {
    id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: "",
    dosage: "",
    frequency: "",
    duration: "",
    instructions: "",
    rationale: "",
    selected: true,
  };
}

export function normalizePrescriptionRecommendation(
  value: PartialPrescriptionRecommendationResult
): PrescriptionRecommendationResult {
  return {
    suspectedDiagnosis: value.suspectedDiagnosis?.trim() || "Clinical review required",
    explanation:
      value.explanation?.trim() ||
      "Clinical context has been captured. Review the suggested medications before confirming a prescription.",
    reasoning:
      value.reasoning?.trim() ||
      "Recommendations were generated from the available patient context and still require clinician judgment.",
    followUp:
      value.followUp?.trim() ||
      "Arrange follow-up if symptoms persist, worsen, or new red-flag symptoms appear.",
    interactionWarning:
      value.interactionWarning?.trim() ||
      "Review allergies, pregnancy status, renal function, current medicines, and contraindications before prescribing.",
    medications: normalizeMedications(value.medications || []),
    sources: normalizeSources(value.sources || []),
    grounded: Boolean(value.grounded),
  };
}

export function buildFallbackPrescriptionRecommendation(
  input: PrescriptionRecommendationInput
): PrescriptionRecommendationResult {
  const combined = [input.illness, input.visitReason, input.doctorNote]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (
    combined.includes("fever") ||
    combined.includes("sore throat") ||
    combined.includes("bacterial") ||
    combined.includes("infection") ||
    combined.includes("respiratory")
  ) {
    return normalizePrescriptionRecommendation({
      suspectedDiagnosis: "Likely upper respiratory infection",
      explanation:
        "The documented symptoms suggest an uncomplicated infectious presentation that may respond to first-line outpatient treatment if bacterial features are clinically confirmed.",
      reasoning:
        "Supportive care is still important. Antibiotic use should be confirmed against exam findings, allergy history, and local prescribing rules.",
      followUp:
        "Review within 48 to 72 hours if fever persists, breathing worsens, swallowing becomes difficult, or the patient does not improve.",
      interactionWarning:
        "Check for penicillin allergy before selecting amoxicillin and review any recent antibiotic exposure.",
      medications: [
        {
          id: "amoxicillin-1",
          name: "Amoxicillin",
          dosage: "500 mg",
          frequency: "Every 8 hours",
          duration: "5 to 7 days",
          instructions: "Take after food if stomach upset occurs.",
          rationale: "Common first-line outpatient option when bacterial respiratory infection is clinically supported.",
          selected: true,
        },
        {
          id: "paracetamol-2",
          name: "Paracetamol",
          dosage: "500 mg",
          frequency: "Every 6 to 8 hours as needed",
          duration: "Up to 3 days",
          instructions: "Do not exceed the safe total daily dose.",
          rationale: "Helps with fever, throat pain, and general discomfort.",
          selected: true,
        },
      ],
    });
  }

  if (
    combined.includes("blood pressure") ||
    combined.includes("hypertension") ||
    combined.includes("diabetes") ||
    combined.includes("glucose")
  ) {
    return normalizePrescriptionRecommendation({
      suspectedDiagnosis: "Chronic disease medication review",
      explanation:
        "The note points to a follow-up visit focused on long-term blood pressure or glucose control rather than a new acute illness.",
      reasoning:
        "Medication continuation or adjustment should be tied to vitals, current regimen, renal status, and adherence history.",
      followUp:
        "Check blood pressure and glucose logs, then arrange review within 1 to 2 weeks if changes are made.",
      interactionWarning:
        "Verify renal function, current antihypertensives, diabetes medications, and hypotension or hypoglycemia risk before finalizing therapy.",
      medications: [
        {
          id: "amlodipine-1",
          name: "Amlodipine",
          dosage: "5 mg",
          frequency: "Once daily",
          duration: "Ongoing",
          instructions: "Take at the same time each day.",
          rationale: "Common maintenance option for outpatient blood pressure control.",
          selected: true,
        },
        {
          id: "metformin-2",
          name: "Metformin",
          dosage: "500 mg",
          frequency: "Twice daily with meals",
          duration: "Ongoing",
          instructions: "Use with food to reduce stomach upset.",
          rationale: "Common first-line oral option for type 2 diabetes when clinically appropriate.",
          selected: true,
        },
      ],
    });
  }

  if (
    combined.includes("migraine") ||
    combined.includes("headache") ||
    combined.includes("photophobia") ||
    combined.includes("aura")
  ) {
    return normalizePrescriptionRecommendation({
      suspectedDiagnosis: "Migraine flare",
      explanation:
        "The note is consistent with a headache presentation that may fit migraine if red-flag neurologic symptoms are absent.",
      reasoning:
        "Acute treatment can be considered after confirming cardiovascular history, attack pattern, and whether this is a typical episode for the patient.",
      followUp:
        "Review urgently if the headache is sudden, severe, neurologically abnormal, or different from prior episodes.",
      interactionWarning:
        "Screen for cardiovascular disease before selecting triptan therapy.",
      medications: [
        {
          id: "sumatriptan-1",
          name: "Sumatriptan",
          dosage: "50 mg",
          frequency: "At onset, may repeat once after 2 hours if needed",
          duration: "As needed",
          instructions: "Do not exceed the recommended daily maximum.",
          rationale: "Typical acute option for migraine attacks when not contraindicated.",
          selected: true,
        },
        {
          id: "paracetamol-2",
          name: "Paracetamol",
          dosage: "500 mg",
          frequency: "Every 6 to 8 hours as needed",
          duration: "1 to 2 days",
          instructions: "Avoid combination products that duplicate acetaminophen.",
          rationale: "Provides additional symptomatic relief for pain.",
          selected: false,
        },
      ],
    });
  }

  return normalizePrescriptionRecommendation({
    suspectedDiagnosis: "General outpatient symptom management",
    explanation:
      "The available note does not clearly map to a single first-line disease pattern, so the recommendation stays conservative and symptom-focused.",
    reasoning:
      "Use the doctor note, examination findings, and medication history to tighten the diagnosis before confirming any prescription.",
    followUp:
      "Reassess if symptoms persist, worsen, or fail to respond to early treatment.",
    interactionWarning:
      "Confirm allergies, pregnancy status, renal status, liver status, and current medicines before prescribing.",
    medications: [
      {
        id: "paracetamol-1",
        name: "Paracetamol",
        dosage: "500 mg",
        frequency: "Every 6 to 8 hours as needed",
        duration: "Up to 3 days",
        instructions: "Do not exceed the safe total daily dose.",
        rationale: "Reasonable first-line symptom relief while the clinical picture is being clarified.",
        selected: true,
      },
    ],
  });
}

function normalizeMedications(value: PartialMedicationRecommendation[]) {
  const medications = value
    .map((item, index) => ({
      id: item.id?.trim() || createStableMedicationId(item.name || "medication", index),
      name: item.name?.trim() || "",
      dosage: item.dosage?.trim() || "",
      frequency: item.frequency?.trim() || "",
      duration: item.duration?.trim() || "",
      instructions: item.instructions?.trim() || "",
      rationale: item.rationale?.trim() || "",
      selected: item.selected ?? index === 0,
    }))
    .filter((item) => item.name || item.dosage || item.frequency || item.duration || item.instructions || item.rationale);

  return medications.length ? medications : [createManualMedicationRecommendation()];
}

function normalizeSources(value: Array<Partial<RecommendationSource>>) {
  return value
    .map((item) => ({
      title: item.title?.trim() || item.url?.trim() || "Clinical source",
      url: item.url?.trim() || "",
      domain: item.domain?.trim() || extractDomain(item.url?.trim() || ""),
    }))
    .filter((item) => item.url);
}

function createStableMedicationId(name: string, index: number) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${slug || "medication"}-${index + 1}`;
}

function extractDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
