import { useForm } from "react-hook-form";
import { History, Plus, Settings2 } from "lucide-react";
import { useRef, useState } from "react";
import { useScrollToFieldError } from "@/hooks/use-scroll-to-field-error";
import { RacketPreview, DEFAULT_FRAME_COLOR, DEFAULT_GRIP_COLOR, DEFAULT_STRING_COLOR } from "@/components/racket-preview";
import { RacketServiceHistory } from "@/components/racket-service-history";
import { MoneyInput } from "@/components/money-input";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OptionGroup } from "@/components/ui/option-group";
import { Textarea } from "@/components/ui/textarea";
import type { RacketPayload, RacketServiceKind, RacketServicePayload } from "@/lib/api";
import { dateInputError, formatInputDate, parseMoney, todayInputValue } from "@/lib/format";
import { servicesToPayload } from "@/lib/racket-service";
import { DEFAULT_RACKET_SPORT, RACKET_SPORTS, racketHasStrings, serviceKindsForSport, type RacketSport } from "@/lib/racket-sport";

export type RacketFormValues = {
  name: string;
  sport: RacketSport;
  stringName: string;
  tensionLb: string;
  grip: string;
  purchasePrice: string;
  notes: string;
  frameColor: string;
  stringColor: string;
  gripColor: string;
};

type RacketFormProps = {
  defaultValues?: Partial<RacketFormValues>;
  defaultServices?: RacketServicePayload[];
  submitLabel: string;
  pending?: boolean;
  onSubmit: (payload: RacketPayload) => void;
};

const serviceLabels: Record<RacketServiceKind, string> = {
  Corda: "Corda",
  Overgrip: "Overgrip",
  Grip: "Cushion grip",
  Outro: "Outro",
};

