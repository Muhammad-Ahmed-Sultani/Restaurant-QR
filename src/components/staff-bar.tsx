import { logout } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth";
import type { StaffRole } from "@/lib/staff-roles";

// "Signed in as <name> (<restaurant>)" + logout. Reads the session, so render
// it inside <Suspense>.
export async function StaffBar({ allow }: { allow: StaffRole[] }) {
  const staff = await requireStaff(allow);

  return (
    <div className="flex items-center justify-between gap-4 border-b pb-4">
      <p className="text-sm text-muted-foreground">
        Signed in as <span className="font-medium text-foreground">{staff.displayName}</span> (
        {staff.restaurant.name})
      </p>
      <form action={logout}>
        <Button type="submit" variant="outline" className="h-11">
          Log out
        </Button>
      </form>
    </div>
  );
}

export function StaffBarFallback() {
  return <div className="h-[61px] border-b" aria-hidden />;
}
