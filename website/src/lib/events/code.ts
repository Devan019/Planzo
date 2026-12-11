const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_SUFFIX_LENGTH = 6;

function generateRandomSuffix(length: number = CODE_SUFFIX_LENGTH): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);

  let result = "";
  for (let index = 0; index < length; index++) {
    result += CODE_ALPHABET[bytes[index] % CODE_ALPHABET.length];
  }
  return result;
}

/**
 * Generates an uppercase event code in EVT-YYYY-XXXXXX format (e.g. EVT-2026-A8K92F)
 * without including any database ObjectId values.
 */
export function generateEventCode(referenceDate?: Date | string): string {
  let year = new Date().getFullYear();

  if (referenceDate !== undefined) {
    const parsed =
      referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    if (!Number.isNaN(parsed.getTime())) {
      year = parsed.getFullYear();
    }
  }

  return `EVT-${year}-${generateRandomSuffix()}`;
}

/**
 * Generates an uppercase unique ticket code in TKT-YYYY-XXXXXXXX format (e.g. TKT-2026-A8K92F3B).
 */
export function generateTicketCode(referenceDate?: Date | string): string {
  let year = new Date().getFullYear();

  if (referenceDate !== undefined) {
    const parsed =
      referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    if (!Number.isNaN(parsed.getTime())) {
      year = parsed.getFullYear();
    }
  }

  return `TKT-${year}-${generateRandomSuffix(8)}`;
}
