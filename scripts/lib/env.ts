// Env access for CLI scripts. npm scripts load .env.local with node --env-file.
// Error messages name the variable, never its value.
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Add it to .env.local (see .env.example).`);
  }
  return value;
}
