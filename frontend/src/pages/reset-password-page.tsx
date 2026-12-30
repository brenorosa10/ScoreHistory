import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { resetPassword } from "@/lib/api";

type Values = { password: string; confirm: string };

export function ResetPasswordPage() {
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const navigate = useNavigate();
  const { register, handleSubmit, getValues, formState: { errors } } = useForm<Values>({
    defaultValues: { password: "", confirm: "" },
  });
  const mutation = useMutation({
    mutationFn: (values: Values) => resetPassword(token, values.password),
    onSuccess: async () => {
      await navigate({ to: "/login", replace: true });
    },
  });

  return (
    <AuthShell
      title="Nova senha"
      description="Escolha uma senha com pelo menos 8 caracteres."
      footer={
        <Link to="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Voltar ao login
        </Link>
      }
    >
      {token ? (
        <form className="grid gap-4" onSubmit={handleSubmit((values) => mutation.mutate(values))}>
          <Field label="Nova senha" htmlFor="new-password" error={errors.password?.message}>
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              aria-invalid={errors.password ? true : undefined}
              {...register("password", { required: "Informe a nova senha.", minLength: { value: 8, message: "A senha deve ter pelo menos 8 caracteres." } })}
            />
          </Field>
          <Field label="Confirmar senha" htmlFor="confirm-password" error={errors.confirm?.message}>
            <PasswordInput
              id="confirm-password"
              autoComplete="new-password"
              aria-invalid={errors.confirm ? true : undefined}
              {...register("confirm", {
                required: "Confirme a senha.",
                validate: (value) => value === getValues("password") || "As senhas não conferem.",
              })}
            />
          </Field>
          {mutation.isError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {mutation.error instanceof Error ? mutation.error.message : "Não foi possível redefinir."}
            </p>
          ) : null}
          <Button type="submit" size="lg" loading={mutation.isPending}>
            Salvar senha
          </Button>
        </form>
      ) : (
        <p className="text-sm">Este link está incompleto. Peça um novo em Esqueci minha senha.</p>
      )}
    </AuthShell>
  );
}
