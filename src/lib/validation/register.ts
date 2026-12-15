import { z } from "zod";

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username must be at most 30 characters")
    .regex(/^[a-z0-9_-]+$/, "Username may only contain letters, numbers, - and _"),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
  name: z.string().trim().max(80).optional(),
});

export type RegisterInput = z.output<typeof registerSchema>;
