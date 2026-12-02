import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { changePassword } from "@/lib/api";

type Values = { currentPassword: string; newPassword: string };

export function ChangePasswordForm() {
  const [message, setMessage] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({
    defaultValues: { currentPassword: "", newPassword: "" },
  });
  const mutation = useMutation({
    mutationFn: (values: Values) => changePassword(values.currentPassword, values.newPassword),
    onSuccess: (text) => {
      setMessage(text);
      reset();
    },
  });

  return (
    <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs">
      <div>
        <h2 className="text-sm font-semibold">Alterar senha</h2>
        <p className="text-xs text-muted-foreground">Informe a senha atual e escolha uma nova.</p>
      </div>
      <form className="grid gap-3" onSubmit={handleSubmit((values) => { setMessage(null); mutation.mutate(values); })}>
        <Field label="Senha atual" htmlFor="current-password" error={errors.currentPassword?.message}>
          <PasswordInput
            id="current-password"
            autoComplete="current-password"
            {...register("currentPassword", { required: "Informe a senha atual." })}
          />
        </Field>
        <Field label="Nova senha" htmlFor="profile-new-password" error={errors.newPassword?.message}>
          <PasswordInput
            id="profile-new-password"
            autoComplete="new-password"
            {...register("newPassword", {
              required: "Informe a nova senha.",
              minLength: { value: 6, message: "Mínimo de 6 caracteres." },
            })}
          />
        </Field>
        {mutation.isError ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {mutation.error instanceof Error ? mutation.error.message : "Não foi possível alterar."}
          </p>
        ) : null}
        {message ? <p className="text-sm text-primary">{message}</p> : null}
        <Button type="submit" loading={mutation.isPending}>
          Salvar nova senha
        </Button>
      </form>
    </section>
  );
}
