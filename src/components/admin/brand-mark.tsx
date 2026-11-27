import Image from "next/image";
import type { BrandView } from "@/brands/types";
import { cn } from "@/lib/utils";

// Restaurant logo from its brand folder, or the first letter of its name on the brand colour.
export function BrandMark({
  name,
  logo,
  className,
}: {
  name: string;
  logo: BrandView["logo"];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary text-base font-semibold text-primary-foreground",
        className,
      )}
    >
      {logo ? (
        <Image src={logo.src} alt={`${name} logo`} fill sizes="64px" className="bg-white object-contain" />
      ) : (
        <span aria-hidden>{name.trim().charAt(0).toUpperCase() || "R"}</span>
      )}
    </div>
  );
}
