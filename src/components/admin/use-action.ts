"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";

// Runs a server action inside a transition and shows a toast for the outcome.
// Resolves to the result so callers can close dialogs or show field errors.
export function useAction() {
  const [pending, startTransition] = useTransition();

  function run<T extends object>(
    action: () => Promise<ActionResult<T>>,
    options: { success?: string; onDone?: (result: ActionResult<T>) => void } = {},
  ) {
    startTransition(async () => {
      let result: ActionResult<T>;
      try {
        result = await action();
      } catch {
        result = { ok: false, error: "Something went wrong. Please try again." };
      }
      if (result.ok) {
        if (options.success) toast.success(options.success);
      } else {
        toast.error(result.error);
      }
      options.onDone?.(result);
    });
  }

  return { pending, run };
}
