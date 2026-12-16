// Handlebars helpers for the saga-engineering template.
//
// Split out of index.ts so the logic is reachable from tests: index.ts registers
// against the global `Handlebars` the browser bundle provides, which does not
// exist under Jest. Callers pass whichever Handlebars instance they have.
//
// Currency formatting is intentionally NOT duplicated here — index.ts registers
// the shared `registerFormatCurrencyHelper` (src/widgets/shared) directly, and
// template.hbs passes `invoice.currency`/`invoice.subUnitLength`/
// `invoice.customCurrencySymbol` positionally since this template's root nests
// the document under `invoice`, not at the top level the shared helper defaults to.

/* eslint-disable @typescript-eslint/no-explicit-any */

import formatPhoneNumberIntl from "../../widgets/phone-number";
import generateQrDataUrl from "./qrCode";

// Sources an <img> can already load; anything else is QR content to encode.
const QR_PASSTHROUGH = /^(?:https?:|data:|blob:|\/\/)/i;

/**
 * Registers this template's Handlebars helpers against the given instance.
 * @param HB Handlebars instance (the bundle's global, or the runtime in tests).
 */
// eslint-disable-next-line import/prefer-default-export
export function registerSagaEngineeringTemplateHelpers(HB: any): void {
  HB.registerHelper("increment", function (value: number) {
    return value + 1;
  });

  HB.registerHelper("eq", function (a: any, b: any) {
    return a === b;
  });

  // Reimplements only the slice of the app's status-badge logic that is
  // actually marked "shown in PDF" (per the confirmed frontend spec). Most
  // badge states (Draft, Won/Lost/Rejected, email-tracking, "Created"
  // fallback, Pending, Overdue, reminders, ...) are web-app-only UI and never
  // print, so PDF-visible statuses are narrower than the web app shows:
  //   - invoice-type docs (INVOICE/PROFORMAINV/DEBITNOTE/PAYMENTRECEIPT):
  //     only PAID -> "Paid" and PARTIAL -> "Part Paid" print.
  //   - every other billType (QUOTATION included): only CANCELED/CANCELLED
  //     -> "Canceled" prints.
  // Everything else renders no badge at all, matching the real PDF exactly
  // rather than falling back to a payment-status word that never applies to
  // a quotation (the shared InvoiceStatus widget's "Unpaid" default).
  // Scoped to this template rather than the shared widget, which other
  // templates rely on for actual invoices.
  const INVOICE_TYPE_BILL_TYPES = [
    "INVOICE",
    "PROFORMAINV",
    "DEBITNOTE",
    "PAYMENTRECEIPT",
  ];

  HB.registerHelper("computePrintStatus", function (invoice: any) {
    const billType = String(invoice?.billType || "").toUpperCase();
    const status = String(invoice?.status || "").toUpperCase();
    const isInvoiceTypeDoc = INVOICE_TYPE_BILL_TYPES.includes(billType);

    let tag: { text: string; color: string } | null = null;

    if (isInvoiceTypeDoc) {
      if (status === "PAID") tag = { text: "Paid", color: "success" };
      else if (status === "PARTIAL") tag = { text: "Part Paid", color: "info" };
    } else if (status === "CANCELED" || status === "CANCELLED") {
      tag = { text: "Canceled", color: "danger" };
    }

    if (!tag) return { tags: [] };

    return {
      tags: [
        { text: tag.text, finalClass: ["invoice-tag", tag.color].join(" ") },
      ],
    };
  });

  HB.registerHelper("or", function (...args: any[]) {
    const values = args.slice(0, -1);
    return values.some((val) => Boolean(val) && val !== "0" && val !== 0);
  });

  // Letterhead/footer assets are documented as strings, but the platform also
  // ships them as { url } — printing the raw value in an `src` renders
  // "[object Object]", which the browser resolves to a broken image: the
  // block keeps its height but shows nothing. Resolving here means a value we
  // cannot turn into a URL reads as absent, so the surrounding `is-empty`
  // guard collapses the block instead.
  /**
   *
   * @param val
   */
  function resolveAssetUrl(val: any): string {
    if (typeof val === "string") return val.trim();
    if (val && typeof val === "object") {
      const nested = ["url", "src", "link", "href"]
        .map((key) => (val as any)[key])
        .find((candidate) => typeof candidate === "string" && candidate.trim());
      if (nested) return String(nested).trim();
    }
    return "";
  }

  HB.registerHelper("assetUrl", function (val: any) {
    return resolveAssetUrl(val);
  });

  /**
   *
   * @param val
   */
  function stringifyFieldValue(val: any): string {
    if (val === undefined || val === null) return "";
    if (typeof val === "string") return val.trim();
    if (typeof val === "number") return Number.isNaN(val) ? "" : String(val);
    if (typeof val === "boolean") return val ? "Yes" : "No";
    if (Array.isArray(val)) {
      return val.map(stringifyFieldValue).filter(Boolean).join(", ");
    }
    // Objects have no sensible single-line form; printing one would render
    // "[object Object]" onto the document.
    return "";
  }

  // A party's operator-defined extras arrive in three differently shaped
  // buckets, and any of them can be absent. Flatten them to one {label, value}
  // list so each party block renders with a single loop.
  HB.registerHelper("partyFields", function (party: any) {
    if (!party || typeof party !== "object") return [];

    const fields: Array<{ label: string; value: string }> = [];
    const add = (label: any, value: any, isHidden: boolean) => {
      if (isHidden) return;
      const text = stringifyFieldValue(value);
      const name = typeof label === "string" ? label.trim() : "";
      if (!text || !name) return;
      fields.push({ label: name, value: text });
    };
    const asArray = (val: any): any[] => (Array.isArray(val) ? val : []);

    // `showInInvoice` is opt-out: it is frequently absent on records that are
    // meant to print, so only an explicit false hides the row.
    asArray(party.customFields).forEach((field: any) => {
      add(
        field?.label ?? field?.name,
        field?.value,
        field?.params?.showInInvoice === false
      );
    });
    asArray(party.additionalIds).forEach((id: any) => {
      add(id?.label, id?.value, id?.showInInvoice === false);
    });
    asArray(party.customHeaders).forEach((header: any) => {
      add(header?.label, header?.value, header?.showInInvoice === false);
    });

    return fields;
  });

  // Collapses runs of 2+ consecutive `<br>` a rich-text editor leaves behind
  // wherever the author pressed Enter twice — inside the text as much as at
  // the end of it. MarkdownViewer renders each one as a genuine empty line,
  // which inside a table cell shows up as a tall dead gap bounded by the
  // row's own borders. A single `<br>` is left alone: that's a deliberate
  // line break, not blank-line litter. Anything left dangling at the very
  // end is dropped entirely, same as a trailing blank line should be.
  HB.registerHelper("collapseBlankLines", function (text: any) {
    if (typeof text !== "string") return text;
    return text
      .replace(/(?:\s*<br\s*\/?>\s*){2,}/gi, "<br>")
      .replace(/(?:\s*<br\s*\/?>\s*)+$/gi, "")
      .replace(/\s+$/, "");
  });

  HB.registerHelper("formatPhone", function (phone: any) {
    if (typeof phone !== "string" && typeof phone !== "number") return "";
    const phoneStr = String(phone).trim();
    if (!phoneStr) return "";
    return formatPhoneNumberIntl(phoneStr) ?? phoneStr;
  });

  // A line item's quantity, with its unit inline ("2 (set)") when one is
  // declared — the design shows the unit as part of the same cell, not a
  // separate column.
  HB.registerHelper("formatQty", function (item: any) {
    if (!item) return "";
    const qty =
      item.quantity !== undefined && item.quantity !== null
        ? item.quantity
        : item.qty;
    if (qty === undefined || qty === null) return "";
    const unit = typeof item.unit === "string" ? item.unit.trim() : "";
    return unit ? `${qty} (${unit})` : String(qty);
  });

  // The item table's own footer row totals the quantity column itself: the
  // payload's aggregate totals (`finalTotal`/`totals`) only carry money
  // figures, never a unit count.
  HB.registerHelper("sumQuantities", function (items: any) {
    if (!Array.isArray(items)) return "";
    const total = items.reduce((sum, item) => {
      const raw = item?.quantity ?? item?.qty;
      const qty = typeof raw === "number" ? raw : parseFloat(raw);
      return sum + (Number.isFinite(qty) ? qty : 0);
    }, 0);
    return total;
  });

  // The item table's footer totals the Amount column, and the Amount column
  // prints each item's own `amount` — which the platform reports NET of that
  // item's discount (qty 2 x rate 7,442 less 27.5% renders 10,790.90, not
  // 14,884). `finalTotal.subTotal` is the GROSS figure the totals breakdown
  // below the table starts from before subtracting `finalTotal.discount`, so on
  // any discounted document it is larger than the column it would be sitting
  // under: 17,276 against a 12,525.10 column on quotation 6a75c4b2. Summing the
  // column keeps the footer equal to what is printed above it whichever way the
  // platform assembles its aggregates.
  //
  // This matters more here than the mismatch alone suggests: this account's
  // documents ship `hideTotals: true`, which hides the totals breakdown
  // entirely, leaving this row as the only total the page shows.
  HB.registerHelper("sumAmounts", function (items: any) {
    if (!Array.isArray(items)) return "";
    return items.reduce((sum, item) => {
      const raw = item?.amount;
      const amount = typeof raw === "number" ? raw : parseFloat(raw);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
  });

  // `finalTotal.discount` arrives signed — real payloads carry it negative
  // (-4750.9) — while the markup writes its own "- " ahead of the figure and
  // formatCurrency parenthesises anything below zero. Left alone that prints
  // "- (₹4,750.90)"; the magnitude is what the row wants.
  HB.registerHelper("absAmount", function (value: any) {
    const num = typeof value === "number" ? value : parseFloat(value);
    return Number.isFinite(num) ? Math.abs(num) : value;
  });

  // A customHeaders label as typed by the account ("Dear Sir,", "Kind Attn")
  // — the markup appends its own ":" after every label, so one that already
  // ends in a comma (a salutation line, typically) would otherwise print as
  // "Dear Sir,:". Trailing comma/colon/period is stripped first so the
  // appended ":" is the only punctuation.
  HB.registerHelper("headerLabel", function (label: any) {
    if (typeof label !== "string") return "";
    return label.trim().replace(/[,:.;]+$/, "");
  });

  // Every heading/body copy the document names for itself. The account
  // configures these in `invoice.customLabels` — a quotation's own salutation
  // wording, a renamed "Terms and Conditions" — so the string in the markup
  // is only what prints when the payload carries no label for that key.
  //
  // Named `docLabel`, not `label`: line items, terms and custom fields all
  // carry their own `label` property, and a helper of that name would shadow
  // every one of them.
  HB.registerHelper(
    "docLabel",
    function (key: string, fallback: string, options: any) {
      const customLabels = options?.data?.root?.invoice?.customLabels;
      const override =
        customLabels && typeof customLabels[key] === "string"
          ? customLabels[key].trim()
          : "";
      return override || fallback;
    }
  );

  // Attachment URLs carry no separate display name — the file name in the
  // path is the only thing worth printing, so it is derived rather than
  // dumping the whole URL onto the document.
  HB.registerHelper("filenameFromUrl", function (url: any) {
    if (typeof url !== "string" || !url) return "";
    const withoutQuery = url.split("?")[0];
    const segments = withoutQuery.split("/");
    return decodeURIComponent(segments[segments.length - 1] || url);
  });

  // The item table's columns, in the account's own `invoice.columns` order,
  // filtered to what's actually visible. `isHidden` — as computed by the
  // shared invoiceTemplateNormalization for every key (taxType/country/
  // isTaxInvoice/discountEnabled gates included) — is the single source of
  // truth for whether a column shows, with no per-key exception: a tax
  // column the shared logic correctly hides for this document (e.g. hsn/
  // cgst/sgst on a GLOBAL-taxType invoice) stays hidden, and one it correctly
  // shows (e.g. igst/gstRate/total) renders as an ordinary per-item column
  // right here, not only in the totals breakdown below the table.
  //
  // name/quantity/rate/amount must never vanish outright — a payload that
  // omits `invoice.columns` entirely (legacy senders, minimal test fixtures)
  // would otherwise lose the whole item row instead of just its labels.
  // Falls back to the end of the list in that order; real payloads declare
  // all four, so this only matters when the account's own columns are absent.
  const ALWAYS_PRESENT_COLUMN_KEYS = ["name", "quantity", "rate", "amount"];

  HB.registerHelper("itemTableColumns", function (columns: any) {
    const list = Array.isArray(columns) ? columns : [];
    const visible = list.filter((column: any) => column && !column.isHidden);

    const seenKeys = new Set(visible.map((column: any) => column.key));
    ALWAYS_PRESENT_COLUMN_KEYS.forEach((key) => {
      if (!seenKeys.has(key)) visible.push({ key, label: "" });
    });

    return visible;
  });

  // A custom column's per-item value: payloads put these on `item.custom`
  // keyed by the column's key, on an `item.customFields` list matched by
  // key/name/label, or occasionally flat on the item itself — checked in
  // that order before giving up.
  HB.registerHelper("customColumnValue", function (item: any, column: any) {
    if (!item || !column?.key) return "";
    const key = String(column.key);
    let value = item.custom?.[key];

    if (value === undefined || value === null || value === "") {
      const match = (
        Array.isArray(item.customFields) ? item.customFields : []
      ).find((field: any) => {
        const candidates = [field?.key, field?.name, field?.label];
        return candidates.some(
          (candidate: any) =>
            typeof candidate === "string" &&
            candidate.trim().toLowerCase() === key.toLowerCase()
        );
      });
      value = match?.value;
    }

    if (value === undefined || value === null || value === "") {
      value = item[key];
    }

    return stringifyFieldValue(value);
  });

  // `qrSrc` normalises both shapes the payload uses: an image URL passes
  // through, raw QR content (a `upi://pay?...` intent, an e-invoice blob) is
  // encoded here so the <img> shows something on screen and in the PDF.
  HB.registerHelper("qrSrc", function (value: any) {
    if (typeof value !== "string" && typeof value !== "number") return "";
    const content = String(value).trim();
    if (!content || content === "null" || content === "undefined") return "";
    if (QR_PASSTHROUGH.test(content)) return content;
    return generateQrDataUrl(content);
  });
}

/* ---------------------------------------------------------------------------
 * Running page strip
 *
 * The PDF service stamps Invoice No / Invoice Date / Billed To / Page n of m into the
 * page's bottom margin. An account's footer image is stamped into that same band and
 * hides the line (user, 2026-12-16), and nothing in a template can reach into the
 * margin. So the template prints the same line at the foot of its own area instead, 4 px
 * above the band, once per page.
 *
 * Page numbers cannot come from a repeated table footer, which prints the same text on
 * every page, so each page gets its own absolutely positioned copy. Working out where the
 * pages end needs two corrections:
 *
 *  - Refrens' margin step: the side margins are xMargins steps of 30 px of the paper
 *    (Narrow 0.5 when unset), the same step the other templates here use.
 *  - Chrome's shrink to fit: a document wider than the printable width is scaled down for
 *    the PDF, so one page holds more of the column than its printable height suggests.
 * ------------------------------------------------------------------------- */

/** Refrens' margin step: 30 px of the paper at either side per xMargins step. */
const FOOT_MARGIN_STEP_PX = 30;
/** Side margins when the document does not set xMargins (Refrens' Narrow default). */
const FOOT_DEFAULT_MARGIN_STEPS = 0.5;
/** The gap the strip keeps above the stamped band, in paper pixels (user, 2026-12-16). */
const FOOT_STRIP_GAP_PX = 4;
const FOOT_SCALED_SLACK = 0.015;
const FOOT_SCALED_DRIFT = 1.03;

/**
 * Where the strip goes on each printed page, and the space to leave so nothing is drawn
 * under it.
 *
 * The pages fall on a fixed grid, one printable height apart, so each strip is simply a
 * grid step above the next page's start. A unit (an item row, a block after the table)
 * whose foot would reach into the strip's band is pushed to the next page by padding the
 * column with exactly the room left on its page — padding rather than a forced break, so
 * the column keeps step with the grid and every strip stays at the same height.
 * Pure, so the arithmetic is testable: jsdom has no print layout.
 * @param input.units Each breakable unit's top and bottom in the column, in paper pixels.
 * @param input.repeatHeader The item table's span and header height: Chrome repeats the
 *   header at the top of every page the table continues onto, which pushes everything
 *   after it down by that much.
 * @param input.pageHeight Printable height of a page, in paper pixels.
 * @param input.contentHeight The document's full height, in paper pixels.
 * @param input.fit Chrome's shrink-to-fit scale (1 when the document fits).
 * @param input.stripHeight The strip's own height, in paper pixels.
 * @param input.zoom The shell's text-scale zoom, which its own pixels are measured in.
 * @param input
 * @param input.repeatHeader.top
 * @param input.repeatHeader.bottom
 * @param input.repeatHeader.height
 * @param input.scale
 */
export function sagaFootStripPlacement(input: {
  units?: Array<{ top: number; bottom: number }>;
  repeatHeader?: { top: number; bottom: number; height: number };
  pageHeight: number;
  contentHeight: number;
  fit: number;
  stripHeight: number;
  scale?: number;
  zoom: number;
}): {
  pages: number;
  tops: number[];
  spacers: Array<{ index: number; height: number }>;
} {
  const fit = input.fit > 0 && input.fit <= 1 ? input.fit : 1;
  const zoom = input.zoom > 0 ? input.zoom : 1;
  const scale = input.scale && input.scale > 0 ? input.scale : 1;
  // A page holds this much of the column once Chrome's scaling is undone.
  const capacity = (input.pageHeight * scale) / fit;
  if (!(capacity > 0)) return { pages: 1, tops: [0], spacers: [] };
  const gap = (FOOT_STRIP_GAP_PX * scale) / fit;
  // Under a text scale Chrome 122 snaps every row to whole paper pixels when it prints,
  // so the column comes out about 2.5% longer than it measures, more the further down it
  // goes. Stretch the measured positions by that much, and keep a little more clear.
  const scaled = Math.abs(scale - 1) > 0.01 || Math.abs(zoom - 1) > 0.01;
  const drift = scaled ? FOOT_SCALED_DRIFT : 1;
  // The strip, its gap below, and as much again above it for rounding.
  const band =
    input.stripHeight + 3 * gap + (scaled ? FOOT_SCALED_SLACK * capacity : 0);
  const usable = Math.max(capacity / 2, capacity - band);

  const spacers: Array<{ index: number; height: number }> = [];
  const header = input.repeatHeader;
  let shift = 0;
  let pageIndex = 0;
  // Moves on to the next page; a page that starts inside the item table opens with the
  // repeated header, so everything from there on sits that much lower.
  const nextPage = () => {
    pageIndex += 1;
    const start = pageIndex * capacity;
    if (
      header &&
      header.height > 0 &&
      start > header.top * drift + shift &&
      start < header.bottom * drift + shift
    ) {
      shift += header.height * drift;
    }
  };
  (input.units ?? []).forEach((unit, index) => {
    while (unit.top * drift + shift >= (pageIndex + 1) * capacity) nextPage();
    const top = unit.top * drift + shift;
    const bottom = unit.bottom * drift + shift;
    if (bottom <= pageIndex * capacity + usable) return;
    const height = (pageIndex + 1) * capacity - top;
    // A unit taller than a page cannot be moved out of the band; leave it where it is.
    if (height <= 0 || unit.bottom - unit.top > usable) return;
    spacers.push({ index, height });
    shift += height;
    nextPage();
  });

  const height = input.contentHeight * drift + shift;
  const pages = Math.max(1, Math.ceil(height / capacity - 0.001));
  const offset = input.stripHeight + gap;
  const tops = Array.from(
    { length: pages },
    (_unused, index) => ((index + 1) * capacity - offset) / zoom
  );
  return { pages, tops, spacers };
}

/**
 * Chrome scales a document wider than the printable width down to fit the paper, which
 * moves the page ends further down the column.
 * @param paperWidth The paper's width in CSS pixels.
 * @param contentWidth The document's widest extent in CSS pixels.
 * @param marginSteps The document's xMargins setting, or NaN when it sets none.
 */
export function sagaFootStripFit(
  paperWidth: number,
  contentWidth: number,
  marginSteps: number
): number {
  const steps =
    Number.isFinite(marginSteps) && marginSteps >= 0
      ? marginSteps
      : FOOT_DEFAULT_MARGIN_STEPS;
  const printable = paperWidth - 2 * steps * FOOT_MARGIN_STEP_PX;
  if (!(printable > 0) || !(contentWidth > printable)) return 1;
  return printable / contentWidth;
}

/**
 * Prints one page strip per page while the document is being printed, and takes them away
 * again afterwards. Does nothing on screen, in Lydia, or where the service is not stamping
 * a footer image over its own line.
 * @param win The window the document is rendered in.
 */
export function installSagaEngineeringFootStrip(win: Window): void {
  const doc = win.document;
  const placed = "is-placed";

  const clear = (shell: Element | null) => {
    (shell ?? doc)
      .querySelectorAll(".sg-foot-strip.is-copy, .sg-foot-spacer")
      .forEach((node) => {
        node.remove();
      });
    const source = doc.querySelector<HTMLElement>("[data-sg-foot-strip]");
    if (source) source.classList.remove(placed);
  };

  const run = () => {
    const shell = doc.querySelector<HTMLElement>(".sg-shell");
    const source = doc.querySelector<HTMLElement>("[data-sg-foot-strip]");
    if (!shell || !source) return;
    clear(shell);
    // Only where the service stamps the page and its own line is hidden by a footer image.
    if (!doc.body.classList.contains("isDibella")) return;
    const footer = shell.querySelector(".sg-letterhead-footer");
    if (!footer || footer.classList.contains("is-empty")) return;

    if (win.getComputedStyle(shell).position === "static") {
      shell.style.position = "relative";
    }
    source.classList.add(placed);

    // The printable height of a page, in paper pixels (the print window is one page).
    const pageHeight = win.innerHeight;
    // How the measured pixels relate to the paper's and to the strip's own `top`: put a
    // marker 1000 CSS px down the shell and see where it lands. A text-scale zoom (on the
    // page or the shell) changes both, and Chrome 122 and newer Chrome differ in how.
    const marker = doc.createElement("div");
    marker.style.cssText =
      "position:absolute;left:0;top:1000px;width:1px;height:1px;visibility:hidden";
    shell.appendChild(marker);
    const zoom =
      (marker.getBoundingClientRect().top - shell.getBoundingClientRect().top) /
        1000 || 1;
    marker.remove();
    const cssZoom =
      (Number.parseFloat(win.getComputedStyle(doc.documentElement).zoom) || 1) *
      (Number.parseFloat(win.getComputedStyle(shell).zoom) || 1);
    const scale = zoom / cssZoom;
    // Newer Chrome (standard CSS zoom) prints a text-scaled page at a scale these
    // measurements cannot predict yet, and a strip in the wrong place would add blank
    // pages. Leave the page alone there; Chrome 122 and an unscaled page are exact.
    if (Math.abs(cssZoom - 1) > 0.01 && Math.abs(zoom - 1) > 0.01) {
      source.classList.remove(placed);
      return;
    }
    // How wide the document must be, in paper pixels. Chrome lays the page out again at the
    // printable width, so only a table that cannot get narrower than that (its min-content
    // width) makes it shrink the page; a block that merely fills the window does not.
    const contentRight = Math.max(
      0,
      ...Array.from(shell.querySelectorAll<HTMLElement>("table")).map(
        (node) => {
          const previous = node.style.width;
          node.style.width = "min-content";
          const rect = node.getBoundingClientRect();
          node.style.width = previous;
          return rect.left + rect.width;
        }
      )
    );
    const fit = sagaFootStripFit(
      win.innerWidth,
      contentRight / scale,
      Number.parseFloat(shell.dataset.sgXMargins ?? "")
    );
    // Measure the page as it will print. Chrome lays it out again at the printable width,
    // and text that wraps differently there changes every height below, so the shell is
    // held at that width while it is measured and let go afterwards.
    const marginSteps = Number.parseFloat(shell.dataset.sgXMargins ?? "");
    const printableWidth =
      win.innerWidth -
      2 *
        (Number.isFinite(marginSteps) && marginSteps >= 0
          ? marginSteps
          : FOOT_DEFAULT_MARGIN_STEPS) *
        FOOT_MARGIN_STEP_PX;
    const heldWidth = shell.style.width;
    const heldMaxWidth = shell.style.maxWidth;
    shell.style.width = `${printableWidth / fit / cssZoom}px`;
    shell.style.maxWidth = "none";

    // What the page may be broken between: the item rows, and the blocks around them.
    // A block that holds the table (the totals block holds both) is walked into rather
    // than taken whole, or everything inside it would be left out.
    const page = shell.querySelector<HTMLElement>(".sg-page");
    const table = page?.querySelector<HTMLElement>(".sg-item-table") ?? null;
    const nodes: HTMLElement[] = [];
    const collect = (node: HTMLElement) => {
      if (node === table) {
        node
          .querySelectorAll<HTMLElement>(
            ":scope > tbody > tr, :scope > tfoot > tr"
          )
          .forEach((row) => nodes.push(row));
        return;
      }
      if (table && node.contains(table)) {
        Array.from(node.children).forEach((child) =>
          collect(child as HTMLElement)
        );
        return;
      }
      nodes.push(node);
    };
    if (page) {
      Array.from(page.children).forEach((child) =>
        collect(child as HTMLElement)
      );
    }

    const measure = () => {
      const shellTop = shell.getBoundingClientRect().top;
      const ordered = nodes
        .filter((node) => node.isConnected)
        .map((node) => ({ node, rect: node.getBoundingClientRect() }))
        .sort((a, b) => a.rect.top - b.rect.top);
      return {
        ordered,
        result: sagaFootStripPlacement({
          units: ordered.map(({ rect }) => ({
            top: rect.top - shellTop,
            bottom: rect.bottom - shellTop,
          })),
          repeatHeader: (() => {
            const head = table?.querySelector(":scope > thead");
            if (!table || !head) return undefined;
            const span = table.getBoundingClientRect();
            return {
              top: span.top - shellTop,
              bottom: span.bottom - shellTop,
              height: head.getBoundingClientRect().height,
            };
          })(),
          pageHeight,
          contentHeight: shell.getBoundingClientRect().height,
          fit,
          stripHeight: source.getBoundingClientRect().height,
          scale,
          zoom,
        }),
      };
    };

    // Leave the band clear: pad the column so the unit starts the next page instead. The
    // model carries each pad forward to the units after it, so one pass places them all.
    const pass = measure();
    shell.style.width = heldWidth;
    shell.style.maxWidth = heldMaxWidth;
    pass.result.spacers.forEach(({ index, height }) => {
      const unit = pass.ordered[index]?.node;
      if (!unit?.parentNode) return;
      const isRow = unit.tagName === "TR";
      const spacer = doc.createElement(isRow ? "tr" : "div");
      spacer.className = "sg-foot-spacer";
      spacer.setAttribute("aria-hidden", "true");
      if (isRow) {
        const cell = doc.createElement("td");
        cell.colSpan = unit.children.length || 1;
        cell.style.cssText = "border:0;padding:0;background:none";
        cell.style.height = `${height}px`;
        spacer.appendChild(cell);
      } else {
        spacer.style.height = `${height}px`;
      }
      unit.parentNode.insertBefore(spacer, unit);
    });
    const { pages, tops } = pass.result;

    source.classList.remove(placed);
    tops.forEach((top, index) => {
      const copy = source.cloneNode(true) as HTMLElement;
      copy.removeAttribute("data-sg-foot-strip");
      copy.classList.add("is-copy", placed);
      copy.style.top = `${top}px`;
      const counter = copy.querySelector(".sg-foot-page");
      if (counter) counter.textContent = `Page ${index + 1} of ${pages}`;
      shell.appendChild(copy);
    });
  };

  const reset = () => clear(doc.querySelector(".sg-shell"));

  win.addEventListener("beforeprint", run);
  win.addEventListener("afterprint", reset);
  const media = win.matchMedia("print");
  // Printing straight to PDF never fires beforeprint; the media change is the only hook.
  media.addEventListener("change", (event) =>
    event.matches ? run() : reset()
  );
  if (media.matches) run();
}

/* eslint-enable @typescript-eslint/no-explicit-any */
