"use client";

import { useState } from "react";
import { FieldError, errorProps } from "@/components/field-error";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Loader2, MailCheck } from "lucide-react";
import { requestPasswordResetSchema } from "@/lib/validators/auth";
import { OFFLINE_MESSAGE, sendJson } from "@/lib/utils/sendJson";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthShell } from "@/components/auth-shell";

export default function RequestResetPasswordPage() {
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(requestPasswordResetSchema) });

  async function onSubmit(data: { email: string }) {
    setIsSubmitting(true);
    const res = await sendJson("/api/auth/reset-password/request", { method: "POST", body: data });
    setIsSubmitting(false);
    // Only a request that never reached the server is an error worth showing.
    if (res.status === 0) {
      setError(OFFLINE_MESSAGE);
      return;
    }
    setError(null);
    // The API always responds the same way regardless of whether the email
    // exists (FR-UM-10 — no enumeration leak), so the UI does too.
    setSubmitted(true);
  }

  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle>Forgot your password?</CardTitle>
          <CardDescription>
            The Super admin resets it and gives you a temporary password to sign in with.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {submitted ? (
            <div className="flex items-start gap-3 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
              <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                If an account with that email exists, the Super admin has been asked to reset it.
                They will give you a temporary password; you choose a new one when you sign in.
              </span>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  {...register("email")}
                  {...errorProps("email", errors.email?.message)}
                />
                <FieldError id="email-error" message={errors.email?.message} />
              </div>
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
              <Button type="submit" className="w-full cursor-pointer" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {isSubmitting ? "Sending..." : "Ask the Super admin"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  );
}
