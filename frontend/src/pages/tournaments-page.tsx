import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, Trophy } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listTournaments, type TournamentSummary } from "@/lib/api";

export function TournamentsPage() {
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  const tournaments = useQuery({ queryKey: ["tournaments"], queryFn: listTournaments, enabled: online });
  const rows = tournaments.data ?? [];
  const empty = rows.length === 0 && online && !tournaments.isPending;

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
      <main className="grid gap-5 px-4 pt-4 pb-8 md:px-8">
        {!online ? (
          <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
            Torneios precisam de internet. Conecte-se para ver a chave e os resultados.
          </p>
        ) : null}
        {online && tournaments.isPending ? (
          <div className="grid gap-2">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
          </div>
        ) : null}
        {empty ? (
          <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-10 text-center">
            <Trophy className="size-8 text-primary" />
            <p className="font-semibold">Nenhum torneio ainda</p>
            <p className="text-sm text-muted-foreground">Crie uma etapa ou importe a planilha do clube.</p>
            <Button asChild className="mt-2"><Link to="/torneios/novo">Novo torneio</Link></Button>
          </div>
        ) : null}
        <Group title="Meus torneios" rows={rows.filter((item) => item.role === "owner")} />
        <Group title="Participando" rows={rows.filter((item) => item.role === "participant")} />
      </main>
    </>
  );
}

function Group({ title, rows }: { title: string; rows: TournamentSummary[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-2">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      {rows.map((item) => (
        <Link key={item.id} to="/torneios/$tournamentId" params={{ tournamentId: item.id }} className="grid gap-2 rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)] transition-colors active:bg-accent">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"><Trophy className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold break-words">{item.name}</span>
              <span className="text-xs text-muted-foreground">{item.sport ?? "Esporte livre"}{item.startsOn ? ` · ${formatDay(item.startsOn)}` : ""}</span>
            </span>
            <span className={item.status === "finished" ? "shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success" : "shrink-0 rounded-full bg-warning/20 px-2 py-0.5 text-xs font-semibold text-warning-foreground"}>
              {item.status === "finished" ? "Finalizado" : "Em andamento"}
            </span>
          </div>
          {item.championName ? <p className="text-sm text-muted-foreground">Campeão: <span className="font-medium text-foreground">{item.championName}</span></p> : null}
        </Link>
      ))}
    </section>
  );
}

function formatDay(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return day && month && year ? `${day}/${month}/${year}` : value;
}
