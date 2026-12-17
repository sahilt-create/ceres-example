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
 * page's bottom margin. An account's footer image is stamped over that band and hides the
 * line (user, 2026-12-16), and nothing in a template can paint into the margin (Chrome
 * clips page content to the page area). So the template prints the same line, in the
 * service's own format, at the foot of its page area on every page.
 *
 * The page's height is known only when Chrome prints: the PDF service lays the page out in
 * a window that is not page sized (734 x 1064, 1280 x 600, ...), so nothing measured there
 * is a page. As the Professional template does, every position is worked out for every page
 * height the paper can have and written as `@media print and (min-height) and (max-height)`
 * rules whose lengths are formulas of 100vh; Chrome picks the matching rule as it prints.
 * ------------------------------------------------------------------------- */

/** Refrens' margin step: 30 px of the paper at either side per xMargins step. */
const FOOT_MARGIN_STEP_PX = 30;
/** Side margins when the document does not set xMargins (Refrens' Narrow default). */
const FOOT_DEFAULT_MARGIN_STEPS = 0.5;
/** Room the strip keeps from the page area's foot, in paper pixels. */
const FOOT_STRIP_GAP_PX = 2;
/** Extra room kept clear above the strip, in paper pixels (rounding between layouts). */
const FOOT_STRIP_SLACK_PX = 10;
/** Every page-area height (media height, paper px) the rules cover. */
const FOOT_PAGE_HEIGHTS: [number, number] = [280, 1800];
const FOOT_STYLE_ID = "sg-foot-pages";
/**
 * How much short of the page's foot a spacer stops, in paper pixels. A spacer that ran to
 * the foot exactly could overflow it by a rounding error and be moved whole to the next
 * page (rows never split), leaving a blank page top; stopping short, the unit after it no
 * longer fits and Chrome moves it to the next page itself.
 */
const FOOT_SPACER_SHORT_PX = 3;
/** How far the print media height runs over the page area (100vh), in paper pixels. */
const FOOT_MEDIA_EXCESS_PX = 3;

/** Paper widths and heights in millimetres, portrait. */
const FOOT_PAPER_MM: Record<string, [number, number]> = {
  a3: [297, 420],
  a4: [210, 297],
  a5: [148, 210],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
  tabloid: [279.4, 431.8],
};

/** A length that depends on the page: c + k × page. */
export interface FootLength {
  c: number;
  k: number;
}

const footAt = (length: FootLength, page: number) => length.c + length.k * page;

/**
 * Where the pages break, and the space to leave so nothing is drawn under the strip, for
 * one page height. Positions are lengths of the page (c + k × page) so a page height range
 * that breaks the same way shares one CSS formula.
 *
 * A unit (an item row, a block after the table) whose foot would reach into the strip's
 * band is pushed to the next page by a spacer of exactly the room left on its page:
 * padding rather than a forced break, so the column keeps step with the page grid.
 * Pure, so the arithmetic is testable: jsdom has no print layout.
 * @param input The column, measured in the shell's own pixels.
 * @param input.units Each breakable unit's top and bottom, from the top of page 1's area.
 * @param input.repeatHeader The item table's span and header height: Chrome repeats the
 *   header at the top of every page the table continues onto.
 * @param input.page The page area's height.
 * @param input.contentHeight Where the document ends, from the top of page 1's area.
 * @param input.band The strip's band: its height and the room kept around it.
 * @returns The page count and the spacers (unit index, height as a length of the page).
 */
