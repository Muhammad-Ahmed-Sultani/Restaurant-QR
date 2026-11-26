import Link from "next/link";
import { ChartColumn, FlaskConical, TriangleAlert } from "lucide-react";
import { BillsSection } from "@/components/admin/insights/bills-section";
import { BusiestDays, BusiestHours, SalesOverTime } from "@/components/admin/insights/charts";
import { InsightsShell } from "@/components/admin/insights/insights-shell";
import { ItemLists } from "@/components/admin/insights/item-lists";
import { RangePicker } from "@/components/admin/insights/range-picker";
import { SummaryCards } from "@/components/admin/insights/summary";
import { EmptyState, PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { getAdminContext } from "@/lib/admin-context";
import {
  businessDate,
  describePrevious,
  formatHour,
  formatRange,
  insightsSearch,
  parseInsightsQuery,
  rangeLength,
} from "@/lib/insights";
import { InsightsError, loadInsights } from "@/lib/insights-data";
import { parseSettings } from "@/lib/settings";

const DESCRIPTION = "What you sold, when, and what each bill came to. Use it to plan your menu, staff and offers.";

// /admin/insights (SRS A-06), owner only. Every filter is in the URL; every
// number comes from the database (src/lib/insights-data.ts).
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, restaurant } = await getAdminContext();
  const settings = parseSettings(restaurant.settings);

  if (!settings.insights_enabled) return <InsightsOff />;

  const timeZone = settings.timezone;
  const startHour = settings.business_day_start_hour;
  const today = businessDate(new Date(), timeZone, startHour);
  const query = parseInsightsQuery(await searchParams, today);

  let data: Awaited<ReturnType<typeof loadInsights>>;
  try {
    data = await loadInsights(supabase, query);
  } catch (error) {
    if (error instanceof InsightsError && error.code === "disabled") return <InsightsOff />;
    console.error(error);
    return (
      <div className="space-y-6">
        <PageHeader title="Insights" description={DESCRIPTION} />
        <EmptyState
          icon={<TriangleAlert className="size-5" aria-hidden />}
          title="The numbers could not be loaded"
          description="Check your internet connection and refresh the page."
        />
      </div>
    );
  }

  const { summary, previousSummary, previous, report, bills } = data;
  const currency = restaurant.currency_symbol;
  const previousLabel = describePrevious(query.range, query.preset);
  const startLabel = startHour === 0 ? "midnight" : formatHour(startHour);
  const hasSample = summary.has_sample || previousSummary.has_sample || bills.rows.some((b) => b.is_sample);
  const itemOptions = report.items
    .filter((item) => item.on_menu || item.quantity > 0)
    .map(({ key, name }) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-6">
      <PageHeader title="Insights" description={DESCRIPTION} />

      <InsightsShell search={insightsSearch(query)}>
        <div className="space-y-6">
          <div className="space-y-4">
            <RangePicker
              key={`${query.preset}:${query.range.from}:${query.range.to}`}
              preset={query.preset}
              range={query.range}
              today={today}
            />
            <div className="space-y-1.5">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{formatRange(query.range)}</h2>
              <p className="text-sm text-muted-foreground">
                Compared with {previousLabel}, {formatRange(previous)}. Each day starts at {startLabel} ({timeZone.replaceAll("_", " ")} time).
              </p>
              {hasSample && (
                <p className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                  <FlaskConical className="size-3.5" aria-hidden />
                  Includes sample data for demonstrations
                </p>
              )}
            </div>
          </div>

          <SummaryCards current={summary} previous={previousSummary} currency={currency} previousLabel={previousLabel} />

          <SalesOverTime series={report.series} group={query.group} currency={currency} startHourLabel={startLabel} />

          <div className="grid gap-4 lg:grid-cols-2">
            <BusiestHours hours={report.hours} currency={currency} />
            <BusiestDays weekdays={report.weekdays} currency={currency} rangeDays={rangeLength(query.range)} />
          </div>

          <ItemLists items={report.items} currency={currency} />

          <BillsSection
            key={insightsSearch({ ...query, page: 1 })}
            bills={bills}
            filters={{
              status: query.status,
              item: query.item,
              q: query.q,
              qValid: !query.q || query.ref !== null,
              sort: query.sort,
            }}
            itemOptions={itemOptions}
            currency={currency}
            timeZone={timeZone}
            exportHref={`/admin/insights/export${insightsSearch({ ...query, page: 1 })}`}
          />
        </div>
      </InsightsShell>
    </div>
  );
}

function InsightsOff() {
  return (
    <div className="space-y-6">
      <PageHeader title="Insights" description={DESCRIPTION} />
      <EmptyState
        icon={<ChartColumn className="size-5" aria-hidden />}
        title="Insights is switched off"
        description="Turn on the Insights page in Settings to see your sales."
      >
        <Button className="h-11" nativeButton={false} render={<Link href="/admin/settings" />}>
          Open Settings
        </Button>
      </EmptyState>
    </div>
  );
}
