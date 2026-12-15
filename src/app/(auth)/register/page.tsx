"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { registerAction, type AuthFormState } from "../actions";
import { AuthFooter } from "@/components/ui/AuthFooter";

const initial: AuthFormState = {};

export default function RegisterPage() {
  const [state, formAction] = useActionState(registerAction, initial);

  return (
    <div>
      <h1 className="text-2xl font-bold text-scu-red">Create your account</h1>
      <p className="mt-1 text-sm text-gray-600">Register with an email, username and password.</p>

      {state.error && (
        <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      )}

      <form action={formAction} className="mt-6 space-y-4">
        <Field
          id="email" label="Email" type="email" autoComplete="email" error={state.fieldErrors?.email}
        />
        <Field
          id="username" label="Username" type="text" autoComplete="username" error={state.fieldErrors?.username}
          hint="3-30 characters; letters, numbers, - and _"
        />
        <Field
          id="password" label="Password" type="password" autoComplete="new-password" error={state.fieldErrors?.password}
          hint="At least 8 characters"
        />
        <Field
          id="name" label="Display name (optional)" type="text" autoComplete="nickname" error={state.fieldErrors?.name}
        />
        <SubmitButton />
      </form>

      <AuthFooter href="/login" text="Already have an account?" linkText="Sign in" />
    </div>
  );
}

function Field({
  id,
  label,
  type,
  autoComplete,
  error,
  hint,
}: {
  id: string;
  label: string;
  type: string;
  autoComplete: string;
  error?: string;
  hint?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-800">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        autoComplete={autoComplete}
        required={id !== "name"}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className="input"
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-gray-500">{hint}</p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-700">{error}</p>
      )}
    </div>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2 disabled:opacity-50"
    >
      {pending ? "Creating account…" : "Create account"}
    </button>
  );
}