export function sagaFootStripPlacement(input: {
  units?: Array<{ top: number; bottom: number }>;
  repeatHeader?: { top: number; bottom: number; height: number };
  page: number;
  contentHeight: number;
  band: number;
}): { pages: number; spacers: Array<{ index: number; height: FootLength }> } {
  const { page } = input;
  if (!(page > 0)) return { pages: 1, spacers: [] };
  const usable = Math.max(page / 2, page - input.band);
  const spacers: Array<{ index: number; height: FootLength }> = [];
  const header = input.repeatHeader;
  // Everything after the units already passed sits this much lower.
  let shift: FootLength = { c: 0, k: 0 };
  let pageIndex = 0;
  const nextPage = () => {
    pageIndex += 1;
    const start = pageIndex * page;
    // A page that starts inside the item table opens with the repeated header.
    if (
      header &&
      header.height > 0 &&
      start > header.top + footAt(shift, page) &&
      start < header.bottom + footAt(shift, page)
    ) {
      shift = { c: shift.c + header.height, k: shift.k };
    }
  };
  (input.units ?? []).forEach((unit, index) => {
    while (unit.top + footAt(shift, page) >= (pageIndex + 1) * page) nextPage();
    const bottom = unit.bottom + footAt(shift, page);
    if (bottom <= pageIndex * page + usable) return;
    // A unit taller than a page cannot be moved out of the band; leave it where it is.
    if (unit.bottom - unit.top > usable) return;
    const height: FootLength = {
      c: -(unit.top + shift.c),
      k: pageIndex + 1 - shift.k,
    };
    if (!(footAt(height, page) > 0)) return;
    spacers.push({ index, height });
    shift = { c: shift.c + height.c, k: shift.k + height.k };
    nextPage();
  });
  const end = input.contentHeight + footAt(shift, page);
  return {
    pages: Math.max(1, Math.ceil(end / page - 0.001)),
    spacers,
  };
}

const footDecimal = (value: number) => String(Number(value.toFixed(4)));

/** A length of the page as CSS: c px + k × the page area (100vh) in the shell's pixels. */
const footCss = (length: FootLength, zoom: number) => {
  const c = Number(length.c.toFixed(2));
  if (Math.abs(length.k) < 1e-9) return `${Math.max(0, c)}px`;
  return `max(0px, calc(${footDecimal(length.k)} * 100vh / ${footDecimal(
    zoom
  )} ${c < 0 ? "-" : "+"} ${Math.abs(c)}px))`;
};

/**
 * The print rules: for every page-area height, how many strips show, the page total they
 * print and the spacers' heights. Consecutive heights that break alike share one rule.
 * @param model The measured column (see sagaFootStripPlacement), without the page.
 * @param zoom Paper pixels per shell pixel (the renderer's print zoom × the shell's own).
 * @param spacerKinds Whether each unit is a table row (its spacer is a row too).
 * @returns The rules, and every unit index that gets a spacer at some page height.
 */
export function sagaFootStripRules(
  model: Omit<Parameters<typeof sagaFootStripPlacement>[0], "page">,
  zoom: number,
  spacerKinds: boolean[] = []
): { css: string; spacerUnits: number[]; maxPages: number } {
  const rules: string[] = [];
  const spacerUnits = new Set<number>();
  let maxPages = 1;
  let open:
    | {
        from: number;
        to: number;
        key: string;
        result: ReturnType<typeof sagaFootStripPlacement>;
      }
    | undefined;
  const close = () => {
    if (!open) return;
    const { from, to, result } = open;
    const decls: string[] = [
      `.sg-shell.is-foot-paged { --sg-foot-total: "${result.pages}"; }`,
    ];
    const shown = Array.from(
      { length: result.pages },
      (_unused, index) =>
        `.sg-shell.is-foot-paged .sg-foot-strip.is-copy.sg-foot-p${index + 1}`
    );
    decls.push(`${shown.join(", ")} { display: flex; }`);
    result.spacers.forEach(({ index, height }) => {
      const css = footCss(
        { c: height.c - FOOT_SPACER_SHORT_PX / zoom, k: height.k },
        zoom
      );
      decls.push(
        spacerKinds[index]
          ? `.sg-foot-spacer.sg-foot-s${index} { display: table-row; } .sg-foot-spacer.sg-foot-s${index} > td { height: ${css}; }`
          : `.sg-foot-spacer.sg-foot-s${index} { display: block; height: ${css}; }`
      );
    });
    rules.push(
      `@media print and (min-height: ${from}px) and (max-height: ${
        to + 0.999
      }px) { ${decls.join(" ")} }`
    );
    open = undefined;
  };
  for (
    let height = FOOT_PAGE_HEIGHTS[0];
    height <= FOOT_PAGE_HEIGHTS[1];
    height += 1
  ) {
    // Chrome matches the media query on a height a few px over the page area that 100vh
    // gives (736 against 733.5 on A4 with the service's margins): decide on the smaller.
    const result = sagaFootStripPlacement({
      ...model,
      page: (height - FOOT_MEDIA_EXCESS_PX) / zoom,
    });
    const key = `${result.pages}|${result.spacers
      .map(
        ({ index, height: h }) =>
          `${index}:${footDecimal(h.k)}:${h.c.toFixed(2)}`
      )
      .join(",")}`;
    result.spacers.forEach(({ index }) => spacerUnits.add(index));
    maxPages = Math.max(maxPages, result.pages);
    if (open && open.key === key) {
      open.to = height;
    } else {
      close();
      open = { from: height, to: height, key, result };
    }
  }
  close();
  return { css: rules.join("\n"), spacerUnits: [...spacerUnits], maxPages };
}

