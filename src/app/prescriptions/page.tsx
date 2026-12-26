"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import {
  MedosPage,
  Modal,
  Panel,
  PanelHeader,
  PillIcon,
  PrimaryButton,
  Toast,
  buttonClassName,
} from "../_components/medos-ui";
import {
  fetchPrescriptionCase,
  savePrescriptionCase,
  updateAppointmentCheckupStatus,
  type PrescriptionCaseData,
} from "@/lib/workspace-data";
import { useWorkspaceUser } from "../_components/user-session-context";
import {
  createManualMedicationRecommendation,
  type MedicationRecommendation,
  type PrescriptionRecommendationResult,
  type RecommendationSource,
} from "@/lib/prescription-recommendations";

type TreatmentPlanReport = {
  patientName: string;
  patientAge: string;
  visitReason: string;
  illness: string;
  doctorNote: string;
  suspectedDiagnosis: string;
  explanation: string;
  reasoning: string;
  followUp: string;
  interactionWarning: string;
  medications: MedicationRecommendation[];
  sources: RecommendationSource[];
};

const emptyCase: PrescriptionCaseData = {
  doctorNote: "",
  suspectedDiagnosis: "",
  explanation: "",
  reasoning: "",
  followUp: "",
  interactionWarning: "",
  medications: [],
  sources: [],
  grounded: false,
  updatedAt: null,
};

