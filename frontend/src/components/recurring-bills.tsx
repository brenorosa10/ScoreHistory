import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { MoneyInput } from "@/components/money-input";
import {
  createRecurringBill,
  deleteRecurringBill,
  payRecurringBill,
  type RecurringBill,
} from "@/lib/api";
import { formatMoney, formatShortDate, parseMoney } from "@/lib/format";
import { EXPENSE_CATEGORIES } from "@/lib/ledger";
import { attentionLabel } from "@/lib/recurring";
import { expensesQueryKey, recurringQueryKey, recurringQueryOptions } from "@/lib/queries";
import { cn } from "@/lib/utils";

export function RecurringReminders({ compact = false }: { compact?: boolean }) {
  const { data } = useQuery(recurringQueryOptions());
  const alerts = (data ?? []).filter((bill) => bill.attention === "soon" || bill.attention === "overdue");
  if (alerts.length === 0) {
    return null;
  }

  return (
    <section className="grid gap-2">
      {!compact ? null : (
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <Bell className="size-4" />
            Contas a vencer
          </h2>
          <Link to="/gestao" search={{ aba: "financeiro" }} className="text-xs font-medium text-primary">
            Ver financeiro
          </Link>
        </div>
      )}
      <ul className="grid gap-2">
        {alerts.map((bill) => (
          <BillRow key={bill.id} bill={bill} />
        ))}
      </ul>
    </section>
  );
}

export function RecurringBillsSection() {
  const { data, isPending } = useQuery(recurringQueryOptions());
  const bills = data ?? [];

  return (
    <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs">
      <div>
        <h2 className="text-sm font-semibold">Despesas recorrentes</h2>
        <p className="text-xs text-muted-foreground">
          Mensalidade de clube, aula e outras contas com dia de vencimento.
        </p>
      </div>
      {isPending ? <p className="text-sm text-muted-foreground">Carregando...</p> : null}
      {bills.length === 0 && !isPending ? (
        <p className="text-sm text-muted-foreground">Nenhuma conta recorrente cadastrada.</p>
      ) : (
        <ul className="grid gap-2">
          {bills.map((bill) => (
            <BillRow key={bill.id} bill={bill} removable />
          ))}
        </ul>
      )}
      <NewBillForm />
    </section>
  );
}

function BillRow({ bill, removable = false }: { bill: RecurringBill; removable?: boolean }) {
  const queryClient = useQueryClient();
  const [yearText, monthText] = bill.openDue.slice(0, 10).split("-");
  const pay = useMutation({
    mutationFn: () => payRecurringBill(bill.id, Number(yearText), Number(monthText)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: recurringQueryKey });
      await queryClient.invalidateQueries({ queryKey: expensesQueryKey });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteRecurringBill(bill.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: recurringQueryKey });
    },
  });
  const showPay = bill.attention === "soon" || bill.attention === "overdue";

  return (
    <li className="grid gap-2 rounded-xl border px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{bill.label}</p>
          <p className="text-xs text-muted-foreground">
            {bill.category} · vence dia {bill.dueDay} · {formatMoney(bill.amount)}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-semibold",
            bill.attention === "overdue" && "bg-destructive/15 text-destructive",
            bill.attention === "soon" && "bg-amber-500/15 text-amber-800 dark:text-amber-200",
            bill.attention === "none" && "bg-muted text-muted-foreground",
          )}
        >
          {attentionLabel(bill.attention)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">Próximo vencimento: {formatShortDate(bill.openDue)}</p>
      {showPay || removable ? (
        <div className="flex gap-2">
          {showPay ? (
            <Button size="sm" loading={pay.isPending} onClick={() => pay.mutate()}>
              <Check />
              Marcar como pago
            </Button>
          ) : null}
          {removable ? (
            <Button size="sm" variant="outline" loading={remove.isPending} onClick={() => remove.mutate()}>
              <Trash2 />
              Remover
            </Button>
          ) : null}
        </div>
      ) : null}
      {pay.isError ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {pay.error instanceof Error ? pay.error.message : "Não foi possível lançar."}
        </p>
      ) : null}
    </li>
  );
}

function NewBillForm() {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<string>("Clube");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("5");
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => {
      const parsed = parseMoney(amount);
      const day = Number(dueDay);
      if (!label.trim() || parsed == null || parsed <= 0 || !Number.isInteger(day) || day < 1 || day > 31) {
        throw new Error("Preencha nome, valor e um dia de vencimento entre 1 e 31.");
      }
      return createRecurringBill({ label: label.trim(), category, amount: parsed, dueDay: day });
    },
    onSuccess: async () => {
      setLabel("");
      setAmount("");
      setError(null);
      await queryClient.invalidateQueries({ queryKey: recurringQueryKey });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    },
  });

  return (
    <form
      className="grid gap-3 border-t pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate();
      }}
    >
      <Field label="Nome" htmlFor="bill-label">
        <Input id="bill-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Mensalidade do clube" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Categoria" htmlFor="bill-category">
          <NativeSelect id="bill-category" value={category} onChange={(event) => setCategory(event.target.value)}>
            {EXPENSE_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Vencimento (dia)" htmlFor="bill-day">
          <Input id="bill-day" inputMode="numeric" value={dueDay} onChange={(event) => setDueDay(event.target.value)} />
        </Field>
      </div>
      <Field label="Valor" htmlFor="bill-amount">
        <MoneyInput id="bill-amount" value={amount} onChange={setAmount} />
      </Field>
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" loading={mutation.isPending}>
        Adicionar recorrente
      </Button>
    </form>
  );
}
