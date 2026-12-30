import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { OpponentPicker } from "@/components/opponent-picker";
import { ScoreBuilder } from "@/components/score-builder";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { OptionGroup, ResultToggle } from "@/components/ui/option-group";
import { Textarea } from "@/components/ui/textarea";
import { useScrollToFieldError } from "@/hooks/use-scroll-to-field-error";
import type { MatchPayload } from "@/lib/api";
import { COURT_TYPE_OPTIONS } from "@/lib/constants";
import { dateInputError, formatInputDate, parseKilometers, parseOptionalInt, todayInputValue } from "@/lib/format";
import {
  PLAYER_SPORTS,
  courtApplies,
  defaultMatchSport,
  opponentPlaysSport,
  rememberMatchSport,
  shouldAskMatchSport,
  sportsOrTennis,
} from "@/lib/player-sports";
import { meQueryOptions, opponentQueryOptions, racketsQueryOptions } from "@/lib/queries";
import {
  emptySet,
  formatScore,
  isValidScore,
  resultMismatchMessage,
  scoreFieldError,
  suggestResult,
  type MatchResultChoice,
  type ScoreEntry,
} from "@/lib/score";

export type MatchFormValues = {
  sport: string;
  matchType: "singles" | "doubles";
  opponentId: string;
  partnerId: string;
  partnerName: string;
  secondOpponentId: string;
  secondOpponentName: string;
  racketId: string;
  sets: ScoreEntry[];
  won: MatchResultChoice;
  courtType: string;
  playedAt: string;
  notes: string;
  strengths: string;
  weaknesses: string;
  opponentStrengths: string;
  opponentWeaknesses: string;
  durationHours: string;
  durationMinutes: string;
  distanceKm: string;
  calories: string;
  avgHeartRate: string;
};

type MatchFormProps = {
  defaultValues?: Partial<MatchFormValues>;
  submitLabel: string;
  pending: boolean;
  error?: Error | null;
  onSubmit: (payload: MatchPayload) => void;
  extra?: React.ReactNode;
};

const courtOptions = COURT_TYPE_OPTIONS.map((option) => ({ value: option, label: option }));
const sportOptions = PLAYER_SPORTS.map((option) => ({ value: option, label: option }));

function formErrorMessage(error: unknown): string | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }

  const record = error as { message?: unknown; root?: { message?: unknown } };
  if (typeof record.message === "string" && record.message) {
    return record.message;
  }
  if (typeof record.root?.message === "string" && record.root.message) {
    return record.root.message;
  }
  return undefined;
}