/**
 * The width the page area gives the shell, in its own pixels: the paper less the side
 * margins (xMargins steps of 30 px, scaled with the print zoom as the service does).
 * @param shell The template's root, carrying the PDF options as data attributes.
 * @param htmlZoom The renderer's print zoom on <html>.
 * @param zoom Paper pixels per shell pixel.
 * @returns The width, in the shell's pixels.
 */
const footPrintWidth = (shell: HTMLElement, htmlZoom: number, zoom: number) => {
  const format = (shell.dataset.sgPaper ?? "").toLowerCase();
  const landscape = shell.dataset.sgLandscape === "true";
  const [width, height] = FOOT_PAPER_MM[format] ?? FOOT_PAPER_MM.a4;
  const paper = ((landscape ? height : width) / 25.4) * 96;
  const steps = Number.parseFloat(shell.dataset.sgXMargins ?? "");
  const margin =
    (Number.isFinite(steps) && steps >= 0 ? steps : FOOT_DEFAULT_MARGIN_STEPS) *
    FOOT_MARGIN_STEP_PX *
    htmlZoom;
  return (paper - 2 * margin) / zoom;
};

/**
 * Runs the strip in the PDF service: when it renders (isDibella) and the account has a
 * footer image, which hides the service's own line. Without one the service's line shows
 * and the template adds nothing, so it never appears twice.
 * @param win The window the template renders in.
 */
