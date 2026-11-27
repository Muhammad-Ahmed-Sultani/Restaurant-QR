import { getBrand } from "@/brands";
import { brandTheme } from "@/lib/brand-theme";

// GET /api/counter/manifest?brand=<slug>&name=<restaurant name>
// Web app manifest so the counter can be installed as an app on the laptop
// (SRS 3.13, phase 6). Opens straight at /counter. No offline caching: there
// is no service worker. Browsers fetch manifests without cookies, so the
// counter page passes the brand slug and restaurant name (neither is secret);
// the icon and colour come from the brand folder (src/brands).
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const slug = (params.get("brand") ?? "").replace(/[^a-z0-9-]/gi, "").slice(0, 60);
  const restaurant = (params.get("name") ?? "").trim().slice(0, 60);
  const theme = brandTheme(getBrand(slug).primary);
  const name = restaurant ? `${restaurant} Counter` : "Counter";
  const icon = (size: number, purpose: "any" | "maskable") => ({
    src: `/api/counter/icon?brand=${encodeURIComponent(slug)}&size=${size}${purpose === "maskable" ? "&maskable=1" : ""}`,
    sizes: `${size}x${size}`,
    type: "image/png",
    purpose,
  });

  return Response.json(
    {
      id: "/counter",
      name,
      short_name: restaurant ? restaurant.slice(0, 24) : "Counter",
      description: "Orders, requests and tables at the counter.",
      start_url: "/counter",
      scope: "/",
      display: "standalone",
      background_color: "#eceef1",
      theme_color: theme.primary,
      icons: [icon(192, "any"), icon(512, "any"), icon(512, "maskable")],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
