import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, Trophy } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listTournaments } from "@/lib/api";

export function TournamentsPage() {
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  const tournaments = useQuery({ queryKey: ["tournaments"], queryFn: listTournaments, enabled: online });
  const rows = tournaments.data ?? [];

  return (
    <>
      <PageHeader
        title="Torneios"
        action={
          <Button asChild size="sm">
            <Link to="/torneios/novo">
              <Plus />
              Novo
            </Link>
          </Button>
        }
      />
      <main className="grid gap-3 px-4 pt-4">
        {!online ? (
          <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
            Torneios precisam de internet. Conecte-se para ver a chave e os resultados.
          </p>
        ) : null}
        {online && tournaments.isPending ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
        {rows.filter((item) => item.role === "owner").length === 0 && rows.filter((item) => item.role === "participant").length === 0 && online && !tournaments.isPending ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum torneio ainda.</p>
        ) : null}
        <Group title="Meus torneios" rows={rows.filter((item) => item.role === "owner")} />
        <Group title="Participando" rows={rows.filter((item) => item.role === "participant")} />
      </main>
    </>
  );
}

function Group({ title, rows }: { title: string; rows: { id: string; name: string; status: string; championName?: string | null; sport?: string | null }[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {rows.map((item) => (
        <Link key={item.id} to="/torneios/$tournamentId" params={{ tournamentId: item.id }} className="flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-xs">
          <Trophy className="size-5 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{item.name}</span>
            <span className="text-xs text-muted-foreground">{item.sport ?? "Esporte livre"}{item.championName ? ` · Campeão: ${item.championName}` : ""}</span>
          </span>
          <span className={item.status === "finished" ? "rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success" : "rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning"}>
            {item.status === "finished" ? "Finalizado" : "Em andamento"}
          </span>
        </Link>
      ))}
    </section>
  );
}