export default function PrescriptionsPage() {
  const searchParams = useSearchParams();
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isExplanationModalOpen, setIsExplanationModalOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadedCaseKey, setLoadedCaseKey] = useState("");
  const [isCheckupClosed, setIsCheckupClosed] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [explanationView, setExplanationView] = useState<"doctor" | "patient">("doctor");
  const [doctorNote, setDoctorNote] = useState("");
  const [suspectedDiagnosis, setSuspectedDiagnosis] = useState("");
  const [explanation, setExplanation] = useState("");
  const [reasoning, setReasoning] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [interactionWarning, setInteractionWarning] = useState("");
  const [medications, setMedications] = useState<MedicationRecommendation[]>([]);
  const [sources, setSources] = useState<RecommendationSource[]>([]);
  const [grounded, setGrounded] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const { role } = useWorkspaceUser();
  const selectedPatientId = searchParams.get("patientId");
  const selectedPatientName = searchParams.get("patientName");
  const selectedIllness = searchParams.get("illness") || "";
  const visitReason = searchParams.get("visitReason") || "";
  const appointmentId = searchParams.get("appointmentId");
  const caseKey = `${selectedPatientId || "no-patient"}:${appointmentId || "no-appointment"}`;
  const isDoctor = role === "doctor";
  const canViewTreatmentPlan =
    role === "doctor" || role === "admin" || role === "nurse" || role === "receptionist";
  const patientHeading = selectedPatientName || "Prescription Recommendations";

  useEffect(() => {
    let active = true;

    fetchPrescriptionCase({
      patientId: selectedPatientId,
      appointmentId,
    }).then((storedCase) => {
      if (!active) {
        return;
      }

      const nextCase = storedCase || {
        ...emptyCase,
        doctorNote: buildSeedDoctorNote(selectedIllness, visitReason),
      };

      hydrateCase(nextCase, {
        setDoctorNote,
        setSuspectedDiagnosis,
        setExplanation,
        setReasoning,
        setFollowUp,
        setInteractionWarning,
        setMedications,
        setSources,
        setGrounded,
        setLastSavedAt,
      });
      setLoadedCaseKey(caseKey);
    });

    return () => {
      active = false;
    };
  }, [appointmentId, caseKey, selectedIllness, selectedPatientId, visitReason]);

  useEffect(() => {
    if (!isDoctor || loadedCaseKey !== caseKey || (!selectedPatientId && !appointmentId)) {
      return;
    }

    const hasContent =
      doctorNote.trim() ||
      suspectedDiagnosis.trim() ||
      explanation.trim() ||
      reasoning.trim() ||
      followUp.trim() ||
      interactionWarning.trim() ||
      medications.some(hasMedicationContent) ||
      sources.length;

    if (!hasContent) {
      return;
    }

    const timeoutId = window.setTimeout(async () => {
      const saved = await savePrescriptionCase({
        patientId: selectedPatientId,
        appointmentId,
        doctorNote,
        suspectedDiagnosis,
        explanation,
        reasoning,
        followUp,
        interactionWarning,
        medications,
        sources,
        grounded,
      });

      setLastSavedAt(saved.updatedAt);
    }, 450);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [
    appointmentId,
    doctorNote,
    explanation,
    followUp,
    grounded,
    interactionWarning,
    isDoctor,
    loadedCaseKey,
    medications,
    reasoning,
    caseKey,
    selectedPatientId,
    sources,
    suspectedDiagnosis,
  ]);

  const hasGeneratedPlan = Boolean(
    suspectedDiagnosis.trim() ||
      explanation.trim() ||
      reasoning.trim() ||
      followUp.trim() ||
      medications.some(hasMedicationContent)
  );
  const selectedMedicationCount = medications.filter((item) => item.selected && hasMedicationContent(item)).length;
  const safetyReady = Boolean(doctorNote.trim() && hasGeneratedPlan);
  const report = useMemo<TreatmentPlanReport>(
    () => ({
      patientName: selectedPatientName || "Current patient",
      patientAge: "Unknown",
      visitReason: visitReason || "General consultation",
      illness: selectedIllness || "Not specified",
      doctorNote,
      suspectedDiagnosis,
      explanation,
      reasoning,
      followUp,
      interactionWarning,
      medications: medications.filter(hasMedicationContent),
      sources,
    }),
    [
      doctorNote,
      explanation,
      followUp,
      interactionWarning,
      medications,
      reasoning,
      selectedIllness,
      selectedPatientName,
      sources,
      suspectedDiagnosis,
      visitReason,
    ]
  );

  async function handleLoadExplanation() {
    if (!isDoctor) {
      if (hasGeneratedPlan) {
        setIsExplanationModalOpen(true);
      }
      return;
    }

    if (!doctorNote.trim()) {
      setErrorMessage("Add the doctor's note before loading AI recommendations.");
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/prescription-recommendation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          patientName: selectedPatientName,
          illness: selectedIllness,
          visitReason,
          doctorNote,
        }),
      });

      const payload = (await response.json()) as PrescriptionRecommendationResult & { error?: string };

      if (!response.ok) {
        throw new Error(payload.error || "Could not generate medication recommendations.");
      }

      setSuspectedDiagnosis(payload.suspectedDiagnosis);
      setExplanation(payload.explanation);
      setReasoning(payload.reasoning);
      setFollowUp(payload.followUp);
      setInteractionWarning(payload.interactionWarning);
      setMedications(payload.medications);
      setSources(payload.sources);
      setGrounded(payload.grounded);
      setIsExplanationModalOpen(true);

      const saved = await savePrescriptionCase({
        patientId: selectedPatientId,
        appointmentId,
        doctorNote,
        suspectedDiagnosis: payload.suspectedDiagnosis,
        explanation: payload.explanation,
        reasoning: payload.reasoning,
        followUp: payload.followUp,
        interactionWarning: payload.interactionWarning,
        medications: payload.medications,
        sources: payload.sources,
        grounded: payload.grounded,
      });

      setLastSavedAt(saved.updatedAt);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not generate medication recommendations.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCloseCheckup() {
    setIsCheckupClosed(true);
    setToastMessage(
      "Checkup has been closed and the treatment recommendations are now available for downstream staff."
    );

    if (appointmentId) {
      await updateAppointmentCheckupStatus(appointmentId, "completed");
    }
  }

  function updateMedication(
    medicationId: string,
    field: keyof MedicationRecommendation,
    value: string | boolean
  ) {
    setMedications((current) =>
      current.map((item) =>
        item.id === medicationId ? { ...item, [field]: value } : item
      )
    );
  }

  function addMedication() {
    setMedications((current) => [...current, createManualMedicationRecommendation()]);
  }

  function removeMedication(medicationId: string) {
    setMedications((current) => current.filter((item) => item.id !== medicationId));
  }

  return (
    <MedosPage
      sectionNumber="05"
      sectionTitle="Medication Guidance"
      title="Prescription Recommendations"
      description="Doctors can capture the clinical note, generate grounded AI drug suggestions, and edit the final medication plan before handoff."
    >
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <Panel>
            <PanelHeader
              title="Doctor assessment"
              subtitle="Capture what is wrong with the patient after intake, then use AI to propose editable medication options."
            />

            <div className="space-y-5 px-6 py-6">
              <TextAreaField
                label="Doctor note"
                value={doctorNote}
                onChange={setDoctorNote}
                placeholder="Write the assessment, symptoms, examination findings, suspected condition, allergies, or other treatment constraints."
                readOnly={!isDoctor}
                rows={7}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Suspected diagnosis"
                  value={suspectedDiagnosis}
                  onChange={setSuspectedDiagnosis}
                  placeholder="AI will suggest this after review, but the doctor can edit it."
                  readOnly={!isDoctor}
                />
                <ReadOnlyStat
                  label="Selected drugs"
                  value={`${selectedMedicationCount} chosen`}
                  helper={lastSavedAt ? `Autosaved ${formatTimestamp(lastSavedAt)}` : "Local draft not saved yet"}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <PrimaryButton
                  onClick={handleLoadExplanation}
                  disabled={isDoctor ? isGenerating || !doctorNote.trim() : !hasGeneratedPlan}
                  className="w-full"
                >
                  {isDoctor ? (isGenerating ? "Loading..." : "Load explanation") : "View explanation"}
                </PrimaryButton>
                {canViewTreatmentPlan ? (
                  <button
                    type="button"
                    onClick={() => setIsAiModalOpen(true)}
                    disabled={!hasGeneratedPlan}
                    className={`${buttonClassName({ subtle: true, fullWidth: true })} h-12 shadow-none disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    Open treatment plan
                  </button>
                ) : null}
              </div>

              {errorMessage ? (
                <div className="rounded-[24px] border border-rose-200 bg-rose-500/10 px-4 py-4">
                  <p className="med-label text-rose-700">Recommendation error</p>
                  <p className="mt-2 text-sm leading-7 text-rose-950">{errorMessage}</p>
                </div>
              ) : null}

              <div className="rounded-[24px] border border-amber-200 bg-amber-500/10 px-4 py-4">
                <p className="med-label text-amber-700">Safety review</p>
                <p className="mt-2 text-sm leading-7 text-amber-950">
                  {interactionWarning ||
                    "No AI safety warning is loaded yet. Once the doctor note is reviewed, the system will surface interaction and prescribing cautions here."}
                </p>
              </div>

              {hasGeneratedPlan ? (
                <div className="med-surface-muted rounded-[24px] px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[color:var(--foreground-soft)]">
                        {suspectedDiagnosis || "AI treatment draft"}
                      </p>
                      <p className="mt-1 text-xs text-[color:var(--muted)]">
                        {grounded
                          ? "Grounded web search was used to support this draft."
                          : "This draft is using local fallback guidance and still requires careful clinician review."}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-[color:var(--muted)]">
                      {isCheckupClosed ? "Checkup completed" : "Draft editable"}
                    </span>
                  </div>
                  <p className="mt-4 text-sm leading-7 text-[color:var(--foreground)]">{explanation}</p>
                </div>
              ) : null}
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Editable medication recommendations"
              subtitle="The AI suggestions are a starting point only. Doctors can change, remove, add, or select the final drugs to prescribe."
              right={
                isDoctor ? (
                  <PrimaryButton subtle onClick={addMedication} className="h-10 px-4 shadow-none">
                    Add drug
                  </PrimaryButton>
                ) : undefined
              }
            />

            <div className="space-y-4 px-6 py-6">
              {medications.length ? (
                medications.map((item, index) => (
                  <MedicationEditor
                    key={item.id}
                    index={index}
                    medication={item}
                    editable={isDoctor}
                    onChange={updateMedication}
                    onRemove={removeMedication}
                  />
                ))
              ) : (
                <div className="rounded-[24px] border border-dashed border-[color:var(--border-subtle)] px-4 py-6 text-sm text-[color:var(--muted)]">
                  No medication recommendation has been loaded yet. Add the doctor note and press `Load explanation`.
                </div>
              )}
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel className="bg-[linear-gradient(135deg,rgba(14,165,233,0.12),rgba(37,99,235,0.1))]">
            <div className="px-5 py-5">
              <h2 className="text-[18px] font-semibold tracking-[-0.03em] text-[color:var(--foreground-soft)]">How it works</h2>
              <div className="mt-4 space-y-4">
                {[
                  "Reception, admin, or nurse registers the patient and captures the visit reason.",
                  "The doctor writes the clinical note describing what is wrong with the patient.",
                  "Load explanation sends that note to AI for grounded drug suggestions and editable treatment guidance.",
                ].map((step, index) => (
                  <div key={step} className="flex gap-3">
                    <span className="text-xs font-semibold text-[color:var(--accent-strong)]">{String(index + 1).padStart(2, "0")}.</span>
                    <p className="text-sm leading-7 text-[color:var(--muted)]">{step}</p>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          <Panel>
            <div className="px-5 py-5">
              <p className="text-sm font-semibold text-[color:var(--foreground-soft)]">Source review</p>
              <p className="mt-1 text-xs text-[color:var(--muted)]">
                {sources.length
                  ? `${sources.length} source${sources.length === 1 ? "" : "s"} attached to the current draft.`
                  : "No grounded sources are attached yet."}
              </p>
              <button
                type="button"
                onClick={() => setIsAiModalOpen(true)}
                disabled={!hasGeneratedPlan}
                className="mt-4 text-sm font-semibold text-[color:var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                View treatment details
              </button>
            </div>
          </Panel>

          <div className="overflow-hidden rounded-[28px] border border-[color:var(--border-subtle)] bg-[#07192a] shadow-[var(--shadow-strong)]">
            <div className="min-h-[180px] bg-[linear-gradient(180deg,rgba(14,165,233,0.2),rgba(7,25,42,0.8)),url('/ice-background.svg')] bg-cover bg-center px-5 py-5">
              <div className="flex h-full flex-col justify-end">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-white">
                  <PillIcon className="h-4 w-4" />
                </div>
                <p className="mt-4 text-sm font-semibold text-white">{patientHeading}</p>
                <p className="mt-2 max-w-[24ch] text-xs leading-6 text-slate-200">
                  Doctor note drives the medication logic. AI suggestions remain editable before final prescription.
                </p>
                <div className="mt-4 inline-flex w-fit rounded-full bg-white/10 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-white/80">
                  {safetyReady ? "Ready for handoff" : doctorNote.trim() ? "Awaiting AI draft" : "Awaiting doctor note"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        title="Treatment plan"
        description="Review the doctor note, selected medications, AI reasoning, follow-up, and supporting sources in one place."
      >
        <div className="space-y-4">
          {hasGeneratedPlan ? (
            <>
              <InfoCard title="Patient information">
                <p><strong>Name:</strong> {report.patientName}</p>
                <p><strong>Visit reason:</strong> {report.visitReason}</p>
                <p><strong>Known illness:</strong> {report.illness}</p>
              </InfoCard>

              <InfoCard title="Doctor note">{report.doctorNote || "No doctor note provided yet."}</InfoCard>
              <InfoCard title="Suspected diagnosis">{report.suspectedDiagnosis || "Not specified"}</InfoCard>

              <InfoCard title="Selected medications">
                <MedicationSummaryList medications={report.medications.filter((item) => item.selected)} />
              </InfoCard>

              <InfoCard title="AI reasoning">{report.reasoning || "No reasoning loaded yet."}</InfoCard>
              <InfoCard title="Follow-up">{report.followUp || "No follow-up guidance loaded yet."}</InfoCard>
              <InfoCard title="Safety warning">{report.interactionWarning || "No safety warning loaded yet."}</InfoCard>

              <InfoCard title="Supporting sources">
                <SourceList sources={report.sources} />
              </InfoCard>

              <div className="flex flex-wrap gap-3">
                <PrimaryButton onClick={() => handleDownloadReport(report)}>
                  Download report
                </PrimaryButton>
                <PrimaryButton onClick={() => handleDownloadPdfReport(report)}>
                  Download PDF
                </PrimaryButton>
              </div>

              {isDoctor && !isCheckupClosed ? (
                <PrimaryButton onClick={handleCloseCheckup}>Close checkup</PrimaryButton>
              ) : isCheckupClosed ? (
                <div className="text-sm font-medium text-emerald-600">Checkup completed</div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-[color:var(--muted)]">
              Add the doctor note and load the AI explanation to build the treatment plan.
            </p>
          )}
        </div>
      </Modal>

      <Modal
        open={isExplanationModalOpen}
        onClose={() => setIsExplanationModalOpen(false)}
        title={suspectedDiagnosis || "Medication explanation"}
        description="Switch between a doctor-facing summary and a patient-facing explanation generated from the current note and selected drugs."
      >
        <div className="space-y-5">
          <div className="inline-flex rounded-2xl border border-[color:var(--border-subtle)] bg-[color:var(--surface-muted)] p-1">
            <button
              type="button"
              onClick={() => setExplanationView("doctor")}
              className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${
                explanationView === "doctor"
                  ? "bg-[linear-gradient(135deg,var(--accent),var(--accent-strong))] text-white"
                  : "text-[color:var(--muted)]"
              }`}
            >
              Doctor view
            </button>
            <button
              type="button"
              onClick={() => setExplanationView("patient")}
              className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${
                explanationView === "patient"
                  ? "bg-[linear-gradient(135deg,var(--accent),var(--accent-strong))] text-white"
                  : "text-[color:var(--muted)]"
              }`}
            >
              Patient view
            </button>
          </div>

          <div className="space-y-6 text-[15px] leading-7 text-[color:var(--foreground)]">
            {buildExplanationBlocks({
              view: explanationView,
              report,
            }).map((detail) => (
              <ExplanationBlock key={detail.label} label={detail.label} text={detail.text} />
            ))}
          </div>
        </div>
      </Modal>

      {toastMessage ? <Toast message={toastMessage} onClose={() => setToastMessage(null)} /> : null}
    </MedosPage>
  );
}

function hydrateCase(
  value: PrescriptionCaseData,
  setters: {
    setDoctorNote: (value: string) => void;
    setSuspectedDiagnosis: (value: string) => void;
    setExplanation: (value: string) => void;
    setReasoning: (value: string) => void;
    setFollowUp: (value: string) => void;
    setInteractionWarning: (value: string) => void;
    setMedications: (value: MedicationRecommendation[]) => void;
    setSources: (value: RecommendationSource[]) => void;
    setGrounded: (value: boolean) => void;
    setLastSavedAt: (value: string | null) => void;
  }
) {
  setters.setDoctorNote(value.doctorNote);
  setters.setSuspectedDiagnosis(value.suspectedDiagnosis);
  setters.setExplanation(value.explanation);
  setters.setReasoning(value.reasoning);
  setters.setFollowUp(value.followUp);
  setters.setInteractionWarning(value.interactionWarning);
  setters.setMedications(value.medications);
  setters.setSources(value.sources);
  setters.setGrounded(value.grounded);
  setters.setLastSavedAt(value.updatedAt);
}

function MedicationEditor({
  medication,
  editable,
  index,
  onChange,
  onRemove,
}: {
  medication: MedicationRecommendation;
  editable: boolean;
  index: number;
  onChange: (
    medicationId: string,
    field: keyof MedicationRecommendation,
    value: string | boolean
  ) => void;
  onRemove: (medicationId: string) => void;
}) {
  return (
    <div className="rounded-[24px] border border-[color:var(--border-subtle)] bg-[color:var(--surface-elevated)] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[color:var(--foreground-soft)]">Drug option {index + 1}</p>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[color:var(--muted)]">
            <input
              type="checkbox"
              checked={medication.selected}
              disabled={!editable}
              onChange={(event) => onChange(medication.id, "selected", event.target.checked)}
            />
            Select
          </label>
          {editable ? (
            <button
              type="button"
              onClick={() => onRemove(medication.id)}
              className="text-xs font-semibold text-rose-600"
            >
              Remove
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <TextField
          label="Drug"
          value={medication.name}
          onChange={(value) => onChange(medication.id, "name", value)}
          placeholder="E.g. Amoxicillin"
          readOnly={!editable}
        />
        <TextField
          label="Dosage"
          value={medication.dosage}
          onChange={(value) => onChange(medication.id, "dosage", value)}
          placeholder="E.g. 500 mg"
          readOnly={!editable}
        />
        <TextField
          label="Frequency"
          value={medication.frequency}
          onChange={(value) => onChange(medication.id, "frequency", value)}
          placeholder="E.g. Every 8 hours"
          readOnly={!editable}
        />
        <TextField
          label="Duration"
          value={medication.duration}
          onChange={(value) => onChange(medication.id, "duration", value)}
          placeholder="E.g. 5 days"
          readOnly={!editable}
        />
        <TextAreaField
          label="Instructions"
          value={medication.instructions}
          onChange={(value) => onChange(medication.id, "instructions", value)}
          placeholder="How the patient should take this medicine"
          readOnly={!editable}
          rows={3}
        />
        <TextAreaField
          label="Clinical rationale"
          value={medication.rationale}
          onChange={(value) => onChange(medication.id, "rationale", value)}
          placeholder="Why this medicine fits the note"
          readOnly={!editable}
          rows={3}
        />
      </div>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  readOnly?: boolean;
}) {
  return (
    <label className="block">
      <span className="med-label mb-2 block">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        className="med-input read-only:bg-[color:var(--surface-muted)] read-only:text-[color:var(--muted)]"
      />
    </label>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  readOnly = false,
  rows = 4,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  readOnly?: boolean;
  rows?: number;
}) {
  return (
    <label className="block">
      <span className="med-label mb-2 block">{label}</span>
      <textarea
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        className="med-textarea read-only:bg-[color:var(--surface-muted)] read-only:text-[color:var(--muted)]"
      />
    </label>
  );
}

function ReadOnlyStat({
  label,
  value,
  helper,
}: {
  label: string;
  value: string;
  helper: string;
}) {
  return (
    <div>
      <span className="med-label mb-2 block">{label}</span>
      <div className="med-input flex h-12 items-center">{value}</div>
      <p className="mt-2 text-xs text-[color:var(--muted)]">{helper}</p>
    </div>
  );
}

function ExplanationBlock({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="med-label">{label}</p>
      <p className="mt-2 text-[15px] text-[color:var(--foreground)]">{text}</p>
    </div>
  );
}

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="med-label mb-2 block">{title}</p>
      <div className="med-surface-muted rounded-2xl p-4 text-sm text-[color:var(--foreground)]">{children}</div>
    </div>
  );
}

function MedicationSummaryList({ medications }: { medications: MedicationRecommendation[] }) {
  if (!medications.length) {
    return <p>No selected medication yet.</p>;
  }

  return (
    <div className="space-y-3">
      {medications.map((item) => (
        <div key={item.id}>
          <p className="font-semibold text-[color:var(--foreground-soft)]">
            {[item.name, item.dosage].filter(Boolean).join(" ") || "Unnamed drug"}
          </p>
          <p className="mt-1 text-[color:var(--muted)]">
            {[item.frequency, item.duration].filter(Boolean).join(" for ") || "No schedule recorded"}
          </p>
          {item.instructions ? <p className="mt-1 text-[color:var(--muted)]">{item.instructions}</p> : null}
        </div>
      ))}
    </div>
  );
}

function SourceList({ sources }: { sources: RecommendationSource[] }) {
  if (!sources.length) {
    return <p>No supporting web sources were attached to this draft.</p>;
  }

  return (
    <div className="space-y-2">
      {sources.map((item) => (
        <a
          key={item.url}
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="block rounded-2xl border border-[color:var(--border-subtle)] bg-white/70 px-3 py-3 transition hover:border-[color:var(--border-strong)]"
        >
          <p className="font-semibold text-[color:var(--foreground-soft)]">{item.title}</p>
          <p className="mt-1 text-xs text-[color:var(--muted)]">{item.domain || item.url}</p>
        </a>
      ))}
    </div>
  );
}

function buildExplanationBlocks({
  view,
  report,
}: {
  view: "doctor" | "patient";
  report: TreatmentPlanReport;
}) {
  const selectedMedications = report.medications.filter((item) => item.selected);
  const medicationSummary = selectedMedications.length
    ? selectedMedications
        .map((item) => [item.name, item.dosage, item.frequency, item.duration].filter(Boolean).join(" | "))
        .join("; ")
    : "No drug has been selected yet.";

  if (view === "patient") {
    return [
      {
        label: "What the doctor found",
        text:
          report.suspectedDiagnosis || "The doctor is still reviewing the condition and final medicine choice.",
      },
      {
        label: "Why these medicines were suggested",
        text:
          report.explanation ||
          "These medicines were suggested to match the symptoms and help the patient start treatment quickly after doctor review.",
      },
      {
        label: "How to use the selected drugs",
        text: medicationSummary,
      },
      {
        label: "When to come back",
        text:
          report.followUp ||
          "Return for review if symptoms get worse, new problems appear, or the treatment does not help.",
      },
    ];
  }

  return [
    {
      label: "Doctor note",
      text: report.doctorNote || "No doctor note captured yet.",
    },
    {
      label: "Suspected diagnosis",
      text: report.suspectedDiagnosis || "No suspected diagnosis recorded yet.",
    },
    {
      label: "Medication explanation",
      text: report.explanation || "No medication explanation loaded yet.",
    },
    {
      label: "Clinical reasoning",
      text: report.reasoning || "No AI reasoning loaded yet.",
    },
    {
      label: "Selected drugs",
      text: medicationSummary,
    },
    {
      label: "Safety warning",
      text: report.interactionWarning || "No safety warning loaded yet.",
    },
  ];
}

function buildSeedDoctorNote(illness: string, visitReason: string) {
  const lines = [
    illness ? `Known illness: ${illness}.` : "",
    visitReason ? `Presenting complaint: ${visitReason}.` : "",
  ].filter(Boolean);

  return lines.join("\n");
}

function hasMedicationContent(item: MedicationRecommendation) {
  return Boolean(
    item.name.trim() ||
      item.dosage.trim() ||
      item.frequency.trim() ||
      item.duration.trim() ||
      item.instructions.trim() ||
      item.rationale.trim()
  );
}

function formatTimestamp(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function handleDownloadReport(report: TreatmentPlanReport) {
  const reportContent = buildReportContent(report);
  const blob = new Blob([reportContent], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `patient-treatment-report-${report.patientName.replace(/\s+/g, "-")}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function handleDownloadPdfReport(report: TreatmentPlanReport) {
  const reportContent = buildReportContent(report);
  const blob = createPdfBlob(reportContent);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `patient-treatment-report-${report.patientName.replace(/\s+/g, "-")}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function buildReportContent(report: TreatmentPlanReport) {
  const selectedMedications = report.medications.filter((item) => item.selected);
  const medicationsText = (selectedMedications.length ? selectedMedications : report.medications)
    .map((item, index) =>
      [
        `${index + 1}. ${[item.name, item.dosage].filter(Boolean).join(" ") || "Unnamed drug"}`,
        `Frequency: ${item.frequency || "Not specified"}`,
        `Duration: ${item.duration || "Not specified"}`,
        `Instructions: ${item.instructions || "Not specified"}`,
        `Rationale: ${item.rationale || "Not specified"}`,
      ].join("\n")
    )
    .join("\n\n");

  const sourcesText = report.sources.length
    ? report.sources.map((item, index) => `${index + 1}. ${item.title} - ${item.url}`).join("\n")
    : "No grounded sources attached.";

  return `
PATIENT TREATMENT REPORT
========================

PATIENT INFORMATION
-------------------
Name: ${report.patientName}
Age: ${report.patientAge}
Visit reason: ${report.visitReason}
Known illness: ${report.illness}

DOCTOR NOTE
-----------
${report.doctorNote || "No doctor note recorded"}

SUSPECTED DIAGNOSIS
-------------------
${report.suspectedDiagnosis || "Not specified"}

MEDICATION PLAN
---------------
${medicationsText || "No medication selected"}

EXPLANATION
-----------
${report.explanation || "Not available"}

CLINICAL REASONING
------------------
${report.reasoning || "Not available"}

FOLLOW-UP
---------
${report.followUp || "Not available"}

SAFETY WARNING
--------------
${report.interactionWarning || "Not available"}

SOURCES
-------
${sourcesText}
  `.trim();
}

function createPdfBlob(content: string) {
  const linesPerPage = 44;
  const normalizedLines = content.replace(/\r\n/g, "\n").split("\n");
  const pages = chunkLines(normalizedLines, linesPerPage);
  const objects: string[] = [];

  objects.push("<< /Type /Catalog /Pages 2 0 R >>");

  const pageObjectNumbers = pages.map((_, index) => 4 + index * 2);
  objects.push(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pageObjectNumbers
      .map((number) => `${number} 0 R`)
      .join(" ")}] >>`
  );

  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  pages.forEach((pageLines, index) => {
    const pageObjectNumber = 4 + index * 2;
    const contentObjectNumber = pageObjectNumber + 1;
    const stream = buildPdfStream(pageLines);

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`
    );
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";

  offsets.slice(1).forEach((offset) => {
    pdf += `${offset.toString().padStart(10, "0")} 00000 n \n`;
  });

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

function buildPdfStream(lines: string[]) {
  const commands = [
    "BT",
    "/F1 11 Tf",
    "50 760 Td",
    "14 TL",
  ];

  lines.forEach((line, index) => {
    const escaped = escapePdfText(line);
    commands.push(`(${escaped}) Tj`);

    if (index < lines.length - 1) {
      commands.push("T*");
    }
  });

  commands.push("ET");

  return commands.join("\n");
}

function escapePdfText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function chunkLines(lines: string[], size: number) {
  const chunks: string[][] = [];

  for (let index = 0; index < lines.length; index += size) {
    chunks.push(lines.slice(index, index + size));
  }

  return chunks;
}
