const PHONE_RE = /(?:\+?[78][\s\-]*)?\(?\d{3}\)?[\s\-]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}/g;

export function extractPhones(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const m of raw.matchAll(PHONE_RE)) {
    let digits = m[0].replace(/\D/g, '');
    if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) {
      digits = digits.slice(1);
    }
    if (digits.length !== 10) continue;
    const normalized = '+7' + digits;
    if (!out.includes(normalized)) out.push(normalized);
  }
  return out;
}

export function normalizePhone(raw: string | null | undefined): string | null {
  const phones = extractPhones(raw);
  return phones[0] ?? null;
}
