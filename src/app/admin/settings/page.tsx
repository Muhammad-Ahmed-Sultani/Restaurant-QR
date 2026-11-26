import { PageHeader } from "@/components/admin/page-header";
import { getAdminContext } from "@/lib/admin-context";
import { parseSettings } from "@/lib/settings";
import { SettingsForm } from "./settings-form";

const FALLBACK_COLOR = "#171717";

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
        description="Your branding and the features your customers see. Changes apply as soon as you save."
      />
      <SettingsForm
        restaurantId={restaurant.id}
        initial={{
          name: restaurant.name,
          logo_url: restaurant.logo_url,
          primary_color: restaurant.primary_color ?? FALLBACK_COLOR,
          currency_symbol: restaurant.currency_symbol,
          settings: parseSettings(restaurant.settings),
        }}
        timeZones={listTimeZones()}
      />
    </div>
  );
}
