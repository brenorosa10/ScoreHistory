import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { WinRateChart } from "@/components/win-rate-chart";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { downloadMatchExport, type StatsQuery } from "@/lib/api";
import { recordSummary, WIN_RATE_HINT } from "@/lib/record";
import { meQueryOptions, statsQueryOptions } from "@/lib/queries";
import { sportsOrTennis } from "@/lib/player-sports";

const SURFACES = ["Saibro", "Rápida", "Grama", "Areia"] as const;

export function StatsPage() {
  const { data: user } = useQuery(meQueryOptions());
  const [period, setPeriod] = useState<NonNullable<StatsQuery["period"]>>("month");
  const [sport, setSport] = useState("");
  const [surface, setSurface] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const query: StatsQuery = {
    period,
    sport: sport || undefined,
    surface: surface || undefined,
    from: period === "range" ? from || undefined : undefined,
    to: period === "range" ? to || undefined : undefined,
  };
  const { data, isPending, isError } = useQuery(statsQueryOptions(query));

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
      <main className="grid gap-5 px-4 pt-4">
        <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs">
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

        {isPending ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
        {isError ? <p className="text-sm text-destructive">Não foi possível carregar as estatísticas.</p> : null}
        {data ? (
          <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Aproveitamento</p>
            <p className="text-4xl font-bold tabular-nums">{data.winRate}%</p>
            <p className="text-sm text-muted-foreground">
              {data.played === 0 ? "Nenhuma partida no filtro" : recordSummary(data.wins, data.draws, data.losses)}
            </p>
            <p className="text-[0.65rem] text-muted-foreground">{WIN_RATE_HINT}</p>
            <WinRateChart points={data.series} />
          </section>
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