function parseTension(value: string): number | null {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function RacketForm({
  defaultValues,
  defaultServices = [],
  submitLabel,
  pending,
  onSubmit,
}: RacketFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, submitCount },
  } = useForm<RacketFormValues>({
    defaultValues: {
      name: "",
      sport: DEFAULT_RACKET_SPORT,
      stringName: "",
      tensionLb: "",
      grip: "",
      purchasePrice: "",
      notes: "",
      frameColor: DEFAULT_FRAME_COLOR,
      stringColor: DEFAULT_STRING_COLOR,
      gripColor: DEFAULT_GRIP_COLOR,
      ...defaultValues,
    },
  });
  useScrollToFieldError(formRef, submitCount);
  const [services, setServices] = useState<RacketServicePayload[]>(defaultServices);
  const [kind, setKind] = useState<RacketServiceKind>(
    racketHasStrings(defaultValues?.sport) ? "Corda" : "Overgrip",
  );
  const [changedAt, setChangedAt] = useState(todayInputValue);
  const [detail, setDetail] = useState("");
  const [serviceTension, setServiceTension] = useState("");
  const [addOpen, setAddOpen] = useState(defaultServices.length === 0);
  const [serviceDateError, setServiceDateError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const name = watch("name");
  const sport = watch("sport");
  const hasStrings = racketHasStrings(sport);
  const stringName = watch("stringName");
  const tensionLb = watch("tensionLb");
  const grip = watch("grip");
  const frameColor = watch("frameColor");
  const stringColor = watch("stringColor");
  const gripColor = watch("gripColor");
  const kinds = serviceKindsForSport(sport).map((value) => ({ value, label: serviceLabels[value] }));

  function selectSport(next: string) {
    const sportValue = next as RacketSport;
    setValue("sport", sportValue);
    if (!racketHasStrings(sportValue) && kind === "Corda") {
      setKind("Overgrip");
    }
  }

  function addService() {
    const dateError = dateInputError(changedAt, { max: todayInputValue() });
    if (dateError !== true) {
      setServiceDateError(dateError);
      return;
    }
    setServiceDateError(null);

    const tension = kind === "Corda" ? parseTension(serviceTension) : null;
    const next: RacketServicePayload = {
      id: crypto.randomUUID(),
      kind,
      changedAt: new Date(`${changedAt}T12:00:00`).toISOString(),
      detail: detail.trim() || undefined,
      tensionLb: tension,
    };
    setServices((current) =>
      [...current, next].sort((a, b) => b.changedAt.localeCompare(a.changedAt)),
    );

    if (kind === "Corda") {
      if (detail.trim()) {
        setValue("stringName", detail.trim());
      }
      if (tension != null) {
        setValue("tensionLb", String(tension));
      }
    }
    if (kind === "Grip" && detail.trim()) {
      setValue("grip", detail.trim());
    }

    setDetail("");
    setServiceTension("");
    setChangedAt(todayInputValue());
    setAddOpen(false);
  }

  function removeService(id: string | undefined, index: number) {
    setServices((current) => current.filter((item, itemIndex) => (id ? item.id !== id : itemIndex !== index)));
  }

  return (
    <form
      ref={formRef}
      noValidate
      className="grid gap-5"
      onSubmit={handleSubmit((values) => {
        const strings = racketHasStrings(values.sport);
        if (!strings && services.some((service) => service.kind === "Corda")) {
          setFormError("Remova as trocas de corda antes de salvar como padel ou beach tennis.");
          return;
        }
        setFormError(null);
        onSubmit({
          name: values.name,
          sport: values.sport,
          stringName: strings ? values.stringName : undefined,
          tensionLb: strings ? parseTension(values.tensionLb) : null,
          grip: values.grip,
          purchasePrice: parseMoney(values.purchasePrice),
          notes: values.notes,
          frameColor: values.frameColor,
          stringColor: values.stringColor,
          gripColor: values.gripColor,
          services: servicesToPayload(strings ? services : services.filter((service) => service.kind !== "Corda")),
        });
      })}
    >
      <section className="grid gap-4 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
        <SectionHeader
          icon={<Settings2 className="size-4" />}
          title="Configuração"
          description={hasStrings ? "Modelo, corda, tensão e valor." : "Modelo, grip e valor. Sem cordas."}
        />

        <Field label="Esporte" htmlFor="racket-sport">
          <OptionGroup
            name="racket-sport"
            options={RACKET_SPORTS.map((value) => ({ value, label: value }))}
            value={sport}
            onChange={selectSport}
            columns={3}
          />
        </Field>

        <Field label="Raquete" htmlFor="racket-name" error={errors.name?.message}>
          <Input
            id="racket-name"
            placeholder={hasStrings ? "Ex.: Wilson Blade 98" : sport === "Padel" ? "Ex.: Bullpadel Vertex" : "Ex.: Vision Beach"}
            aria-invalid={errors.name ? true : undefined}
            {...register("name", { required: "Informe a raquete." })}
          />
        </Field>

        <div className="grid gap-3 rounded-xl bg-muted/50 p-3">
          {hasStrings ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Corda" htmlFor="racket-string" hint="opcional">
                <Input
                  id="racket-string"
                  className="bg-background"
                  placeholder="Ex.: Luxilon ALU Power"
                  {...register("stringName")}
                />
              </Field>
              <Field
                label="Tensão"
                htmlFor="racket-tension"
                hint="lb"
                error={errors.tensionLb?.message}
              >
                <Input
                  id="racket-tension"
                  inputMode="decimal"
                  className="bg-background"
                  placeholder="Ex.: 52"
                  aria-invalid={errors.tensionLb ? true : undefined}
                  {...register("tensionLb", {
                    validate: (value) =>
                      !hasStrings || !value.trim() || parseTension(value) != null || "Informe uma tensão válida.",
                  })}
                />
              </Field>
            </div>
          ) : null}
          <Field label="Cushion grip" htmlFor="racket-grip" hint="opcional">
            <Input
              id="racket-grip"
              className="bg-background"
              placeholder="Ex.: Wilson Comfort"
              {...register("grip")}
            />
          </Field>
          <Field
            label="Valor da raquete"
            htmlFor="racket-price"
            hint="R$"
            error={errors.purchasePrice?.message}
          >
            <MoneyInput
              id="racket-price"
              className="bg-background"
              value={watch("purchasePrice")}
              invalid={Boolean(errors.purchasePrice)}
              onChange={(value) => setValue("purchasePrice", value, { shouldValidate: true })}
            />
          </Field>
        </div>

        <Field label="Observações" htmlFor="racket-notes" hint="opcional">
          <Textarea id="racket-notes" placeholder="Peso, balanceamento, encordoamento..." {...register("notes")} />
        </Field>
      </section>

        <RacketPreview
        name={name}
        sport={sport}
        stringName={stringName}
        tensionLb={tensionPreview(tensionLb)}
        grip={grip}
        frameColor={frameColor}
        stringColor={stringColor}
        gripColor={gripColor}
        onFrameColorChange={(color) => setValue("frameColor", color)}
        onStringColorChange={(color) => setValue("stringColor", color)}
        onGripColorChange={(color) => setValue("gripColor", color)}
      />

      <section className="grid gap-4 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
        <SectionHeader
          icon={<History className="size-4" />}
          title="Histórico de trocas"
          description={hasStrings ? "Corda, overgrip, grip e outras manutenções." : "Overgrip, grip e outras manutenções."}
          action={
            services.length > 0 && !addOpen ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setAddOpen(true)}>
                <Plus />
                Registrar
              </Button>
            ) : null
          }
        />

        {addOpen ? (
          <div className="grid animate-rise gap-4 rounded-xl border border-dashed bg-muted/40 p-3">
            <Field label="Tipo" htmlFor="service-kind">
              <OptionGroup
                name="service-kind"
                options={kinds}
                value={kind}
                onChange={(value) => setKind(value as RacketServiceKind)}
                columns={2}
              />
            </Field>
            <Field
              label="Data"
              htmlFor="service-date"
              hint={formatInputDate(changedAt) ?? undefined}
              error={serviceDateError ?? undefined}
            >
              <Input
                id="service-date"
                type="date"
                lang="pt-BR"
                className="bg-background"
                max={todayInputValue()}
                value={changedAt}
                aria-invalid={serviceDateError ? true : undefined}
                onChange={(event) => {
                  setChangedAt(event.target.value);
                  setServiceDateError(null);
                }}
              />
            </Field>
            <Field label="Detalhe" htmlFor="service-detail" hint="opcional">
              <Input
                id="service-detail"
                className="bg-background"
                placeholder={
                  kind === "Corda"
                    ? "Modelo da corda"
                    : kind === "Overgrip"
                      ? "Modelo do overgrip"
                      : kind === "Grip"
                        ? "Modelo do cushion grip"
                        : "O que foi trocado"
                }
                value={detail}
                onChange={(event) => setDetail(event.target.value)}
              />
            </Field>
            {kind === "Corda" ? (
              <Field label="Tensão (lb)" htmlFor="service-tension" hint="opcional">
                <Input
                  id="service-tension"
                  inputMode="decimal"
                  className="bg-background"
                  placeholder="Ex.: 52"
                  value={serviceTension}
                  onChange={(event) => setServiceTension(event.target.value)}
                />
              </Field>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" onClick={addService}>
                <Plus />
                Adicionar troca
              </Button>
              {services.length > 0 ? (
                <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
                  Cancelar
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <RacketServiceHistory services={services} onRemove={removeService} />
      </section>

      {formError ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {formError}
        </p>
      ) : null}

      <Button type="submit" size="lg" loading={pending}>
        {pending ? "Salvando..." : submitLabel}
      </Button>
    </form>
  );
}

function tensionPreview(value: string): string {
  const parsed = parseTension(value);
  if (parsed == null) {
    return "";
  }
  return String(parsed).replace(".", ",");
}

function SectionHeader({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}
