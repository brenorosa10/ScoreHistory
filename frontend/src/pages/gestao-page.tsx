import { useNavigate, useSearch } from "@tanstack/react-router";
import { EquipmentSection } from "@/components/equipment-section";
import { FinanceSection } from "@/components/finance-section";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";

export function GestaoPage() {
  const { aba } = useSearch({ from: "/app/gestao" });
  const navigate = useNavigate({ from: "/gestao" });
  const tab = aba === "financeiro" ? "financeiro" : "equipamentos";

  return (
    <>
      <PageHeader title="Gestão" description="Equipamento e custos do jogo" />
      <main className="grid min-w-0 gap-4 px-4 pt-4 pb-6">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          <TabButton
            active={tab === "equipamentos"}
            onClick={() => void navigate({ search: { aba: "equipamentos" } })}
          >
            Equipamentos
          </TabButton>
          <TabButton
            active={tab === "financeiro"}
            onClick={() => void navigate({ search: { aba: "financeiro" } })}
          >
            Financeiro
          </TabButton>
        </div>
        {tab === "equipamentos" ? <EquipmentSection /> : <FinanceSection />}
      </main>
    </>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg px-2 py-2 text-sm font-medium",
        active ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}
