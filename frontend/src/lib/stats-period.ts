export const STATS_TIME_ZONE = "America/Sao_Paulo";

export type StatsPeriod = "year" | "quarter" | "month" | "week" | "range";

export const STATS_PERIODS: { value: StatsPeriod; label: string }[] = [
  { value: "year", label: "Ano atual" },
  { value: "quarter", label: "Últimos 3 meses" },
  { value: "month", label: "Mês atual" },
  { value: "week", label: "Semana atual" },
  { value: "range", label: "Intervalo" },
];

type CivilDate = { year: number; month: number; day: number };

export function statsPeriodQuery(
  period: StatsPeriod,
  now: Date = new Date(),
  custom?: { from?: string; to?: string },
): { period: "month" | "year" | "range"; from?: string; to?: string } {
  if (period === "month") {
    return { period: "month" };
  }
  if (period === "year") {
    return { period: "year" };
  }
  if (period === "range") {
    return {
      period: "range",
      from: custom?.from || undefined,
      to: custom?.to || undefined,
    };
  }

  const today = civilDateInZone(now, STATS_TIME_ZONE);
  const start = period === "week" ? startOfWeek(today) : addMonths(today, -3);
  return {
    period: "range",
    from: formatCivil(start),
    to: formatCivil(today),
  };
}

export function civilDateInZone(now: Date, timeZone: string): CivilDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return {
    year: Number(part(parts, "year")),
    month: Number(part(parts, "month")),
    day: Number(part(parts, "day")),
  };
}

function startOfWeek(today: CivilDate): CivilDate {
  const weekday = weekdayInZone(today);
  const mondayOffset = weekday === 0 ? 6 : weekday - 1;
  return addDays(today, -mondayOffset);
}

function weekdayInZone(today: CivilDate): number {
  const utcNoon = Date.UTC(today.year, today.month - 1, today.day, 15, 0, 0);
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: STATS_TIME_ZONE,
    weekday: "short",
  }).format(new Date(utcNoon));
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(label);
}

function addMonths(date: CivilDate, delta: number): CivilDate {
  const monthIndex = date.month - 1 + delta;
  const year = date.year + Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12 + 1;
  const day = Math.min(date.day, daysInMonth(year, month));
  return { year, month, day };
}

function addDays(date: CivilDate, delta: number): CivilDate {
  const utc = new Date(Date.UTC(date.year, date.month - 1, date.day + delta));
  return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatCivil(date: CivilDate): string {
  return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((item) => item.type === type)?.value ?? "";
}
