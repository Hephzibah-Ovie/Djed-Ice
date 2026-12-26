import { z } from "zod";

import { getAiClient } from "@/lib/gemini";
import {
  buildFallbackPrescriptionRecommendation,
  normalizePrescriptionRecommendation,
  type PrescriptionRecommendationInput,
  type PrescriptionRecommendationResult,
  type RecommendationSource,
} from "@/lib/prescription-recommendations";

const medicationSchema = z.object({
  name: z.string().optional(),
  dosage: z.string().optional(),
  frequency: z.string().optional(),
  duration: z.string().optional(),
  instructions: z.string().optional(),
  rationale: z.string().optional(),
});

const sourceSchema = z.object({
  title: z.string().optional(),
  url: z.string().optional(),
  domain: z.string().optional(),
});

const requestSchema = z.object({
  patientName: z.string().optional(),
  patientAge: z.string().optional(),
  illness: z.string().nullable().optional(),
  visitReason: z.string().nullable().optional(),
  doctorNote: z.string().min(10, "Doctor note must be at least 10 characters."),
});

const responseSchema = z.object({
  suspectedDiagnosis: z.string().optional(),
  explanation: z.string().optional(),
  reasoning: z.string().optional(),
  followUp: z.string().optional(),
  interactionWarning: z.string().optional(),
  medications: z.array(medicationSchema).optional(),
  sources: z.array(sourceSchema).optional(),
});

const recommendationJsonSchema = {
  type: "object",
  properties: {
    suspectedDiagnosis: { type: "string" },
    explanation: { type: "string" },
    reasoning: { type: "string" },
    followUp: { type: "string" },
    interactionWarning: { type: "string" },
    medications: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          dosage: { type: "string" },
          frequency: { type: "string" },
          duration: { type: "string" },
          instructions: { type: "string" },
          rationale: { type: "string" },
        },
        required: ["name", "dosage", "frequency", "duration", "instructions", "rationale"],
        additionalProperties: false,
      },
    },
    sources: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          url: { type: "string" },
          domain: { type: "string" },
        },
        required: ["title", "url", "domain"],
        additionalProperties: false,
      },
    },
  },
  required: [
    "suspectedDiagnosis",
    "explanation",
    "reasoning",
    "followUp",
    "interactionWarning",
    "medications",
    "sources",
  ],
  additionalProperties: false,
};

// Not a route. Review provider failure handling before restoring generation.
export async function generateDraft(req: Request) {
  let input: PrescriptionRecommendationInput;

  try {
    input = requestSchema.parse(await req.json());
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : "Invalid request body.";
    return Response.json({ error: message }, { status: 400 });
  }

  const fallback = buildFallbackPrescriptionRecommendation(input);

  try {
    if (!process.env.GEMINI_API_KEY) {
      return Response.json(fallback);
    }

    const ai = getAiClient();
    const result = await ai.models.generateContent({
      model: "gemini-2.5-pro",
      contents: buildPrompt(input),
      config: {
        temperature: 0.2,
        maxOutputTokens: 1800,
        responseMimeType: "application/json",
        responseJsonSchema: recommendationJsonSchema,
        tools: [{ googleSearch: {} }],
        systemInstruction: [
          "You are a hospital clinical decision support assistant.",
          "Use grounded web search when needed to support current outpatient medication guidance.",
          "Do not claim a final diagnosis with certainty.",
          "If the presentation suggests an emergency or requires in-person escalation, state that clearly and avoid casual outpatient prescribing.",
          "Return conservative, editable medication suggestions that a doctor will review.",
          "Prefer generic medication names when possible.",
          "Return JSON only.",
        ].join(" "),
      },
    });

    const parsed = parseModelResponse(result.text, fallback);
    const groundedSources = extractGroundedSources(result);
    const normalized = normalizePrescriptionRecommendation({
      ...parsed,
      sources: mergeSources(parsed.sources, groundedSources),
      grounded: groundedSources.length > 0,
    });

    return Response.json(normalized);
  } catch {
    return Response.json(fallback);
  }
}

function buildPrompt(input: PrescriptionRecommendationInput) {
  return `
Generate a structured outpatient medication recommendation for a doctor to review.

Patient name: ${input.patientName || "Unknown"}
Patient age: ${input.patientAge || "Unknown"}
Known illness: ${input.illness || "Not provided"}
Visit reason: ${input.visitReason || "Not provided"}
Doctor note:
${input.doctorNote}

Requirements:
- Use the doctor note as the primary source of truth.
- Suggest up to 4 editable medications.
- For each medication include name, dosage, frequency, duration, instructions, and rationale.
- Include a short suspected diagnosis label.
- Include an explanation, clinical reasoning, follow-up advice, and an interaction warning.
- If the case is unsafe for routine outpatient treatment, say so in the explanation and reasoning.
- If grounded search results are used, include source links when possible.
  `.trim();
}

function parseModelResponse(
  rawText: string | undefined,
  fallback: PrescriptionRecommendationResult
) {
  if (!rawText) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(stripCodeFence(rawText));
    const validated = responseSchema.parse(parsed);
    return normalizePrescriptionRecommendation(validated);
  } catch {
    return fallback;
  }
}

function extractGroundedSources(result: unknown): RecommendationSource[] {
  const candidateSources =
    getGroundingChunks((result as { candidates?: Array<{ groundingMetadata?: unknown }> })?.candidates?.[0]) ||
    getGroundingChunks(result as { groundingMetadata?: unknown }) ||
    [];

  return candidateSources
    .map((item) => item?.web)
    .filter(Boolean)
    .map((item) => ({
      title: item?.title || item?.uri || "Clinical source",
      url: item?.uri || "",
      domain: item?.domain || extractDomain(item?.uri || ""),
    }))
    .filter((item) => item.url);
}

function getGroundingChunks(value: { groundingMetadata?: unknown } | undefined) {
  const metadata = value?.groundingMetadata as
    | { groundingChunks?: Array<{ web?: { uri?: string; title?: string; domain?: string } }> }
    | undefined;

  return metadata?.groundingChunks;
}

function mergeSources(
  primary: RecommendationSource[],
  secondary: RecommendationSource[]
) {
  const deduped = new Map<string, RecommendationSource>();

  [...primary, ...secondary].forEach((item) => {
    if (!item.url || deduped.has(item.url)) {
      return;
    }

    deduped.set(item.url, item);
  });

  return Array.from(deduped.values()).slice(0, 6);
}

function stripCodeFence(value: string) {
  return value.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
}

function extractDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
