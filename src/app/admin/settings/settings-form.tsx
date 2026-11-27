"use client";

import { useState, type ReactNode } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { useAction } from "@/components/admin/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { LINK_KINDS, LINK_LABEL, linkError, type LinkKind, type LinkSettings } from "@/lib/bill";
import { formatHour } from "@/lib/insights";
import type { RestaurantSettings } from "@/lib/settings";
import { saveSettings } from "./actions";

type Initial = {
  name: string;
  currency_symbol: string;
  settings: RestaurantSettings;
};

type SwitchKey =
  | "chat_enabled"
  | "call_waiter_enabled"
  | "request_bill_enabled"
  | "customer_can_cancel_order"
  | "order_notes_enabled";

const SWITCHES: { key: SwitchKey; label: string; description: string }[] = [
  { key: "chat_enabled", label: "Chat with the counter", description: "Customers can message the counter from their table." },
  { key: "call_waiter_enabled", label: "Call Waiter button", description: "Customers can ask for a waiter with one tap." },
  { key: "request_bill_enabled", label: "Request Bill button", description: "Customers can ask for the bill with one tap." },
  {
    key: "customer_can_cancel_order",
    label: "Customers can cancel orders",
    description: "Allowed only while the counter has not accepted the order yet.",
  },
  { key: "order_notes_enabled", label: "Special request box", description: "Shows an optional note box in the cart." },
];

const SELECT_CLASS =
  "h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

// What each digital-bill button is for, and an example of the link to paste.
const LINK_HELP: Record<LinkKind, { description: string; placeholder: string }> = {
  google_review: { description: "Opens your Google review page. Shown first, as the main button.", placeholder: "https://g.page/r/your-place/review" },
  instagram: { description: "Your Instagram profile.", placeholder: "https://instagram.com/yourplace" },
  tiktok: { description: "Your TikTok profile.", placeholder: "https://tiktok.com/@yourplace" },
  facebook: { description: "Your Facebook page.", placeholder: "https://facebook.com/yourplace" },
  website: { description: "Your own website.", placeholder: "https://yourplace.com" },
};

