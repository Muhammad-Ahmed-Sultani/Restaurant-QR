import { PageHeader } from "@/components/admin/page-header";
import { getAdminContext } from "@/lib/admin-context";
import { parseSettings } from "@/lib/settings";
import { SettingsForm } from "./settings-form";

// IANA zone names known to this server's Intl (UTC first).
function listTimeZones(): string[] {
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return ["UTC", ...zones.filter((zone) => zone !== "UTC")];
}

export default async function AdminSettingsPage() {
  const { restaurant } = await getAdminContext();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Your restaurant name and the features your customers see. Changes apply as soon as you save."
      />
      <SettingsForm
        initial={{
          name: restaurant.name,
          currency_symbol: restaurant.currency_symbol,
          settings: parseSettings(restaurant.settings),
        }}
        timeZones={listTimeZones()}
      />
    </div>
  );
}
