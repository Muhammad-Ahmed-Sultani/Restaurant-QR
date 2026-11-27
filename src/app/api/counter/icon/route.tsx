import { ImageResponse } from "next/og";
import { getBrand } from "@/brands";
import { brandTheme } from "@/lib/brand-theme";

// GET /api/counter/icon?brand=<slug>&size=192|512[&maskable=1]
// The installed counter app's icon, drawn from the restaurant's brand folder:
// its logo on white, or a "C" (for Counter) on the brand colour when the
// brand has no logo. Maskable icons keep the artwork inside the safe zone.
// next/og is part of Next.js (no extra library).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const size = params.get("size") === "512" ? 512 : 192;
  const maskable = params.get("maskable") === "1";
  const brand = getBrand(params.get("brand"));
  const theme = brandTheme(brand.primary);

  let logo: string | null = null;
  if (brand.logo) {
    try {
      const response = await fetch(new URL(brand.logo.src, request.url));
      if (response.ok) {
        const type = response.headers.get("content-type") ?? "image/svg+xml";
        logo = `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
      }
    } catch {
      logo = null;
    }
  }

  const art = Math.round(size * (maskable ? 0.62 : 0.78));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: logo ? "#ffffff" : theme.primary,
          borderRadius: maskable ? 0 : Math.round(size * 0.22),
        }}
      >
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- rendered to PNG by next/og, not a page image
          <img src={logo} width={art} height={art} alt="" />
        ) : (
          <div style={{ display: "flex", fontSize: Math.round(art * 0.6), fontWeight: 700, color: theme.onPrimary }}>C</div>
        )}
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
