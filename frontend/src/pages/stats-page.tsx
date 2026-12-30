import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { WinRateChart } from "@/components/win-rate-chart";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { downloadMatchExport, type OpponentRecord, type StatsQuery } from "@/lib/api";
import { STATS_PERIODS, statsPeriodQuery, type StatsPeriod } from "@/lib/stats-period";
import { h2hScore, recordSummary, WIN_RATE_HINT, winRateTone } from "@/lib/record";
import { meQueryOptions, recordBoardQueryOptions, statsQueryOptions } from "@/lib/queries";
import { sportsOrTennis } from "@/lib/player-sports";
import { cn } from "@/lib/utils";

const SURFACES = ["Saibro", "Rápida", "Grama", "Areia"] as const;

export function StatsPage() {
  const { data: user } = useQuery(meQueryOptions());
  const [period, setPeriod] = useState<StatsPeriod>("month");
  const [sport, setSport] = useState("");
  const [surface, setSurface] = useState("");
  const [matchType, setMatchType] = useState<"" | "singles" | "doubles">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const selectedPeriod = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    selectedPeriod.current?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [period]);
  const window = statsPeriodQuery(period, new Date(), { from, to });
  const query: StatsQuery = {
    ...window,
    sport: sport || undefined,
    surface: surface || undefined,
    matchType: matchType || undefined,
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
          <div className="grid gap-2">
            <p className="text-sm font-medium" id="periodo-label">Período</p>
            <div
              role="radiogroup"
              aria-labelledby="periodo-label"
              className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
            >
              {STATS_PERIODS.map((item) => {
                const selected = period === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    ref={selected ? selectedPeriod : undefined}
                    onClick={() => setPeriod(item.value)}
                    className={cn(
                      "h-10 shrink-0 rounded-full border px-3.5 text-sm font-semibold outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      selected ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-muted-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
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
