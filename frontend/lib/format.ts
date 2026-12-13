// Cosmetic Route53-style ID, derived from the numeric DB id.
export const zoneDisplayId = (id: number) => "Z" + String(id).padStart(12, "0") + "RT53";