export function MatchForm({
  defaultValues,
  submitLabel,
  pending,
  error,
  onSubmit,
  extra,
}: MatchFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const effortFilled = Boolean(
    defaultValues?.durationHours ||
      defaultValues?.durationMinutes ||
      defaultValues?.distanceKm ||
      defaultValues?.calories ||
      defaultValues?.avgHeartRate,
  );
  const [moreOpen, setMoreOpen] = useState(effortFilled);
  const {
    register,
    control,
    handleSubmit,
    watch,
    getValues,
    setValue,
    setError,
    formState: { errors, submitCount },
  } = useForm<MatchFormValues>({
    defaultValues: {
      sport: defaultValues?.sport || defaultMatchSport(undefined),
      matchType: "singles",
      opponentId: "",
      partnerId: "",
      partnerName: "",
      secondOpponentId: "",
      secondOpponentName: "",
      racketId: "",
      sets: [emptySet()],
      won: "true",
      courtType: "Saibro",
      playedAt: todayInputValue(),
      notes: "",
      strengths: "",
      weaknesses: "",
      opponentStrengths: "",
      opponentWeaknesses: "",
      durationHours: "",
      durationMinutes: "",
      distanceKm: "",
      calories: "",
      avgHeartRate: "",
      ...defaultValues,
    },
  });

  const { data: user } = useQuery(meQueryOptions());
  const userSports = sportsOrTennis(user?.sports);
  const askSport = shouldAskMatchSport(user?.sports);
  const sets = watch("sets");
  const won = watch("won");
  const playedAt = watch("playedAt");
  const sport = watch("sport");
  const opponentId = watch("opponentId");
  const { data: selectedOpponent } = useQuery({
    ...opponentQueryOptions(opponentId),
    enabled: Boolean(opponentId),
  });
  const { data: rackets = [] } = useQuery(racketsQueryOptions());
  const scoreError = formErrorMessage(errors.sets);
  const mismatch = isValidScore(sets) ? resultMismatchMessage(sets, won) : null;
  const scoreKey = formatScore(sets);
  const scoreReady = useRef(false);
  const playedAtLabel = formatInputDate(playedAt);
  useScrollToFieldError(formRef, submitCount);

  useEffect(() => {
    if (!askSport && user?.sports && getValues("sport") !== userSports[0]) {
      setValue("sport", userSports[0]);
    }
  }, [askSport, getValues, setValue, user?.sports, userSports]);

  useEffect(() => {
    if (
      selectedOpponent &&
      selectedOpponent.sports &&
      !opponentPlaysSport(selectedOpponent.sports, sport)
    ) {
      setValue("opponentId", "");
    }
  }, [selectedOpponent, setValue, sport]);

  useEffect(() => {
    if (!scoreReady.current) {
      scoreReady.current = true;
      return;
    }

    const suggestion = suggestResult(getValues("sets"));
    if (suggestion) {
      setValue("won", suggestion);
    }
  }, [getValues, scoreKey, setValue]);

  const selectedRacketId = watch("racketId");
  const sportRackets = rackets.filter(
    (racket) => racket.sport === sport || racket.id === selectedRacketId,
  );

  return (
    <form
      ref={formRef}
      noValidate
      className="grid gap-4 px-4 pt-4 pb-6 md:px-8"
      onSubmit={handleSubmit(
        (values) => {
          const message = scoreFieldError(values.sets);
          if (message) {
            setError("sets", { type: "validate", message });
            return;
          }

          const hours = parseOptionalInt(values.durationHours, 24);
          const minutes = parseOptionalInt(values.durationMinutes, 59);
          const distance = parseKilometers(values.distanceKm);
          const calories = parseOptionalInt(values.calories, 20000);
          const avgHeartRate = parseOptionalInt(values.avgHeartRate, 250, 30);
          if (hours === "invalid" || minutes === "invalid" || ((hours ?? 0) * 60 + (minutes ?? 0)) > 24 * 60) {
            setMoreOpen(true);
            setError("durationHours", { type: "validate", message: "Duração inválida." });
            return;
          }
          if (distance === "invalid") {
            setMoreOpen(true);
            setError("distanceKm", { type: "validate", message: "Quilometragem inválida." });
            return;
          }
          if (calories === "invalid") {
            setMoreOpen(true);
            setError("calories", { type: "validate", message: "Calorias inválidas." });
            return;
          }
          if (avgHeartRate === "invalid") {
            setMoreOpen(true);
            setError("avgHeartRate", { type: "validate", message: "Frequência cardíaca inválida." });
            return;
          }
          const durationMinutes =
            hours == null && minutes == null ? null : (hours ?? 0) * 60 + (minutes ?? 0);

          rememberMatchSport(values.sport);
          onSubmit({
          sport: values.sport,
          opponentId: values.opponentId,
          matchType: values.matchType,
          partnerName: values.matchType === "doubles" ? values.partnerName : "",
          partnerId: values.matchType === "doubles" ? values.partnerId || null : null,
          secondOpponentName: values.matchType === "doubles" ? values.secondOpponentName : "",
          secondOpponentId: values.matchType === "doubles" ? values.secondOpponentId || null : null,
          racketId: values.racketId || null,
          score: formatScore(values.sets),
          won: values.won === "draw" ? null : values.won === "true",
          courtType: courtApplies(values.sport) ? values.courtType : "",
          playedAt: new Date(`${values.playedAt}T12:00:00`).toISOString(),
          notes: values.notes,
          strengths: values.strengths,
          weaknesses: values.weaknesses,
          opponentStrengths: values.opponentStrengths,
          opponentWeaknesses: values.opponentWeaknesses,
          durationMinutes,
          distanceKm: distance,
          calories,
          avgHeartRate,
        });
        },
        () => {
          const message = scoreFieldError(getValues("sets"));
          if (message) {
            setError("sets", { type: "validate", message });
          }
        },
      )}
    >
      <section className="grid gap-4 rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]">
        <StepLabel step="1" title="Resultado e placar" />
        {askSport ? (
          <Field label="Esporte da partida" htmlFor="sport">
            <Controller
              control={control}
              name="sport"
              render={({ field }) => (
                <OptionGroup
                  name="sport"
                  options={sportOptions.filter((option) => userSports.includes(option.value))}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          </Field>
        ) : null}

        <Controller
          control={control}
          name="won"
          render={({ field }) => <ResultToggle value={field.value} onChange={field.onChange} />}
        />

        <Field label="Placar" htmlFor="sets" error={scoreError}>
          <Controller
            control={control}
            name="sets"
            rules={{
              validate: (value) => scoreFieldError(value) ?? true,
            }}
            render={({ field }) => (
              <ScoreBuilder value={field.value} onChange={field.onChange} invalid={Boolean(scoreError)} />
            )}
          />
          {mismatch && !scoreError ? (
            <p role="status" className="rounded-xl bg-warning/10 px-3 py-2 text-sm text-foreground">
              {mismatch}
            </p>
          ) : null}
        </Field>

        <StepLabel step="2" title="Quem jogou" />

        <Field label="Adversário" htmlFor="opponentId" error={errors.opponentId?.message}>
          <Controller
            control={control}
            name="opponentId"
            rules={{ required: "Selecione o adversário." }}
            render={({ field }) => (
              <OpponentPicker
                value={field.value}
                sport={sport}
                onChange={field.onChange}
                invalid={Boolean(errors.opponentId)}
              />
            )}
          />
        </Field>

        <Field label="Data" htmlFor="playedAt" hint={playedAt === todayInputValue() ? `${playedAtLabel ?? "Hoje"} · data de hoje` : playedAtLabel ?? undefined} error={errors.playedAt?.message}>
          <Input
            id="playedAt"
            type="date"
            lang="pt-BR"
            max={todayInputValue()}
            aria-invalid={errors.playedAt ? true : undefined}
            {...register("playedAt", {
              validate: (value) => dateInputError(value, { max: todayInputValue() }),
            })}
          />
        </Field>

        {courtApplies(sport) ? (
          <Field label="Tipo de quadra" htmlFor="courtType">
            <Controller
              control={control}
              name="courtType"
              render={({ field }) => (
                <OptionGroup
                  name="courtType"
                  options={courtOptions}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          </Field>
        ) : null}

        <Field label="Raquete" htmlFor="racketId" hint="opcional">
          <NativeSelect
            id="racketId"
            value={watch("racketId")}
            onChange={(event) => setValue("racketId", event.target.value)}
          >
            <option value="">Nenhuma</option>
            {sportRackets.map((racket) => (
              <option key={racket.id} value={racket.id}>
                {racket.name}
              </option>
            ))}
          </NativeSelect>
        </Field>

        <Field label="Tipo" htmlFor="matchType">
          <OptionGroup
            name="matchType"
            columns={2}
            options={[
              { value: "singles", label: "Simples" },
              { value: "doubles", label: "Duplas" },
            ]}
            value={watch("matchType")}
            onChange={(value) => setValue("matchType", value as "singles" | "doubles")}
          />
        </Field>
        {watch("matchType") === "doubles" ? (
          <>
            <Field label="Parceiro" htmlFor="partnerId" hint="opcional">
              <Controller
                control={control}
                name="partnerId"
                render={({ field }) => (
                  <OpponentPicker
                    value={field.value}
                    sport={sport}
                    onChange={field.onChange}
                    emptyLabel="Opcional"
                    clearable
                  />
                )}
              />
              {!watch("partnerId") && watch("partnerName") ? (
                <p className="text-xs text-muted-foreground">Nome já salvo: {watch("partnerName")}</p>
              ) : null}
            </Field>
            <Field label="Segundo adversário" htmlFor="secondOpponentId" hint="opcional">
              <Controller
                control={control}
                name="secondOpponentId"
                render={({ field }) => (
                  <OpponentPicker
                    value={field.value}
                    sport={sport}
                    onChange={field.onChange}
                    emptyLabel="Opcional"
                    clearable
                  />
                )}
              />
              {!watch("secondOpponentId") && watch("secondOpponentName") ? (
                <p className="text-xs text-muted-foreground">
                  Nome já salvo: {watch("secondOpponentName")}
                </p>
              ) : null}
            </Field>
          </>
        ) : null}
      </section>

      <details
        className="rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]"
        open={moreOpen}
        onToggle={(event) => setMoreOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer list-none text-sm font-semibold marker:content-none">
          <span className="flex items-center justify-between gap-3">
            Mais detalhes
            <span className="text-xs font-medium text-muted-foreground">duração, km, kcal, FC</span>
          </span>
        </summary>
        <div className="mt-4 grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Horas" htmlFor="durationHours" hint="opcional" error={errors.durationHours?.message}>
              <Input id="durationHours" inputMode="numeric" placeholder="ex.: 1" {...register("durationHours")} />
            </Field>
            <Field label="Minutos" htmlFor="durationMinutes" hint="opcional">
              <Input id="durationMinutes" inputMode="numeric" placeholder="ex.: 25" {...register("durationMinutes")} />
            </Field>
          </div>
          <Field label="Km percorridos" htmlFor="distanceKm" hint="opcional" error={errors.distanceKm?.message}>
            <Input id="distanceKm" inputMode="decimal" placeholder="ex.: 3,2 km" {...register("distanceKm")} />
          </Field>
          <Field label="Kcal gastas" htmlFor="calories" hint="opcional" error={errors.calories?.message}>
            <Input id="calories" inputMode="numeric" placeholder="ex.: 540 kcal" {...register("calories")} />
          </Field>
          <Field label="FC média" htmlFor="avgHeartRate" hint="opcional" error={errors.avgHeartRate?.message}>
            <Input id="avgHeartRate" inputMode="numeric" placeholder="ex.: 145 bpm" {...register("avgHeartRate")} />
          </Field>
        </div>
      </details>

      <section className="grid gap-4 rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]">
        <h2 className="text-sm font-semibold">Seu desempenho</h2>
        <Field label="Pontos fortes" htmlFor="strengths" hint="opcional">
          <Textarea id="strengths" placeholder="O que funcionou no seu jogo" {...register("strengths")} />
        </Field>
        <Field label="Pontos fracos" htmlFor="weaknesses" hint="opcional">
          <Textarea
            id="weaknesses"
            placeholder="O que travou o seu rendimento"
            {...register("weaknesses")}
          />
        </Field>
      </section>

      <section className="grid gap-4 rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]">
        <h2 className="text-sm font-semibold">O adversário nesta partida</h2>
        <Field label="Pontos fortes" htmlFor="opponentStrengths" hint="opcional">
          <Textarea
            id="opponentStrengths"
            placeholder="O que ele impôs nesta partida"
            {...register("opponentStrengths")}
          />
        </Field>
        <Field label="Pontos fracos" htmlFor="opponentWeaknesses" hint="opcional">
          <Textarea
            id="opponentWeaknesses"
            placeholder="Onde ele sofreu nesta partida"
            {...register("opponentWeaknesses")}
          />
        </Field>
      </section>

      <section className="grid gap-4 rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]">
        <Field label="Observações" htmlFor="notes" hint="opcional">
          <Textarea id="notes" placeholder="Clima, momento, tática, lesão..." {...register("notes")} />
        </Field>
      </section>

      {error ? (
        <p
          role="alert"
          className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
        >
          {error.message}
        </p>
      ) : null}

      <Button type="submit" size="lg" loading={pending}>
        {pending ? "Salvando..." : submitLabel}
      </Button>
      {extra}
    </form>
  );
}

function StepLabel({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{step}</span>
      <h2 className="text-sm font-semibold">{title}</h2>
    </div>
  );
}
