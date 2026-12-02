import { describe, expect, it } from "vitest";
import { attentionFor, dueDate } from "@/lib/recurring";

describe("lembretes de despesas recorrentes", () => {
  it("marca vencimento próximo e atraso", () => {
    const today = new Date(2026, 11, 2);
    expect(attentionFor(dueDate(2026, 12, 8), today)).toBe("soon");
    expect(attentionFor(dueDate(2026, 12, 1), today)).toBe("overdue");
    expect(attentionFor(dueDate(2026, 12, 20), today)).toBe("none");
  });

  it("ajusta o dia 31 para o último dia do mês", () => {
    const due = dueDate(2026, 2, 31);
    expect(due.getDate()).toBe(28);
  });
});