export function SettingsForm({
  initial,
  timeZones,
}: {
  initial: Initial;
  /** Every IANA zone name, listed on the server so the options match after hydration. */
  timeZones: string[];
}) {
  const { pending, run } = useAction();

  const [name, setName] = useState(initial.name);
  const [currency, setCurrency] = useState(initial.currency_symbol);
  const [flags, setFlags] = useState<Record<SwitchKey, boolean>>({
    chat_enabled: initial.settings.chat_enabled,
    call_waiter_enabled: initial.settings.call_waiter_enabled,
    request_bill_enabled: initial.settings.request_bill_enabled,
    customer_can_cancel_order: initial.settings.customer_can_cancel_order,
    order_notes_enabled: initial.settings.order_notes_enabled,
  });
  // Kept as text while editing so an empty or half-typed box is not forced to a number.
  const [presets, setPresets] = useState(initial.settings.wait_time_presets.map(String));
  const [grace, setGrace] = useState(String(initial.settings.overdue_grace_minutes));
  const [paymentNote, setPaymentNote] = useState(initial.settings.payment_note);
  const [insightsEnabled, setInsightsEnabled] = useState(initial.settings.insights_enabled);
  const [timeZone, setTimeZone] = useState(initial.settings.timezone);
  const [startHour, setStartHour] = useState(initial.settings.business_day_start_hour);
  const [address, setAddress] = useState(initial.settings.address);
  const [phone, setPhone] = useState(initial.settings.phone);
  const [links, setLinks] = useState<LinkSettings>(initial.settings.links);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function setLink(kind: LinkKind, patch: Partial<LinkSettings[LinkKind]>) {
    setLinks((current) => ({ ...current, [kind]: { ...current[kind], ...patch } }));
  }

  // Checked when the owner leaves the box, so a mistake shows before saving.
  function checkLink(kind: LinkKind) {
    const message = linkError(links[kind].url);
    setErrors((current) => {
      const next = { ...current };
      if (message) next[`settings.links.${kind}`] = message;
      else delete next[`settings.links.${kind}`];
      return next;
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    run(
      () =>
        saveSettings({
          branding: { name, currency_symbol: currency },
          settings: {
            ...flags,
            wait_time_presets: presets.map((value) => (value.trim() === "" ? Number.NaN : Number(value))),
            overdue_grace_minutes: grace.trim() === "" ? Number.NaN : Number(grace),
            payment_note: paymentNote,
            kitchen_screen_enabled: initial.settings.kitchen_screen_enabled,
            insights_enabled: insightsEnabled,
            timezone: timeZone,
            business_day_start_hour: startHour,
            address,
            phone,
            links: Object.fromEntries(
              LINK_KINDS.map((kind) => [kind, { url: links[kind].url.trim(), enabled: links[kind].enabled }]),
            ),
          },
        }),
      {
        success: "Settings saved",
        onDone: (result) => {
          if (!result.ok) setErrors(result.fieldErrors ?? {});
        },
      },
    );
  }

  const presetError = errors["settings.wait_time_presets"];

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Card>
        <CardHeader>
          <CardTitle>Restaurant</CardTitle>
          <CardDescription>Your name and currency symbol appear for customers, at the counter and on QR cards. Your logo and colours are set up by our team.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="restaurant-name">Restaurant name</Label>
            <Input
              id="restaurant-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              className="h-11"
              aria-invalid={errors["branding.name"] ? true : undefined}
              aria-describedby={errors["branding.name"] ? "restaurant-name-error" : undefined}
            />
            <FieldError id="restaurant-name-error" message={errors["branding.name"]} />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="currency-symbol">Currency symbol</Label>
              <Input
                id="currency-symbol"
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                maxLength={6}
                placeholder="$ or Rs"
                className="h-11"
                aria-invalid={errors["branding.currency_symbol"] ? true : undefined}
                aria-describedby={errors["branding.currency_symbol"] ? "currency-error" : undefined}
              />
              <FieldError id="currency-error" message={errors["branding.currency_symbol"]} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="restaurant-phone">Phone (optional)</Label>
              <Input
                id="restaurant-phone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                maxLength={40}
                className="h-11"
                aria-invalid={errors["settings.phone"] ? true : undefined}
                aria-describedby="restaurant-phone-help"
              />
              <p id="restaurant-phone-help" className="text-xs text-muted-foreground">
                Printed on the bill when filled.
              </p>
              <FieldError message={errors["settings.phone"]} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="restaurant-address">Address (optional)</Label>
            <Input
              id="restaurant-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              maxLength={200}
              className="h-11"
              aria-invalid={errors["settings.address"] ? true : undefined}
              aria-describedby="restaurant-address-help"
            />
            <p id="restaurant-address-help" className="text-xs text-muted-foreground">
              Printed on the bill when filled, for example &quot;12 Mall Road, Lahore&quot;.
            </p>
            <FieldError message={errors["settings.address"]} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Customer features</CardTitle>
          <CardDescription>Turn a feature off and it disappears for customers.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {SWITCHES.map(({ key, label, description }) => (
            <SwitchRow
              key={key}
              id={key}
              label={label}
              description={description}
              checked={flags[key]}
              onCheckedChange={(next) => setFlags((current) => ({ ...current, [key]: next }))}
            />
          ))}
          <SwitchRow
            id="kitchen_screen_enabled"
            label="Kitchen screen"
            description="A screen for the kitchen is planned for a later version."
            checked={initial.settings.kitchen_screen_enabled}
            disabled
            badge={<Badge variant="secondary">Coming later</Badge>}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Orders and payment</CardTitle>
          <CardDescription>How the counter sets wait times and what customers read about paying.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <p id="presets-label" className="text-sm font-medium">
              Wait time presets (minutes)
            </p>
            <p className="text-sm text-muted-foreground">
              Quick buttons the counter taps when accepting an order. Whole numbers from 1 to 240, each used once.
            </p>
            <ul className="flex flex-wrap gap-2" aria-labelledby="presets-label">
              {presets.map((value, index) => (
                <li key={index} className="flex items-center gap-1">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={240}
                    value={value}
                    onChange={(event) =>
                      setPresets((current) => current.map((item, i) => (i === index ? event.target.value : item)))
                    }
                    aria-label={`Wait time preset ${index + 1} in minutes`}
                    aria-invalid={presetError ? true : undefined}
                    className="h-11 w-20 text-center"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    onClick={() => setPresets((current) => current.filter((_, i) => i !== index))}
                  >
                    <X aria-hidden />
                    <span className="sr-only">Remove preset {value || index + 1}</span>
                  </Button>
                </li>
              ))}
              <li>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5"
                  onClick={() => setPresets((current) => [...current, ""])}
                >
                  <Plus aria-hidden />
                  Add preset
                </Button>
              </li>
            </ul>
            <FieldError message={presetError} />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="overdue-grace">Delay message after (minutes)</Label>
              <Input
                id="overdue-grace"
                type="number"
                inputMode="numeric"
                min={0}
                max={120}
                value={grace}
                onChange={(event) => setGrace(event.target.value)}
                className="h-11"
                aria-invalid={errors["settings.overdue_grace_minutes"] ? true : undefined}
                aria-describedby="overdue-grace-help"
              />
              <p id="overdue-grace-help" className="text-xs text-muted-foreground">
                How long past the promised time before customers see the delay message.
              </p>
              <FieldError message={errors["settings.overdue_grace_minutes"]} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="payment-note">Payment note</Label>
              <Input
                id="payment-note"
                value={paymentNote}
                onChange={(event) => setPaymentNote(event.target.value)}
                maxLength={120}
                className="h-11"
                aria-invalid={errors["settings.payment_note"] ? true : undefined}
                aria-describedby="payment-note-help"
              />
              <p id="payment-note-help" className="text-xs text-muted-foreground">
                Shown to customers with their bill, for example &quot;Pay at your table&quot;. No online payment.
              </p>
              <FieldError message={errors["settings.payment_note"]} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reviews and social links</CardTitle>
          <CardDescription>
            Buttons under the customer&apos;s digital bill. A button shows only when its switch is on and its link is filled.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {LINK_KINDS.map((kind) => {
            const error = errors[`settings.links.${kind}`];
            const id = `link-${kind}`;
            return (
              <div key={kind} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
                <SwitchRow
                  id={`${id}-enabled`}
                  label={LINK_LABEL[kind]}
                  description={LINK_HELP[kind].description}
                  checked={links[kind].enabled}
                  onCheckedChange={(enabled) => setLink(kind, { enabled })}
                />
                <div className="space-y-1.5">
                  <Label htmlFor={id} className="sr-only">
                    {LINK_LABEL[kind]} link
                  </Label>
                  <Input
                    id={id}
                    type="url"
                    inputMode="url"
                    value={links[kind].url}
                    onChange={(event) => setLink(kind, { url: event.target.value })}
                    onBlur={() => checkLink(kind)}
                    placeholder={LINK_HELP[kind].placeholder}
                    maxLength={500}
                    className="h-11"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                  />
                  <FieldError id={`${id}-error`} message={error} />
                  {!error && links[kind].enabled && links[kind].url.trim() === "" && (
                    <p className="text-xs text-muted-foreground">Add a link to show this button.</p>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Insights</CardTitle>
          <CardDescription>Your sales reports. The time zone and day start decide which date each sale counts on.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="divide-y">
            <SwitchRow
              id="insights_enabled"
              label="Insights page"
              description="Shows past sales, best sellers and busy times in the admin panel. Only owners can see it."
              checked={insightsEnabled}
              onCheckedChange={setInsightsEnabled}
            />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="time-zone">Time zone</Label>
              <select
                id="time-zone"
                value={timeZone}
                onChange={(event) => setTimeZone(event.target.value)}
                className={SELECT_CLASS}
                aria-invalid={errors["settings.timezone"] ? true : undefined}
              >
                {(timeZones.includes(timeZone) ? timeZones : [timeZone, ...timeZones]).map((zone) => (
                  <option key={zone} value={zone}>
                    {zone.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
              <FieldError message={errors["settings.timezone"]} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="day-start">Business day starts at</Label>
              <select
                id="day-start"
                value={startHour}
                onChange={(event) => setStartHour(Number(event.target.value))}
                className={SELECT_CLASS}
                aria-describedby="day-start-help"
                aria-invalid={errors["settings.business_day_start_hour"] ? true : undefined}
              >
                {HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {hour === 0 ? "12 am (midnight)" : formatHour(hour)}
                  </option>
                ))}
              </select>
              <p id="day-start-help" className="text-xs text-muted-foreground">
                Sales before this hour count for the day before. With 5 am, a 1 am order on Saturday counts as Friday night.
              </p>
              <FieldError message={errors["settings.business_day_start_hour"]} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="sticky bottom-0 -mx-4 flex justify-end border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <Button type="submit" className="h-11 w-full px-6 sm:w-auto" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          Save settings
        </Button>
      </div>
    </form>
  );
}

function SwitchRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  badge,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange?: (next: boolean) => void;
  disabled?: boolean;
  badge?: ReactNode;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex min-h-14 items-center justify-between gap-4 py-3 ${disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}
    >
      <span className="min-w-0 space-y-0.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          {label}
          {badge}
        </span>
        <span className="block text-sm text-muted-foreground">{description}</span>
      </span>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </label>
  );
}

function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
