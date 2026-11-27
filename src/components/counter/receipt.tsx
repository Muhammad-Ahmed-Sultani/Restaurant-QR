import { QrCode } from "@/components/admin/qr-code";
import { receiptDateTime } from "@/lib/bill";
import { code128Bars } from "@/lib/code128";
import type { PrintableBill } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";

// The printed customer bill (SRS K-11) for an 80 mm thermal printer.
//
// Thermal heads print dots, not greys, at about 8 dots per mm (203 dpi), on
// a printable width of about 72 mm. So: pure black on white, no grey text,
// no hairlines, bold where it matters, sizes in mm, and the barcode's narrow
// bar exactly 3 dots (0.375 mm) wide so every bar lands on whole dots. The
// page height is set to the content height by the print window, so there is
// no cut-off and no blank extra page, however long the bill.
// Inline styles only: the print window holds nothing else, and nothing from
// the app's theme (colours, fonts) can leak onto paper.

const MODULE_MM = 0.375;
const QUIET_MODULES = 10;

const FONT = 'Arial, "Helvetica Neue", Helvetica, sans-serif';

function Barcode({ text }: { text: string }) {
  const { bars, modules } = code128Bars(text);
  const total = modules + QUIET_MODULES * 2;
  return (
    <svg
      viewBox={`0 0 ${total} 1`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Barcode ${text}`}
      style={{ display: "block", width: `${total * MODULE_MM}mm`, height: "11mm", margin: "0 auto" }}
    >
      <rect x="0" y="0" width={total} height="1" fill="#fff" />
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x + QUIET_MODULES} y="0" width={bar.width} height="1" fill="#000" />
      ))}
    </svg>
  );
}

const rule = (style: "dashed" | "solid" | "double" = "dashed") => ({
  borderTop: style === "double" ? "0.8mm double #000" : `0.3mm ${style} #000`,
  margin: "2.6mm 0",
});

export function Receipt({ bill, logo }: { bill: PrintableBill; logo: { src: string } | null }) {
  const money = (value: number) => formatPrice(bill.restaurant.currency_symbol, value);
  const { date, time } = receiptDateTime(bill.printed_at, bill.restaurant.timezone);
  const ref = `B-${bill.ref_no}`;
  const row = { display: "flex", justifyContent: "space-between", gap: "3mm" } as const;

  return (
    <div
      className="receipt"
      style={{
        width: "72mm",
        margin: "0 auto",
        padding: "3mm 0 9mm",
        background: "#fff",
        color: "#000",
        fontFamily: FONT,
        fontSize: "3.3mm",
        lineHeight: 1.3,
        overflowWrap: "anywhere",
        WebkitFontSmoothing: "none",
      }}
    >
      <header style={{ textAlign: "center" }}>
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element -- printed as-is; next/image adds nothing on paper
          <img
            src={logo.src}
            alt=""
            style={{ display: "block", width: "16mm", height: "16mm", objectFit: "contain", margin: "0 auto 2mm", filter: "grayscale(1) contrast(2)" }}
          />
        )}
        <div style={{ fontSize: "5mm", fontWeight: 700, lineHeight: 1.15 }}>{bill.restaurant.name}</div>
        {bill.restaurant.address && <div style={{ marginTop: "1.2mm" }}>{bill.restaurant.address}</div>}
        {bill.restaurant.phone && <div style={{ marginTop: "0.6mm" }}>Tel {bill.restaurant.phone}</div>}
      </header>

      <div style={rule("solid")} />

      <div style={{ ...row, alignItems: "baseline" }}>
        <span style={{ fontSize: "4.4mm", fontWeight: 700 }}>Bill {ref}</span>
        <span style={{ fontSize: "4.4mm", fontWeight: 700 }}>Table {bill.table_label}</span>
      </div>
      <div style={{ ...row, marginTop: "0.8mm" }}>
        <span>{date}</span>
        <span>{time}</span>
      </div>

      <div style={rule()} />

      {bill.lines.length === 0 ? (
        <div style={{ textAlign: "center" }}>No items</div>
      ) : (
        bill.lines.map((line) => (
          <div key={`${line.name}-${line.price}`} style={{ marginBottom: "1.8mm", breakInside: "avoid" }}>
            <div style={{ ...row, fontWeight: 700 }}>
              <span style={{ minWidth: 0 }}>{line.name}</span>
              <span style={{ whiteSpace: "nowrap" }}>{money(line.amount)}</span>
            </div>
            <div>
              {line.quantity} × {money(line.price)}
            </div>
          </div>
        ))
      )}

      <div style={rule("double")} />

      <div style={{ ...row, alignItems: "baseline", fontWeight: 700 }}>
        <span style={{ fontSize: "4.6mm" }}>Total</span>
        <span style={{ fontSize: "6mm", whiteSpace: "nowrap" }}>{money(bill.total)}</span>
      </div>
      <div style={{ marginTop: "0.6mm" }}>
        {bill.item_count} {bill.item_count === 1 ? "item" : "items"}
      </div>

      <div style={rule()} />

      <div style={{ textAlign: "center", fontWeight: 700, fontSize: "3.8mm" }}>Thank you for dining with us!</div>

      {bill.url && (
        <div style={{ textAlign: "center", marginTop: "4mm" }}>
          <div style={{ width: "30mm", height: "30mm", margin: "0 auto" }}>
            <QrCode value={bill.url} label="QR code for your digital bill" className="block size-full" />
          </div>
          <div style={{ marginTop: "1mm" }}>Scan for your digital bill</div>
        </div>
      )}

      <div style={{ marginTop: "5mm" }}>
        <Barcode text={ref} />
        <div style={{ textAlign: "center", fontWeight: 700, fontSize: "3.8mm", letterSpacing: "0.3mm", marginTop: "1mm" }}>{ref}</div>
      </div>
    </div>
  );
}
