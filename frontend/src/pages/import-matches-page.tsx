import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { commitMatchImport, previewMatchImport, type ImportPreview } from "@/lib/api";
import { goalsQueryKey, matchesQueryKey, opponentsQueryKey, statsQueryKey } from "@/lib/queries";

export function ImportMatchesPage() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewMutation = useMutation({
    mutationFn: previewMatchImport,
    onSuccess: (result) => {
      setPreview(result);
      setError(null);
    },
    onError: (reason: Error) => setError(reason.message),
  });

  const commitMutation = useMutation({
    mutationFn: commitMatchImport,
    onSuccess: async (result) => {
      setPreview(result);
      await queryClient.invalidateQueries({ queryKey: matchesQueryKey });
      await queryClient.invalidateQueries({ queryKey: opponentsQueryKey });
      await queryClient.invalidateQueries({ queryKey: statsQueryKey });
      await queryClient.invalidateQueries({ queryKey: goalsQueryKey });
    },
    onError: (reason: Error) => setError(reason.message),
  });

  const blocked = !preview || preview.issues.length > 0 || preview.rows.length === 0;

  return (
    <>
      <PageHeader title="Importar partidas" description="CSV ou XLSX" back />
      <main className="grid gap-4 px-4 pt-4">
        <p className="text-sm text-muted-foreground">
          Colunas: data, adversario, placar, resultado (V, D ou E), esporte, superficie, parceiro,
          segundo_adversario, observacoes. Placar incompleto, como 4-1, é aceito. Superfície pode ficar vazia.
          Adversários novos são criados na importação.
        </p>
        <input
          aria-label="Arquivo de partidas"
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="text-sm"
          onChange={(event) => {
            const next = event.target.files?.[0] ?? null;
            setFile(next);
            setPreview(null);
            if (next) {
              previewMutation.mutate(next);
            }
          }}
        />
        {previewMutation.isPending ? <p className="text-sm text-muted-foreground">Lendo arquivo…</p> : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {preview && preview.issues.length > 0 ? (
          <ul className="grid gap-1 rounded-2xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
            {preview.issues.map((issue) => (
              <li key={`${issue.line}-${issue.message}`}>
                Linha {issue.line}: {issue.message}
              </li>
            ))}
          </ul>
        ) : null}
        {preview && preview.rows.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Adversário</th>
                  <th className="px-3 py-2">Placar</th>
                  <th className="px-3 py-2">Esporte</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.line} className="border-t">
                    <td className="px-3 py-2 whitespace-nowrap">{row.playedAt}</td>
                    <td className="px-3 py-2">
                      {row.opponentName}
                      {row.opponentWillBeCreated ? (
                        <span className="mt-0.5 block text-xs text-muted-foreground">Será criado</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{row.score}</td>
                    <td className="px-3 py-2">{row.sport}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {preview?.committed ? (
          <p className="text-sm font-medium text-success">{preview.created} partidas importadas.</p>
        ) : (
          <Button
            type="button"
            disabled={blocked || !file || commitMutation.isPending}
            onClick={() => file && commitMutation.mutate(file)}
          >
            Importar {preview ? preview.rows.length : ""} partidas
          </Button>
        )}
      </main>
    </>
  );
}
