const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });

export function calendarDate(now = new Date(), offsetDays = 0): string {
  return moscowDate.format(new Date(now.getTime() + offsetDays * 86_400_000));
}

export function currentNaryadPeriod(now = new Date()) {
  const [year, month] = calendarDate(now).split('-').map(Number);
  return {
    from: month <= 3 ? `${year - 1}-10-01` : `${year}-01-01`,
    to: `${year + 1}-01-01`,
  };
}

export function isCalendarDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
