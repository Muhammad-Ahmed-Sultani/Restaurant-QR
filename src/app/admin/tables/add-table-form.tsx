"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useAction } from "@/components/admin/use-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createTable } from "./actions";

export function AddTableForm() {
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useAction();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    run(() => createTable({ label }), {
      success: "Table added",
      onDone: (result) => {
        if (result.ok) setLabel("");
        else setError(result.fieldErrors?.label ?? null);
      },
    });
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
          <div className="flex-1 space-y-2">
            <Label htmlFor="table-label">New table label</Label>
            <Input
              id="table-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="For example T7 or Patio 2"
              maxLength={20}
              className="h-11"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "table-label-error" : undefined}
            />
            {error && (
              <p id="table-label-error" role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <Button type="submit" className="h-11 px-4" disabled={pending}>
            <Plus aria-hidden />
            Add table
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
