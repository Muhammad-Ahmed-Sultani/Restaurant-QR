// Shown while the Insights page loads its numbers.
export default function InsightsLoading() {
  return (
    <div className="space-y-6" aria-busy aria-label="Loading">
      <div className="space-y-2">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-muted" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-11 w-28 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
      <div className="h-9 w-96 max-w-full animate-pulse rounded-lg bg-muted" />
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="h-40 animate-pulse rounded-xl bg-muted sm:col-span-3 lg:col-span-2" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-80 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
