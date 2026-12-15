import { type NextRequest } from "next/server";
import { ZodError, type z } from "zod";
import { AppError } from "@/lib/errors";
import { fail } from "@/lib/api/responses";

type RouteHandler<C> = (
  req: NextRequest,
  ctx: C,
) => Promise<Response> | Response;

function fieldErrors(err: ZodError) {
  return err.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

export function route<C>(handler: RouteHandler<C>) {
  return async (req: NextRequest, ctx: C): Promise<Response> => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof AppError) {
        return fail(err.status, err.code, err.message, err.details);
      }
      if (err instanceof ZodError) {
        return fail(400, "VALIDATION_ERROR", "Request failed validation", fieldErrors(err));
      }
      console.error("[api] unhandled error:", err);
      return fail(500, "INTERNAL_ERROR", "Something went wrong");
    }
  };
}

export async function parseJson<S extends z.ZodType>(
  req: NextRequest,
  schema: S,
): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be valid JSON");
  }
  const result = schema.safeParse(raw);
  if (!result.success) throw result.error;
  return result.data;
}

export function parseQuery<S extends z.ZodType>(
  req: NextRequest,
  schema: S,
): z.output<S> {
  const raw = Object.fromEntries(req.nextUrl.searchParams);
  const result = schema.safeParse(raw);
  if (!result.success) throw result.error;
  return result.data;
}
