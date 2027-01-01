export type HospitalChoice = {id:string} | {name:string};
export function parseHospital(value:unknown): HospitalChoice | null {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 1) return null;
  if ("id" in value && typeof value.id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.id)) return {id:value.id};
  if ("name" in value && typeof value.name === "string") {
    const name=value.name.trim();
    if (name.length>=2 && name.length<=120 && !/[\u0000-\u001f\u007f]/.test(name)) return {name};
  }
  return null;
}
