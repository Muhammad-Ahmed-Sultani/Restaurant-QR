import Image from "next/image";
import { cn } from "@/lib/utils";

// Restaurant logo, or the first letter of its name on the brand colour.
export function BrandMark({
  name,
  logoUrl,
  className,
}: {
  name: string;
  logoUrl: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary text-base font-semibold text-primary-foreground",
        className,
      )}
    >
      {logoUrl ? (
        <Image src={logoUrl} alt={`${name} logo`} fill sizes="64px" className="bg-white object-contain p-0.5" />
      ) : (
        <span aria-hidden>{name.trim().charAt(0).toUpperCase() || "R"}</span>
      )}
    </div>
  );
}
