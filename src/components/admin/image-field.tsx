"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadImage } from "@/lib/image-upload";
import { cn } from "@/lib/utils";

// Photo picker: choose a file, it is shrunk in the browser and uploaded straight
// to the restaurant's folder in the menu-images bucket. Shows a preview with
// Replace and Remove. `onUploaded` reports every new file so the parent can
// delete the ones that were never saved.
export function ImageField({
  restaurantId,
  value,
  onChange,
  onUploaded,
  maxWidth = 1200,
  label,
  alt,
  noun = "photo",
  className,
}: {
  restaurantId: string;
  value: string | null;
  onChange: (url: string | null) => void;
  onUploaded: (url: string) => void;
  maxWidth?: number;
  label: string;
  alt: string;
  noun?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    const result = await uploadImage(file, restaurantId, maxWidth);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onUploaded(result.url);
    onChange(result.url);
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-4">
        <div className="relative flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
          {value ? (
            <Image src={value} alt={alt} fill sizes="96px" className="object-cover" />
          ) : (
            <ImagePlus className="size-6 text-muted-foreground" aria-hidden />
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/70">
              <Loader2 className="size-5 animate-spin" aria-label="Uploading" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label={label}
            data-testid="image-input"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <ImagePlus aria-hidden />
            {value ? `Replace ${noun}` : `Upload ${noun}`}
          </Button>
          {value && (
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={busy}
              onClick={() => onChange(null)}
            >
              <Trash2 aria-hidden />
              Remove
            </Button>
          )}
        </div>
      </div>
      <p className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")} role={error ? "alert" : undefined}>
        {error ?? "JPG, PNG or WebP, up to 5 MB. Large photos are shrunk automatically."}
      </p>
    </div>
  );
}