export function installSagaEngineeringFootStrip(win: Window): void {
  const doc = win.document;

  const clear = (shell: Element | null) => {
    doc.getElementById(FOOT_STYLE_ID)?.remove();
    shell
      ?.querySelectorAll(".sg-foot-strip.is-copy, .sg-foot-spacer")
      .forEach((node) => node.remove());
    shell?.classList.remove("is-foot-paged");
  };

  const run = () => {
    const shell = doc.querySelector<HTMLElement>(".sg-shell");
    clear(shell);
    if (!shell || !doc.body.classList.contains("isDibella")) return;
    const footer = shell.querySelector(".sg-letterhead-footer");
    const source = shell.querySelector<HTMLElement>("[data-sg-foot-strip]");
    if (!source || !footer || footer.classList.contains("is-empty")) return;
    if (win.getComputedStyle(shell).position === "static") {
      shell.style.position = "relative";
    }

    // Shell pixels and drawn pixels: a marker 1000 shell px down shows how a rect reads
    // (Chrome 122 reads layout px inside a zoom, newer Chrome drawn px).
    const marker = doc.createElement("div");
    marker.style.cssText =
      "position:absolute;left:0;top:1000px;width:1px;height:1px;visibility:hidden";
    shell.appendChild(marker);
    const rectPerPx =
      (marker.getBoundingClientRect().top - shell.getBoundingClientRect().top) /
        1000 || 1;
    marker.remove();
    const htmlZoom =
      Number.parseFloat(win.getComputedStyle(doc.documentElement).zoom) || 1;
    const zoom =
      htmlZoom * (Number.parseFloat(win.getComputedStyle(shell).zoom) || 1);
    shell.style.setProperty("--sg-foot-zoom", footDecimal(zoom));

    // Lay the shell out at the page area's width while it is measured: text wraps there as
    // it will on paper, whatever the window's width.
    const heldWidth = shell.style.width;
    const heldMaxWidth = shell.style.maxWidth;
    shell.style.width = `${footPrintWidth(shell, htmlZoom, zoom)}px`;
    shell.style.maxWidth = "none";

    // What the page may be broken between: the item rows and the blocks around them.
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
    if (page)
      Array.from(page.children).forEach((child) =>
        collect(child as HTMLElement)
      );

    source.classList.add("is-measuring");
    const px = (value: number) => value / rectPerPx;
    const shellRect = shell.getBoundingClientRect();
    const rootTop = doc.documentElement.getBoundingClientRect().top;
    // The shell's own offset from the top of page 1's area.
    const anchor = px(shellRect.top - rootTop);
    const ordered = nodes
      .map((node) => ({ node, rect: node.getBoundingClientRect() }))
      .filter(({ rect }) => rect.height > 0)
      .sort((a, b) => a.rect.top - b.rect.top);
    const head = table?.querySelector(":scope > thead");
    const tableRect = table?.getBoundingClientRect();
    const stripHeight = px(source.getBoundingClientRect().height);
    const model = {
      units: ordered.map(({ rect }) => ({
        top: anchor + px(rect.top - shellRect.top),
        bottom: anchor + px(rect.bottom - shellRect.top),
      })),
      repeatHeader:
        head && tableRect
          ? {
              top: anchor + px(tableRect.top - shellRect.top),
              bottom: anchor + px(tableRect.bottom - shellRect.top),
              height: px(head.getBoundingClientRect().height),
            }
          : undefined,
      contentHeight: anchor + px(shellRect.height),
      band: stripHeight + (FOOT_STRIP_GAP_PX + FOOT_STRIP_SLACK_PX) / zoom,
    };
    source.classList.remove("is-measuring");
    shell.style.width = heldWidth;
    shell.style.maxWidth = heldMaxWidth;

    const { css, spacerUnits, maxPages } = sagaFootStripRules(
      model,
      zoom,
      ordered.map(({ node }) => node.tagName === "TR")
    );
    spacerUnits.forEach((index) => {
      const unit = ordered[index]?.node;
      if (!unit?.parentNode) return;
      const isRow = unit.tagName === "TR";
      const spacer = doc.createElement(isRow ? "tr" : "div");
      spacer.className = `sg-foot-spacer sg-foot-s${index}`;
      spacer.setAttribute("aria-hidden", "true");
      if (isRow) {
        const cell = doc.createElement("td");
        cell.colSpan = (unit as HTMLTableRowElement).cells.length || 1;
        spacer.appendChild(cell);
      }
      unit.parentNode.insertBefore(spacer, unit);
    });
    // One strip per page, its foot at the page area's foot: page i ends i × 100vh down
    // (in the shell's pixels), less the shell's own offset.
    const offset = anchor + stripHeight + FOOT_STRIP_GAP_PX / zoom;
    for (let index = 1; index <= maxPages; index += 1) {
      const copy = source.cloneNode(true) as HTMLElement;
      copy.removeAttribute("data-sg-foot-strip");
      copy.classList.add("is-copy", `sg-foot-p${index}`);
      copy.style.top = `calc(${index} * 100vh / ${footDecimal(zoom)} - ${Number(
        offset.toFixed(2)
      )}px)`;
      const number = copy.querySelector(".sg-foot-page-number");
      if (number) number.textContent = String(index);
      shell.appendChild(copy);
    }
    const style = doc.createElement("style");
    style.id = FOOT_STYLE_ID;
    style.textContent = css;
    doc.head.appendChild(style);
    shell.classList.add("is-foot-paged");
  };

  const reset = () => clear(doc.querySelector(".sg-shell"));
  const query = win.matchMedia?.("print");
  const inPrint = () => Boolean(query?.matches);
  win.addEventListener("beforeprint", run);
  win.addEventListener("afterprint", () => {
    if (!inPrint()) reset();
  });
  query?.addEventListener?.("change", (event) =>
    event.matches ? run() : reset()
  );
  // The PDF service is in print media before the template renders: run once it has.
  if (inPrint()) {
    win.addEventListener("load", run);
    win.setTimeout(run, 0);
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
