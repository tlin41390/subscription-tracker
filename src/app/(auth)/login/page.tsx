"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { loginAction, type AuthFormState } from "../actions";
import { AuthFooter } from "@/components/ui/AuthFooter";

const initial: AuthFormState = {};

export default function LoginPage() {
  const [state, formAction] = useActionState(loginAction, initial);

  return (
    <div>
      <h1 className="text-2xl font-bold text-scu-red">Sign in to SubTracker</h1>
      <p className="mt-1 text-sm text-gray-600">Track your subscriptions and spot price increases.</p>

      {state.error && (
        <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      )}

      <form action={formAction} className="mt-6 space-y-4">
        <div>
          <label htmlFor="identifier" className="mb-1 block text-sm font-medium text-gray-800">
            Email or username
          </label>
          <input
            id="identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            required
            className="input"
            aria-describedby={state.error ? "login-error" : undefined}
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium text-gray-800">
            Password
          </label>
          <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
        </div>
        <SubmitButton />
      </form>

      <AuthFooter href="/register" text="New here?" linkText="Create an account" />
      <p className="mt-3 text-center text-xs text-gray-500">
        Demo account: demo@student.edu / demo1234
      </p>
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
      {pending ? "Signing in…" : "Sign in"}
    </button>
  );
}
