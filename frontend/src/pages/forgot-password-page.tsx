import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { forgotPassword } from "@/lib/api";

type Values = { email: string };

export function ForgotPasswordPage() {
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({ defaultValues: { email: "" } });
  const mutation = useMutation({
    mutationFn: (values: Values) => forgotPassword(values.email),
  });

  return (
    <AuthShell
      title="Esqueci minha senha"
      description="Enviaremos um link de uso único, válido por 30 minutos."
      footer={
        <Link to="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Voltar ao login
        </Link>
      }
    >
      {mutation.isSuccess ? (
        <p className="text-sm">{mutation.data}</p>
      ) : (
        <form className="grid gap-4" onSubmit={handleSubmit((values) => mutation.mutate(values))}>
          <Field label="Email" htmlFor="forgot-email" error={errors.email?.message}>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="username"
              aria-invalid={errors.email ? true : undefined}
              {...register("email", {
                required: "Informe o email.",
                pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Informe um email válido." },
              })}
            />
          </Field>
          {mutation.isError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {mutation.error instanceof Error ? mutation.error.message : "Não foi possível enviar."}
            </p>
          ) : null}
          <Button type="submit" size="lg" loading={mutation.isPending}>
            Enviar link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
