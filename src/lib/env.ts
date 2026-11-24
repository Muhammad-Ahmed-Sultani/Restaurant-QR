import { z } from "zod";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
});

function fail(scope: string, error: z.ZodError): never {
  const names = error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(
    `Missing or invalid ${scope} environment variables: ${names}. ` +
      `Copy .env.example to .env.local and fill in your values.`,
  );
}

// Validation happens when these functions are called (for example when a
// Supabase client is created), never when this file is imported, so the app
// builds and runs without real values. NEXT_PUBLIC_* variables must be read
// as literal `process.env.NAME` so Next.js can inline them in browser code.
export function getPublicEnv() {
  const result = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || undefined,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
  });
  if (!result.success) fail("public", result.error);
  return result.data;
}

// Server only. Call from server code (route handlers, server components).
export function getServerEnv() {
  const result = serverSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || undefined,
  });
  if (!result.success) fail("server", result.error);
  return result.data;
}
