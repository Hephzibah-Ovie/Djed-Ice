// Browser-local demo sessions cannot establish a clinician's server identity.
// Do not read patient input or initialize a provider until authorization exists.
export function clinicalAiUnavailable(): Response {
  return Response.json(
    { error: "Clinical AI is unavailable until secure clinician sign-in is configured." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
