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
      <main className="grid gap-4 px-4 pt-4">
        {data?.etapas.map((stage) => (
          <Link key={stage.id} to="/torneios/$tournamentId" params={{ tournamentId: stage.id }} className="text-sm font-medium text-primary">
            {stage.stageOrder}. {stage.name}
          </Link>
        ))}
        {data?.categories.map((category) => (
          <section key={category.name} className="overflow-x-auto rounded-2xl border">
            <h2 className="px-3 py-2 font-semibold">{category.name}</h2>
            <table className="w-full text-left text-xs">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th className="px-2 py-2">Jogador</th>
                  {data.etapas.map((stage) => <th key={stage.id} className="px-2 py-2">{stage.stageOrder}</th>)}
                  <th className="px-2 py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {category.rows.map((row) => (
                  <tr key={row.name} className="border-t">
                    <td className="px-2 py-2 font-medium">{row.name}</td>
                    {row.points.map((points, index) => <td key={index} className="px-2 py-2">{points}</td>)}
                    <td className="px-2 py-2 font-semibold">{row.total}</td>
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
