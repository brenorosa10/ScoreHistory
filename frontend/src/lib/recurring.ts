export const SOON_DAYS = 7;

export type BillAttention = "none" | "soon" | "overdue";

export function dueDate(year: number, month: number, dueDay: number): Date {
  const days = new Date(year, month, 0).getDate();
  const day = Math.min(Math.max(dueDay, 1), days);
  return new Date(year, month - 1, day);
}

export function attentionFor(due: Date, today: Date, soonDays = SOON_DAYS): BillAttention {
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (dueDay < todayDay) {
    return "overdue";
  }
  const limit = new Date(todayDay);
  limit.setDate(limit.getDate() + soonDays);
  if (dueDay <= limit) {
    return "soon";
  }
  return "none";
}

export function attentionLabel(attention: BillAttention): string {
  if (attention === "overdue") {
    return "Atrasada";
  }
  if (attention === "soon") {
    return "Vence em breve";
  }
  return "Em dia";
}
