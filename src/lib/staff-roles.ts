// Staff roles and where each one lands. Pure helpers, safe in proxy and server code.
export type StaffRole = "owner" | "counter";

export function isStaffRole(value: unknown): value is StaffRole {
  return value === "owner" || value === "counter";
}

export function homeForRole(role: StaffRole): "/admin" | "/counter" {
  return role === "owner" ? "/admin" : "/counter";
}
