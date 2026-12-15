"use server";

import { AuthError } from "next-auth";
import bcrypt from "bcryptjs";
import { signIn } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { registerSchema } from "@/lib/validation/register";

export interface AuthFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

export async function registerAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[issue.path.join(".")] ??= issue.message;
    }
    return { fieldErrors };
  }

  const { email, username, password, name } = parsed.data;

  const emailTaken = await prisma.user.findUnique({ where: { email } });
  if (emailTaken) return { fieldErrors: { email: "Email is already registered" } };
  const usernameTaken = await prisma.user.findUnique({ where: { username } });
  if (usernameTaken)
    return { fieldErrors: { username: "Username is already taken" } };

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.create({
    data: { email, username, passwordHash, name: name || null },
  });

  try {
    await signIn("credentials", { identifier: email, password, redirectTo: "/dashboard" });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Account created but sign-in failed — try logging in." };
    }
    throw error;
  }
  return {};
}

export async function loginAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const identifier = String(formData.get("identifier") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!identifier.trim() || !password) {
    return { error: "Enter your login and password." };
  }

  try {
    await signIn("credentials", { identifier, password, redirectTo: "/dashboard" });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Invalid login or password." };
    }
    throw error;
  }
  return {};
}
