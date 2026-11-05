export function formatDate(date: string | null | undefined): string {
  if (!date) return '—';
  const dateOnly = date.includes('T') ? date.split('T')[0] : date;
  const [y, m, d] = dateOnly.split('-');
  if (!y || !m || !d) return date;
  return `${d}.${m}.${y}`;
}
