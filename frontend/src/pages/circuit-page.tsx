import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { getCircuit } from "@/lib/api";

export function CircuitPage() {
  const { circuitId } = useParams({ from: "/app/circuitos/$circuitId" });
  const circuit = useQuery({ queryKey: ["circuit", circuitId], queryFn: () => getCircuit(circuitId) });
  const data = circuit.data;
  return (
    <>
      <PageHeader title={data?.name ?? "Circuito"} back />
      <main className="grid gap-4 px-4 pt-4 pb-8">
        {circuit.isPending ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
        {data && data.etapas.length === 0 ? <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Este circuito ainda não tem etapas.</p> : null}
        <div className="flex gap-2 overflow-x-auto">
          {data?.etapas.map((stage) => (
            <Link key={stage.id} to="/torneios/$tournamentId" params={{ tournamentId: stage.id }} className="shrink-0 rounded-full bg-primary/15 px-3 py-1.5 text-sm font-medium text-primary">
              {stage.stageOrder}. {stage.name}
            </Link>
          ))}
        </div>
        {data?.categories.map((category) => (
          <section key={category.name} className="overflow-x-auto rounded-2xl border bg-card">
            <h2 className="px-3 py-3 text-sm font-semibold">{category.name}</h2>
            <table className="w-full min-w-[22rem] text-left text-xs">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th className="sticky left-0 bg-muted px-2 py-2 font-medium">Jogador</th>
                  {data.etapas.map((stage) => <th key={stage.id} className="px-2 py-2 font-medium">{stage.stageOrder}</th>)}
                  <th className="px-2 py-2 font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {category.rows.map((row, index) => (
                  <tr key={row.name} className={index === 0 ? "border-t bg-success/10" : "border-t"}>
                    <td className={index === 0 ? "sticky left-0 bg-success/10 px-2 py-2 font-medium" : "sticky left-0 bg-card px-2 py-2 font-medium"}>{index + 1}. {row.name}</td>
                    {row.points.map((points, pointIndex) => <td key={pointIndex} className="px-2 py-2 tabular-nums">{points}</td>)}
                    <td className="px-2 py-2 font-semibold tabular-nums">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </main>
    </>
  );
}
