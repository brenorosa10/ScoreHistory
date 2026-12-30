import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { WinRateChart } from "@/components/win-rate-chart";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { downloadMatchExport, type OpponentRecord, type StatsQuery } from "@/lib/api";
import { h2hScore, recordSummary, WIN_RATE_HINT, winRateTone } from "@/lib/record";
import { meQueryOptions, recordBoardQueryOptions, statsQueryOptions } from "@/lib/queries";
import { sportsOrTennis } from "@/lib/player-sports";
import { cn } from "@/lib/utils";

const SURFACES = ["Saibro", "Rápida", "Grama", "Areia"] as const;

export function StatsPage() {
  const { data: user } = useQuery(meQueryOptions());
  const [period, setPeriod] = useState<NonNullable<StatsQuery["period"]>>("month");
  const [sport, setSport] = useState("");
  const [surface, setSurface] = useState("");
  const [matchType, setMatchType] = useState<"" | "singles" | "doubles">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const query: StatsQuery = {
    period,
    sport: sport || undefined,
    surface: surface || undefined,
    matchType: matchType || undefined,
    from: period === "range" ? from || undefined : undefined,
    to: period === "range" ? to || undefined : undefined,
  };
  const { data, isPending, isError } = useQuery(statsQueryOptions(query));
  const { data: board } = useQuery(recordBoardQueryOptions(query));

  async function exportFile(kind: "csv" | "xlsx") {
    setExportError(null);
    try {
      await downloadMatchExport(kind);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Não foi possível exportar.");
    }
  }

  return (
    <>
      <PageHeader title="Estatísticas" description="Aproveitamento" back />
      <main className="grid gap-5 px-4 pt-4 md:px-8">
        <section className="grid gap-3 rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]">
          <Field label="Período" htmlFor="periodo">
            <NativeSelect
              id="periodo"
              value={period}
              onChange={(event) => setPeriod(event.target.value as NonNullable<StatsQuery["period"]>)}
            >
              <option value="month">Mês atual</option>
              <option value="year">Ano atual</option>
              <option value="range">Intervalo</option>
            </NativeSelect>
          </Field>
          {period === "range" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="De" htmlFor="de">
                <Input id="de" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
              </Field>
              <Field label="Até" htmlFor="ate">
                <Input id="ate" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
              </Field>
            </div>
          ) : null}
          <Field label="Tipo" htmlFor="tipo">
            <NativeSelect id="tipo" value={matchType} onChange={(event) => setMatchType(event.target.value as "" | "singles" | "doubles")}>
              <option value="">Todos</option>
              <option value="singles">Simples</option>
              <option value="doubles">Duplas</option>
            </NativeSelect>
          </Field>
          <Field label="Esporte" htmlFor="esporte">
            <NativeSelect id="esporte" value={sport} onChange={(event) => setSport(event.target.value)}>
              <option value="">Todos</option>
              {sportsOrTennis(user?.sports).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Superfície" htmlFor="superficie" hint="Opcional na partida">
            <NativeSelect id="superficie" value={surface} onChange={(event) => setSurface(event.target.value)}>
              <option value="">Todas</option>
              {SURFACES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value="__none__">Sem superfície</option>
            </NativeSelect>
          </Field>
        </section>

        {isPending ? (
          <div className="grid gap-3">
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
            </div>
            <Skeleton className="h-48 rounded-3xl" />
          </div>
        ) : null}
        {isError ? <p className="text-sm text-destructive">Não foi possível carregar as estatísticas.</p> : null}
        {data ? (
          <>
            <section className="grid grid-cols-3 gap-2">
              <SummaryCard label="Vitórias" value={data.wins} tone="success" />
              <SummaryCard label="Derrotas" value={data.losses} tone="destructive" />
              <SummaryCard label="Empates" value={data.draws} tone="warning" />
            </section>
            <section className="grid gap-3 rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Aproveitamento</p>
              <p className={cn("text-4xl font-bold tabular-nums", winRateClass(data.winRate, data.played))}>
                {data.winRate}%
              </p>
              <p className="text-sm text-muted-foreground">
                {data.played === 0 ? "Nenhuma partida no filtro" : recordSummary(data.wins, data.draws, data.losses)}
              </p>
              <p className="text-[0.65rem] text-muted-foreground">{WIN_RATE_HINT}</p>
              <WinRateChart points={data.series} />
            </section>
            <section className="grid gap-3">
              <h2 className="text-base font-semibold">Com quem você mais ganha</h2>
              <RecordList items={board?.mostWins ?? []} empty="Ainda não há vitórias neste filtro." tone="success" />
              <h2 className="text-base font-semibold">Com quem você mais perde</h2>
              <RecordList items={board?.mostLosses ?? []} empty="Ainda não há derrotas neste filtro." tone="destructive" />
            </section>
          </>
        ) : null}

        <section className="grid gap-2">
          <h2 className="text-base font-semibold">Partidas</h2>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => void exportFile("csv")}>
              Exportar CSV
            </Button>
            <Button type="button" variant="outline" onClick={() => void exportFile("xlsx")}>
              Exportar XLSX
            </Button>
          </div>
          <Button asChild variant="secondary">
            <Link to="/partidas/importar">Importar planilha</Link>
          </Button>
          {exportError ? <p className="text-sm text-destructive">{exportError}</p> : null}
        </section>
      </main>
    </>
  );
}

function winRateClass(winRate: number, played: number): string {
  const tone = winRateTone(winRate, played);
  if (tone === "high") {
    return "text-success";
  }
  if (tone === "mid") {
    return "text-warning";
  }
  if (tone === "low") {
    return "text-destructive";
  }
  return "text-foreground";
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "success" | "destructive" | "warning";
}) {
  const toneClass =
    tone === "success"
      ? "bg-success/15 text-success"
      : tone === "destructive"
        ? "bg-destructive/15 text-destructive"
        : "bg-warning/15 text-warning";
  return (
    <div className={cn("grid min-w-0 gap-1 rounded-2xl p-3", toneClass)}>
      <p className="text-2xl leading-none font-bold tabular-nums">{value}</p>
      <p className="text-xs font-medium">{label}</p>
    </div>
  );
}

function RecordList({
  items,
  empty,
  tone,
}: {
  items: OpponentRecord[];
  empty: string;
  tone: "success" | "destructive";
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="grid gap-2">
      {items.map((item) => (
        <li key={item.opponentId}>
          <Link
            to="/adversarios/$opponentId"
            params={{ opponentId: item.opponentId }}
            className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border bg-card px-3 py-3 text-sm shadow-[var(--shadow-card)]"
          >
            <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
            <span className={cn("shrink-0 font-semibold tabular-nums", tone === "success" ? "text-success" : "text-destructive")}>
              {h2hScore(item.wins, item.losses, item.draws)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
