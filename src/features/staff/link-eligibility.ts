export const eligibilityMessages = {
  eligible: "The records meet the linking rules. This does not verify identity or grant access.",
  already_linked: "These records are already linked.",
  blocked: "These records cannot be linked.",
  unavailable: "This pair is unavailable for verification.",
} as const;

export type Eligibility = keyof typeof eligibilityMessages;

export function isEligibility(value: unknown): value is Eligibility {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(eligibilityMessages, value);
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function isPair(value: unknown): value is {staffId:string; profileId:string} {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2) return false;
  return "staffId" in value && typeof value.staffId === "string" && uuid.test(value.staffId) &&
    "profileId" in value && typeof value.profileId === "string" && uuid.test(value.profileId);
}
