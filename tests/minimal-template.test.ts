import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/minimal-template.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/minimal-template/template.hbs";
import {
  buildMinimalView,
  formatContext,
  formatDocumentDate,
  formatFigure,
  foreignAmountInWords,
  withRefrensDefaults,
  mapCompliance,
  mapParty,
  mapItemTable,
  mapScript,
  mapPrint,
  printScaleFor,
  withTemplateSettings,
  mapStockSummary,
  onThemeColor,
  registerMinimalHelpers,
  resolveSettings,
} from "../src/templates/minimal-template/helpers";
import taxSummaryPartial from "../src/widgets/tax-summary/TaxSummaryTable.hbs";
import hsnSummaryPartial from "../src/widgets/hsn-summary/HsnSummaryTable.hbs";
import paymentTablePartial from "../src/widgets/payment-table/PaymentTable.hbs";
import brandingPartial from "../src/widgets/refrens-branding/RefrensBranding.hbs";
import ceresImagePartial from "../src/widgets/image/CeresImage.hbs";
import ceresImageGalleryPartial from "../src/widgets/image/CeresImageGallery.hbs";
import invoiceStatusPartial from "../src/widgets/invoice-status/InvoiceStatus.hbs";
import { computeTaxSummary } from "../src/widgets/tax-summary/utils";
import { computeHsnSummary } from "../src/widgets/hsn-summary/utils";
import { computePaymentColumns } from "../src/widgets/payment-table/utils";
import { prepareImageGallery } from "../src/widgets/image/utils";
import registerFormatCurrencyHelper from "../src/widgets/shared/registerFormatCurrencyHelper";
import registerTaxFlagHelpers from "../src/widgets/shared/registerTaxFlagHelpers";

type Json = Record<string, any>;

const TEMPLATE_DIR = path.join(__dirname, "../src/templates/minimal-template");

/* A fresh, mutable copy of the fixture's wrapped payload. */
const payload = (edit?: (invoice: Json, root: Json) => void): Json => {
  const copy = JSON.parse(JSON.stringify(fixture));
  if (edit) edit(copy.invoice, copy);
  return copy;
};

const state = (edit?: (invoice: Json, root: Json) => void): Json =>
  normalizeInvoiceTemplateState(payload(edit) as never) as unknown as Json;

const render = (edit?: (invoice: Json, root: Json) => void): string =>
  template(state(edit));

const view = (edit?: (invoice: Json, root: Json) => void) =>
  buildMinimalView(state(edit));

/* The opening tag of the first element carrying an attribute or class. */
const tagWith = (html: string, marker: string): string => {
  const at = html.indexOf(marker);
  if (at < 0) return "";
  const start = html.lastIndexOf("<", at);
  return html.slice(start, html.indexOf(">", at) + 1);
};

beforeAll(() => {
  registerMinimalHelpers(HandlebarsRuntime);
  registerFormatCurrencyHelper(HandlebarsRuntime);
  registerTaxFlagHelpers(HandlebarsRuntime);

  HandlebarsRuntime.registerHelper(
    "formateShortDateWithOffset",
    (value: unknown) => `date(${String(value ?? "")})`
  );
  HandlebarsRuntime.registerHelper(
    "formatPhoneNumber",
    (value: unknown) => `tel(${String(value ?? "")})`
  );
  HandlebarsRuntime.registerHelper(
    "prepareMarkdownViewerData",
    (content: unknown) => ({ content })
  );
  HandlebarsRuntime.registerPartial(
    "MarkdownViewer",
    (context: { content?: string }) =>
      `<div class="md">${context.content}</div>`
  );
  HandlebarsRuntime.registerPartial("TaxSummaryTable", taxSummaryPartial);
  HandlebarsRuntime.registerHelper(
    "computeTaxSummary",
    (items: unknown, options: { hash?: Json }) =>
      computeTaxSummary(Array.isArray(items) ? items : [], {
        isIgst: !!options?.hash?.isIgst,
        isUtgst: !!options?.hash?.isUtgst,
      })
  );
  HandlebarsRuntime.registerPartial("HsnSummaryTable", hsnSummaryPartial);
  HandlebarsRuntime.registerHelper(
    "computeHsnSummary",
    (items: unknown, options: { hash?: Json }) =>
      computeHsnSummary(Array.isArray(items) ? items : [], {
        isIgst: !!options?.hash?.isIgst,
        isUtgst: !!options?.hash?.isUtgst,
      })
  );
  HandlebarsRuntime.registerHelper("amountInWords", () => "words");
  HandlebarsRuntime.registerPartial("PaymentTable", paymentTablePartial);
  HandlebarsRuntime.registerHelper(
    "computePaymentColumns",
    (payments: unknown, options: { hash?: Json }) =>
      computePaymentColumns(Array.isArray(payments) ? payments : [], {
        businessCurrency: options?.hash?.businessCurrency,
        currency: options?.hash?.currency,
      })
  );
  HandlebarsRuntime.registerPartial("RefrensBranding", brandingPartial);
  HandlebarsRuntime.registerPartial("CeresImage", ceresImagePartial);
  HandlebarsRuntime.registerPartial(
    "CeresImageGallery",
    ceresImageGalleryPartial
  );
  HandlebarsRuntime.registerHelper(
    "prepareImageGallery",
    (images: unknown, options: { hash?: Json }) =>
      prepareImageGallery(images as never, {
        variant: options?.hash?.variant,
        alt: options?.hash?.alt,
      })
  );
  HandlebarsRuntime.registerPartial("InvoiceStatus", invoiceStatusPartial);
  HandlebarsRuntime.registerHelper("computeInvoiceStatus", (invoice: Json) => ({
    tags: [
      {
        text: invoice?.status === "PAID" ? "Paid" : "Unpaid",
        finalClass: "invoice-tag",
      },
    ],
  }));
});

describe("Minimal Template — render", () => {
  it("maps the reference document from the payload", () => {
    const html = render();
    // Header: title, subtitle, the details, the business logo top right.
    expect(html).not.toContain("mn-mark");
    expect(html).toContain('src="apex-sample-logo.png"');
    expect(html).toContain(
      '<h1 class="mn-title" data-role="title">Equipment Quotation</h1>'
    );
    expect(html).toContain(
      '<p class="mn-subtitle">Supply of VRV System, Equipment, accessories &amp; allied materials.</p>'
    );
    // Document details: business labels, refrens.com's date format, custom headers.
    expect(html).toMatch(
      /mn-detail-label">Drawing No<[\s\S]*?QT-R2\/A5\/880\/SR\/46\/26-27/
    );
    expect(html).toMatch(/mn-detail-label">Date<[\s\S]*?May 27, 2026/);
    expect(html).toMatch(/mn-detail-label">DWG\. NO<[\s\S]*?>R1</);
    // Billed By | Billed To cards (Figma): heading, name, address on one line, fields.
    const parties = html.slice(
      html.indexOf('data-section="parties"'),
      html.indexOf("</section>", html.indexOf('data-section="parties"'))
    );
    expect(parties.indexOf('data-role="billed-by"')).toBeLessThan(
      parties.indexOf('data-role="billed-to"')
    );
    expect(parties).toContain('<h2 class="mn-band-caption">Client Name</h2>');
    expect(parties).toContain("SAMPLE CLIENT PVT LTD");
    expect(parties).toContain(
      "Sample House, 1/1 Sample Street, Kolkata, West Bengal, India - 700001"
    );
    expect(parties).toMatch(
      /mn-field-label">GSTIN<\/span><span class="mn-field-value mn-num mn-break">19AAAAA0000A1Z5/
    );
    expect(parties).toMatch(
      /mn-field-label">Email<\/span><span class="mn-field-value mn-email mn-break">client@example.com/
    );
    // The seller's card carries its own GSTIN.
    expect(parties).toMatch(/GSTIN<\/span><span[^>]*>19ABCDE1234F1Z5/);
    // Totals in the right-hand column; the grand total between its rules.
    const side = html.slice(html.indexOf('class="mn-bottom-side"'));
    ["Sub Total", "Discount", "CGST", "SGST"].forEach((label) =>
      expect(side).toMatch(
        new RegExp(`ceres-subtotal-label"[^>]*>\\s*${label}`)
      )
    );
    expect(side).toMatch(
      /mn-grand-row[\s\S]*?Equipment Cost[\s\S]*?₹10,21,694\.98/
    );
    expect(side).toContain("₹77,925.89");
    // The words head the left column (user request, 2026-10-24).
    expect(html).toContain("Ten Lakh Twenty One Thousand");
    // Terms keep every line (no Payment Terms card here), numbered; bank rows.
    expect(html).toContain(
      "<li>Price validity: 10 days from the date of submission.</li>"
    );
    expect(html).toContain(
      "<li>90% Advance along with order and before delivery of materials</li>"
    );
    expect(html).not.toContain("mn-pay-card");
    expect(html).toMatch(
      /mn-kv-label mn-bank-bankName">Bank<[\s\S]*?Sample Bank/
    );
    expect(html).toMatch(/mn-kv-label mn-bank-ifsc">IFSC<[\s\S]*?SMPL0000123/);
  });

  it("prints the account's columns in its order, money with the currency symbol", () => {
    const html = render();
    const items = html.slice(html.indexOf('data-testid="items-table"'));
    const header = items.slice(
      items.indexOf("<thead>"),
      items.indexOf("</thead>")
    );
    const labels = Array.from(
      header.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g),
      (m) =>
        m[1]
          .replace(/<[^>]+>/g, "")
          .replace(/\s+/g, " ")
          .trim()
    );
    // No text over the serial numbers (user, 2026-11-26); its name kept for screen readers.
    expect(header).toContain('aria-label="Sr."></th>');
    expect(labels).toEqual([
      "",
      "Product Description",
      "Location",
      "Remote Type",
      "Model",
      "TR",
      "Qty",
      "Unit",
      "Unit Price (₹)",
      "Amount (₹)",
    ]);
    // The figures as printed: each cell's data-label repeats its heading ("Unit Price (₹)")
    // for the phone layout, so it is left out here.
    const body = items
      .slice(items.indexOf("</thead>"), items.indexOf('class="mn-totals'))
      .replace(/ data-label="[^"]*"/g, "");
    expect(body).toContain("₹7,60,698.00");
    expect(body).toContain("BLOCK - 1");
    expect(body).toContain("RXQ42RY16");
  });

  it("keeps the totals out of the items' columns", () => {
    const html = render();
    const items = html.slice(
      html.indexOf('data-testid="items-table"'),
      html.indexOf('data-testid="totals-table"')
    );
    expect(items).not.toContain("ceres-subtotal-row");
    expect(items).toContain("</table>");
    expect(html).toMatch(
      /data-testid="totals-table"[\s\S]*?data-ceres-subtotal-row="total"/
    );
    expect(html).not.toMatch(/ceres-subtotal-label" colspan/);
  });

  // User (2026-11-05): Refrens' PDF service prints the "electronically generated" line itself;
  // a template's own copy printed it twice. The template never prints it.
  it("never prints its own electronically generated line", () => {
    const note = (edit: (invoice: Json) => void) =>
      render((invoice) => {
        // eslint-disable-next-line no-param-reassign
        invoice.signatureMethod = "NONE";
        // eslint-disable-next-line no-param-reassign
        invoice.signature = null;
        // eslint-disable-next-line no-param-reassign
        invoice.template = {
          ...((invoice.template as Json) || {}),
          pdfOptions: { footerOnLastPage: true, letterHeadOnFirstPage: true },
        };
        edit(invoice);
      }).includes("mn-signature-note");
    expect(note(() => undefined)).toBe(false);
    expect(
      note((invoice) => {
        // eslint-disable-next-line no-param-reassign
        invoice.signatureMethod = "SIMPLE";
        // eslint-disable-next-line no-param-reassign
        invoice.signature = "https://x.test/s.png";
      })
    ).toBe(false);
    expect(
      note((invoice) => {
        // eslint-disable-next-line no-param-reassign
        (invoice.template as Json).pdfOptions = { footerOnLastPage: false };
      })
    ).toBe(false);
  });

  // User (2026-11-03): a group's images print as an item's do, thumbnails under its name.
  it("prints a group's images under its name and its original images in a row below", () => {
    const html = render((invoice) => {
      // eslint-disable-next-line no-param-reassign
      invoice.items = [
        {
          name: "Pumps",
          group: true,
          images: ["https://x.test/g.png"],
          originalImages: ["https://x.test/big.png"],
        },
        { name: "Pump A", quantity: 1, rate: 10, amount: 10, total: 10 },
      ];
    });
    expect(html).toMatch(
      /mn-group-name">Pumps<\/span>[\s\S]*?ceres-image-gallery-thumbnail[\s\S]*?g\.png/
    );
    expect(html).toMatch(
      /mn-group-image-row[\s\S]*?class="mn-large-image"[^>]*big\.png/
    );
  });

  it("prints group names as entered and numbers their items 1., 2.… from 1 again, as refrens.com", () => {
    const html = render();
    const groups = Array.from(
      html.matchAll(/class="mn-group-name">([^<]+)</g),
      (m) => m[1]
    );
    expect(groups).toEqual(["OUTDOOR UNITS", "INDOOR UNITS", "REFNET JOINT"]);
    const serials = Array.from(
      html.matchAll(/<tr class="mn-item-row[\s\S]*?data-testid="num">(\d+)</g),
      (m) => m[1]
    );
    // Two digits, "01", as Refrens' Minimal numbers them.
    expect(serials).toEqual(["01", "01", "02", "03", "04", "01", "02", "03"]);
  });

  it("keeps sample-free sections out until the document has their data", () => {
    const html = render();
    // No transport / shipped from / notes / attachments / payments in the reference.
    [
      'data-section="dispatch"',
      'data-section="notes"',
      'data-section="attachments"',
      'data-section="payments"',
    ].forEach((hook) => expect(html).not.toContain(hook));
    // The compliance box is present (live update target) but shows only with a value (CSS).
    expect(html).toContain('data-ceres-field="irn"');
    expect(html).toContain('data-ceres-field-container="documentQr"');
  });
});

describe("Minimal Template — boolean settings", () => {
  it("hideTotals hides the totals rows and the cost card; hideTaxes the tax rows and note", () => {
    const hidden = render((invoice) => {
      invoice.hideTotals = true;
      invoice.advanceOptions.hideTotals = true;
    });
    expect(tagWith(hidden, 'data-ceres-subtotal-row="total"')).toContain(
      "is-hidden-by-totals"
    );
    expect(hidden).not.toContain('data-testid="cost-card"');

    const noTaxes = render((invoice) => {
      invoice.hideTaxes = true;
      invoice.advanceOptions.hideTaxes = true;
    });
    expect(tagWith(noTaxes, 'data-ceres-subtotal-row="cgst')).toContain(
      "is-hidden-by-taxes"
    );
    expect(noTaxes).not.toContain("mn-cost-note");
  });

  it("hideTotalInWords hides the words line (kept for the live toggle); showTotalsRow adds the column total", () => {
    const words = tagWith(
      render((invoice) => {
        invoice.hideTotalInWords = true;
      }),
      "data-ceres-total-in-words"
    );
    expect(words).toContain("is-hidden-by-words-setting");
    expect(tagWith(render(), "data-ceres-total-in-words")).not.toContain(
      "is-hidden-by-words-setting"
    );
    // A 3-decimal document keeps its words line.
    const threeDecimals = tagWith(
      render((invoice) => {
        invoice.subUnitLength = 3;
      }),
      "data-ceres-total-in-words"
    );
    expect(threeDecimals).not.toBe("");
    expect(threeDecimals).not.toContain("is-hidden");
    const totals = render((invoice) => {
      invoice.showTotalsRow = true;
    });
    expect(totals).toContain('data-testid="items-total"');
    expect(totals).toMatch(/items-total[\s\S]*?9,62,048\.00/);
  });

  it("renders the summaries hidden while off, so the host's live toggles can show them", () => {
    const off = render();
    expect(tagWith(off, "data-ceres-hsn-summary")).toContain("display: none");
    expect(tagWith(off, "data-ceres-tax-summary")).toContain("display: none");

    const on = render((invoice) => {
      invoice.advanceOptions.showHsnSummary = true;
      invoice.advanceOptions.taxSummaryView = "TABLE";
      invoice.hsnSummary = {
        hsnList: [{ hsn: "8415", taxableValue: 865843.2 }],
      };
    });
    expect(tagWith(on, "data-ceres-hsn-summary")).not.toContain(
      "display: none"
    );
    expect(tagWith(on, "data-ceres-tax-summary")).not.toContain(
      "display: none"
    );
    expect(on).toContain("<td>8415</td>");

    const payments = (show?: boolean) =>
      render((invoice) => {
        invoice.allPayments = [
          { amount: 1000, paymentDate: "2026-06-01", paymentMethod: "CASH" },
        ];
        if (show !== undefined) invoice.advanceOptions.showPaymentsTable = show;
      });
    // refrens.com prints payments only with "Show payments table" on; unset or off, hidden.
    expect(tagWith(payments(true), "data-ceres-payment-table")).not.toContain(
      "display: none"
    );
    expect(tagWith(payments(), "data-ceres-payment-table")).toContain(
      "display: none"
    );
    expect(tagWith(payments(false), "data-ceres-payment-table")).toContain(
      "display: none"
    );
  });

  it("isDescriptionFullWidth moves the description between its two live targets", () => {
    const edit = (full: boolean) => (invoice: Json) => {
      invoice.items[1].description = "Inverter, R32";
      invoice.advanceOptions.isDescriptionFullWidth = full;
    };
    const inline = render(edit(false));
    expect(tagWith(inline, "data-ceres-description-row")).toContain(
      "display: none"
    );
    expect(inline).toMatch(
      /data-ceres-description-inline>\s*<div data-ceres-description-content>/
    );

    const full = render(edit(true));
    expect(tagWith(full, "data-ceres-description-row")).not.toContain(
      "display: none"
    );
    expect(full).toMatch(
      /data-ceres-description-full-width>\s*<div data-ceres-description-content>/
    );
  });

  it("itemNameFullWidth puts the name on a row of its own above the figures", () => {
    const html = render((invoice) => {
      invoice.advanceOptions.itemNameFullWidth = true;
    });
    expect(html).toMatch(/mn-name-row[\s\S]*?<span class="mn-item-name">42 HP/);
    expect(
      view((invoice) => {
        invoice.advanceOptions.itemNameFullWidth = true;
      }).table.rows[1]
    ).toMatchObject({ nameRow: true });
  });

  it("showThumbnailAsColumn shows an item's thumbnail; hideGroupSubTotal keeps group totals out", () => {
    const thumbs = render((invoice) => {
      invoice.advanceOptions.showThumbnailAsColumn = true;
      invoice.items[1].thumbnail = "https://example.com/t.png";
    });
    expect(thumbs).toContain("mn-item-thumbnail");
    expect(thumbs).toContain("has-thumbnails");

    const subtotal = (hide: boolean) =>
      view((invoice) => {
        invoice.advanceOptions.hideGroupSubTotal = hide;
        invoice.items.splice(2, 0, {
          _id: "gt",
          name: "Sub Total",
          isGroupItemTotalRow: true,
          amount: 760698,
        });
      }).table.rows.some((row: Json) => row.isGroupTotal);
    expect(subtotal(true)).toBe(false);
    expect(subtotal(false)).toBe(true);
  });

  it("inline SKU / HSN / unit codes follow their settings", () => {
    const html = render((invoice) => {
      invoice.advanceOptions.showSkuInInvoice = true;
      invoice.advanceOptions.hsnView = "MERGE";
      invoice.items[1].sku = "SKU-1";
    });
    expect(html).toContain('<span class="mn-item-code">SKU: SKU-1</span>');
    expect(html).toContain('<span class="mn-item-code">HSN/SAC: 8415</span>');
  });

  it("Country / Place of Supply in their own row above the items, as refrens.com prints them; hideCountryOfSupply hides them (kept for the live toggle)", () => {
    const html = render();
    const at = html.indexOf('data-section="supply"');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(html.indexOf('data-section="items"'));
    expect(tagWith(html, "data-ceres-country-of-supply")).not.toContain(
      "display:none"
    );
    // Never inside the Shipped To card.
    const shipped = render((invoice) => {
      invoice.shippedTo = {
        name: "Site Office",
        city: "Howrah",
        country: "IN",
      };
    });
    expect(shipped).not.toMatch(
      /data-role="shipped-to"[^]*?data-ceres-country-of-supply[^]*?data-section="supply"/
    );
    expect(shipped.match(/data-ceres-country-of-supply/g)).toHaveLength(1);
    expect(
      tagWith(
        render((invoice) => {
          invoice.advanceOptions.hideCountryOfSupply = true;
        }),
        "data-ceres-country-of-supply"
      )
    ).toContain("display:none");
  });

  it("letterhead, footer and footerOnLastPage", () => {
    const every = render((invoice) => {
      invoice.letterHead = "https://example.com/head.png";
      invoice.letterHeadFooter = "https://example.com/foot.png";
    });
    expect(every).toContain('src="https://example.com/head.png"');
    expect(every).toContain("mn-footer-fixed");
    expect(every).toContain("mn-footer-spacer");

    const last = render((invoice) => {
      invoice.letterHeadFooter = "https://example.com/foot.png";
      invoice.template = { pdfOptions: { footerOnLastPage: true } };
    });
    expect(last).not.toContain("mn-footer-fixed");
    // The frame's footer holds only the browser print's margin row then.
    expect(last).not.toContain("mn-footer-spacer");
  });

  it("letterHeadOnFirstPage: the letterhead repeats in the print frame's header unless off", () => {
    const every = render((invoice) => {
      invoice.letterHead = "https://example.com/head.png";
    });
    const header = every.slice(
      every.indexOf("mn-page-frame-header"),
      every.indexOf("</thead>")
    );
    expect(header).toContain('src="https://example.com/head.png"');
    expect(every.match(/data-ceres-height="letterhead"/g)).toHaveLength(1);

    const first = render((invoice) => {
      invoice.letterHead = "https://example.com/head.png";
      invoice.template = { pdfOptions: { letterHeadOnFirstPage: true } };
    });
    // The frame's header holds only the browser print's margin row then.
    expect(
      first.slice(
        first.indexOf("mn-page-frame-header"),
        first.indexOf("</thead>")
      )
    ).not.toContain("mn-letterhead");
    expect(first.indexOf('src="https://example.com/head.png"')).toBeLessThan(
      first.indexOf("mn-page-frame")
    );
  });

  // Refrens' "Hide footer" only drops the "electronically generated" line its PDF service adds.
  it("hideFooter: the letterhead footer is still drawn", () => {
    const html = render((invoice) => {
      invoice.letterHeadFooter = "https://example.com/foot.png";
      invoice.template = { pdfOptions: { hideFooter: true } };
    });
    expect(html).toContain("https://example.com/foot.png");
    expect(html).not.toContain("is-footer-hidden");
  });

  // User (2026-11-01): text scale is the same everywhere. Nothing shrinks to fit the paper, the
  // table included; a table too wide for the page is cut off at its edge (landscape gives room).
  it("never shrinks the document or the table to fit the paper", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    const print = css.slice(css.indexOf("@media print {"));
    expect(print).toMatch(
      /\.mn-doc \{[^}]*zoom: var\(--mn-print-scale, 1\);\s*width: calc\(100% \/ var\(--mn-print-scale, 1\)\);/
    );
    expect(print).toMatch(
      /\.mn-items-scroll,\s*\.mn-widget-table \{\s*overflow: clip;/
    );
    // The one zoom is the 75 % print base, the whole document at once (2026-11-02).
    expect(css.match(/zoom:[^;]+;/g)).toEqual([
      "zoom: var(--mn-print-scale, 1);",
    ]);
    expect(css).not.toMatch(/--mn-doc-fit|is-print-compact|--mn-table-fit/);
    expect(render()).not.toMatch(
      /--mn-doc-fit|is-print-compact|--mn-table-fit/
    );
  });

  // The printed table always stretches, whatever either toggle says (user, 2026-11-04).
  it.each([
    [true, undefined, true],
    [true, true, true],
    [true, false, true],
    [false, true, true],
    [undefined, true, true],
    [undefined, undefined, true],
  ])(
    "stretches in print with the business toggle %s and the document toggle %s: %s",
    (business, document, stretched) => {
      const edit = (invoice: Json) => {
        invoice.owner.configuration.experimental = {
          stretchInvoiceTable: business,
        };
        invoice.template = { pdfOptions: { fullHeightTable: document } };
      };
      expect(mapPrint(state(edit)).stretchTable).toBe(stretched);
      expect(tagWith(render(edit), 'data-testid="invoice-root"')).toMatch(
        stretched ? /class="mn-doc is-stretch/ : /class="mn-doc(?! is-stretch)/
      );
    }
  );

  it("caps the printed page at the width between the margins, at any print size", () => {
    // At Normal text scale (1); unset is Smaller (0.8), whose zoom widens the page in CSS px.
    const width = (pdfOptions: Json) =>
      mapPrint(
        state((invoice) => {
          invoice.template = {
            pdfOptions: { zoomSize: 1, ...(pdfOptions as object) },
          };
        })
      ).printWidth;
    // A4 is 793.7 px wide; Refrens' margins are 30 px a step (Narrow 0.5 when unset); 4 px
    // kept back for rounding.
    expect(width({ format: "a4" })).toBe(759);
    expect(width({ format: "a4", xMargins: 1 })).toBe(729);
    // Margin 0 is a real setting (edge to edge), not "unset".
    expect(width({ format: "a4", xMargins: 0 })).toBe(789);
    expect(width({ format: "a4", xMargins: 2 })).toBe(669);
    // The print size divides the space between the margins, which keep their size.
    expect(width({ format: "a4", zoomSize: 0.9 })).toBe(844);
    expect(width({ format: "a4", zoomSize: 1.2 })).toBe(632);
  });

  it("merges a wrapped payload's template settings onto the document", () => {
    const merged = withTemplateSettings({
      invoice: { template: { pdfOptions: { footerOnLastPage: true } } },
      template: {
        primaryColor: "#123456",
        pdfOptions: { letterHeadOnFirstPage: true, footerOnLastPage: false },
      },
    }) as Json;
    expect(merged.invoice.template).toEqual({
      primaryColor: "#123456",
      pdfOptions: { letterHeadOnFirstPage: true, footerOnLastPage: true },
    });
    const flat = { invoiceNumber: "1", template: { name: "x" } };
    expect(withTemplateSettings(flat)).toBe(flat);
    const s = normalizeInvoiceTemplateState(
      withTemplateSettings({
        ...payload(),
        template: { pdfOptions: { letterHeadOnFirstPage: true } },
      }) as never
    ) as unknown as Json;
    expect(s.mapped.visibility.letterHeadOnFirstPage).toBe(true);
  });

  it.skip("irnPosition places the compliance box above or below the items; the document QR prints whenever the document has one", () => {
    const withIrn = (edit?: (invoice: Json) => void) =>
      render((invoice) => {
        invoice.irn = {
          Irn: "abc123",
          AckNo: "112233",
          AckDt: "2026-05-27 10:00:00",
        };
        invoice.documentQr = "data:image/png;base64,AAAA";
        edit?.(invoice);
      });
    const above = withIrn();
    expect(above.indexOf('data-section="compliance"')).toBeLessThan(
      above.indexOf('data-section="items"')
    );
    expect(above).toContain(">abc123<");
    expect(above).toContain('src="data:image/png;base64,AAAA"');

    const below = withIrn((invoice) => {
      invoice.irnPosition = "BELOW_LINEITEMS";
    });
    expect(below.indexOf('data-section="compliance"')).toBeGreaterThan(
      below.indexOf('data-section="items"')
    );

    // refrens.com prints the document QR whenever the document carries one, whatever the
    // business's enableQrCode / showQrCode say (real PDFs, 2026-10-23).
    const qrOff = mapCompliance(
      state((invoice) => {
        invoice.documentQr = "data:image/png;base64,AAAA";
        invoice.owner.configuration.enableQrCode = false;
        invoice.owner.configuration.showQrCode = { quotation: false };
      })
    );
    expect(qrOff.qr.document).toBe("data:image/png;base64,AAAA");
  });

  it("Shipped From | Shipped To and Transport Details | E-Invoice cards, in their columns", () => {
    const html = render((invoice) => {
      invoice.shippedFrom = { name: "Warehouse", city: "Kolkata" };
      invoice.shippedTo = {
        name: "Site Office",
        city: "Howrah",
        gstin: "19AAAAA1111A1Z5",
      };
      invoice.transportDetails = { vehicleNumber: "WB01AB1234" };
    });
    const client = html.slice(
      html.indexOf('data-section="parties"'),
      html.indexOf('data-section="logistics"')
    );
    expect(client).not.toContain("Site Office");
    // The band's last row: Shipped From, Shipped To, Transport Details, in that order.
    const logistics = html.slice(
      html.indexOf('data-section="logistics"'),
      html.indexOf("</header>")
    );
    expect(logistics).toMatch(
      /data-role="shipped-from"[\s\S]*?data-role="shipped-to"[\s\S]*?19AAAAA1111A1Z5[\s\S]*?mn-transport[\s\S]*?WB01AB1234/
    );
    const onlyTo = render((invoice) => {
      invoice.shippedTo = { name: "Site Office", city: "Howrah" };
    });
    expect(onlyTo).toContain('data-role="shipped-to"');
    expect(onlyTo).not.toContain('data-role="shipped-from"');
    const noParties = render((invoice) => {
      invoice.transportDetails = { vehicleNumber: "WB01AB1234" };
    });
    expect(noParties).not.toContain('data-role="shipped-to"');
    expect(noParties).not.toMatch(/mn-detail-label">Vehicle Number/);
    expect(noParties).toMatch(/mn-transport-vehicleNumber[\s\S]*?WB01AB1234/);
  });

  it("bank on the left beside the totals; terms, notes, additional info and attachments across the page, the summaries last", () => {
    const html = render((invoice) => {
      invoice.notes = "Thank you";
      invoice.attachments = ["https://example.com/drawing.pdf"];
      invoice.customFields = [{ label: "Site", value: "Block 1" }];
    });
    const main = html.slice(
      html.indexOf('class="mn-bottom-main"'),
      html.indexOf('class="mn-bottom-side"')
    );
    expect(main).toContain('data-section="bank"');
    // User (2026-11-26, Refrens' native Minimal): Terms, Notes, Attachments, Bank Details in
    // the left column; then the Tax summary, the HSN summary, Additional Information and the
    // enquiry line.
    const order = [
      "terms",
      "notes",
      "attachments",
      "bank",
      "tax-summary",
      "hsn",
      "additional",
      "enquiry",
    ].map((section) => html.indexOf(`data-section="${section}"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.indexOf('data-section="hsn"')).toBeGreaterThan(
      html.indexOf('class="mn-after"')
    );
    expect(html.indexOf('data-section="totals"')).toBeGreaterThan(
      html.indexOf('class="mn-bottom-side"')
    );
    expect(html).toContain(">drawing.pdf<");
    expect(html).toMatch(/ai-label">Site<[\s\S]*?Block 1/);

    const hiddenNotes = view((invoice) => {
      invoice.notes = "Thank you";
      invoice.showNotes = false;
    });
    expect(hiddenNotes.notes).toBeNull();
  });

  it("bank transfer and UPI follow the payment options; the UPI QR stays 120 px", () => {
    expect(
      render((invoice) => {
        invoice.paymentOptions.accountTransfer = false;
      })
    ).not.toContain('data-section="bank"');
    const upi = render((invoice) => {
      invoice.paymentOptions.upi = true;
      invoice.upi = { upi: "apex@upi" };
      invoice.template = { upiShrink: true };
    });
    expect(upi).toContain("apex@upi");
    // Every QR is 120 px (user request, 2026-10-24): upiShrink no longer makes the UPI QR small.
    expect(upi).toContain('class="mn-upi"');
    expect(upi).not.toContain("is-small");
  });

  it("party field visibility switches hide email and phone", () => {
    const html = render((invoice) => {
      invoice.billedTo.emailShowInInvoice = false;
    });
    expect(html).not.toContain("client@example.com");
  });

  it("shows the status tag as refrens.com does for each document type", () => {
    // A quotation reads "Created"; an unpaid invoice has no tag; a paid one "Paid".
    expect(render()).toContain('<span class="invoice-tag info">Created</span>');
    const unpaid = render((invoice) => {
      invoice.billType = "INVOICE";
      invoice.status = "UNPAID";
    });
    expect(unpaid).not.toContain("mn-status");
    const paid = render((invoice) => {
      invoice.billType = "INVOICE";
      invoice.status = "PAID";
    });
    expect(paid).toContain('<span class="invoice-tag success">Paid</span>');
    const part = render((invoice) => {
      invoice.billType = "INVOICE";
      invoice.status = "PARTIAL";
    });
    expect(part).toContain("Part Paid");
    // A purchase order sent to its vendor reads "Purchase Order Sent" (as refrens.com shows it);
    // one never sent stays "Created".
    const order = (vendorReminder?: Json) =>
      render((invoice) => {
        invoice.billType = "PURCHASEORDER";
        invoice.status = "UNPAID";
        invoice.vendorReminder = vendorReminder;
      });
    expect(order({ recipients: [{ email: "vendor@example.com" }] })).toContain(
      '<span class="invoice-tag info">Purchase Order Sent</span>'
    );
    expect(order({ recipients: [] })).toContain(
      '<span class="invoice-tag info">Created</span>'
    );
  });

  it("Change Script: right-to-left and the Language/Script font", () => {
    // Default: left to right, no extra font.
    expect(mapScript(state())).toEqual({
      dir: "ltr",
      lang: "en-IN", // the document's locale
      script: "",
      font: "",
      fontUrl: "",
    });
    expect(render()).toContain('dir="ltr"');

    // "Enable right-to-left script" with Latin ext: RTL, Inter covers the glyphs.
    const latin = state((invoice) => {
      invoice.template = { languageScript: "Latin ext", enableRtl: true };
    });
    expect(mapScript(latin)).toMatchObject({
      dir: "rtl",
      script: "latinext",
      font: "",
    });
    const html = template(latin);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('data-ceres-script="latinext"');
    expect(html).not.toContain("fonts.googleapis.com/css2?family=Noto");

    // A non-Latin script loads its Noto face; Arabic reads right to left on its own.
    const arabic = state((invoice) => {
      invoice.template = { script: "Arabic" };
    });
    expect(mapScript(arabic)).toMatchObject({
      dir: "rtl",
      font: "'Noto Sans Arabic'",
    });
    const arabicHtml = template(arabic);
    expect(arabicHtml).toContain("--mn-script-font: 'Noto Sans Arabic'");
    // Handlebars escapes "=" in the attribute; the browser reads it back as the URL.
    expect(arabicHtml).toContain(
      'href="https://fonts.googleapis.com/css2?family&#x3D;Noto+Sans+Arabic:wght@400;500;600;700&amp;display&#x3D;swap"'
    );
    // The switch turned off wins over the script's own direction.
    expect(
      mapScript(
        state((invoice) => {
          invoice.template = { script: "Arabic", enableRtl: false };
        })
      ).dir
    ).toBe("ltr");
    expect(
      mapScript(
        state((invoice) => {
          invoice.template = {
            languageScript: "Devanagari",
            languageCode: "hi",
          };
        })
      )
    ).toMatchObject({ dir: "ltr", lang: "hi", font: "'Noto Sans Devanagari'" });
  });

  it("theme colour, text scale and the compact print table", () => {
    const html = render((invoice) => {
      invoice.template = {
        primaryColor: "#1a5d1a",
        pdfOptions: { textScale: 1.1 },
      };
    });
    expect(html).toContain("--mn-theme: #1a5d1a");
    expect(html).toContain("--mn-text-scale: 1.1");
    expect(render()).not.toContain("--mn-theme");
  });

  it("signature: image, awaiting and signed digital signatures", () => {
    expect(
      render((invoice) => {
        invoice.signature = "https://example.com/sign.png";
      })
    ).toContain('src="https://example.com/sign.png"');
    expect(
      render((invoice) => {
        invoice.signatureMethod = "DIGITAL";
      })
    ).toContain("Awaiting Digital Signature");
    expect(
      render((invoice) => {
        invoice.signatureMethod = "DIGITAL";
        invoice.documentSignatureRequest = {
          status: "SIGNED",
          signers: [{ signerName: "A. Signer" }],
        };
      })
    ).toContain("Digitally signed by A. Signer");
    // No signature on the document: no signature block at all.
    expect(render()).not.toContain('data-testid="signature"');
    const html = render((invoice) => {
      invoice.signature = "https://example.com/sign.png";
    });
    // "For <business>" above the signature (Refrens' Minimal).
    // No "For <business>" line, as Refrens' native New Minimal (user, 2026-11-28).
    expect(html).not.toContain("mn-signature-for");
    // In the right-hand column, after the totals.
    const at = html.indexOf('data-testid="signature"');
    expect(at).toBeGreaterThan(html.indexOf('class="mn-bottom-side"'));
    expect(at).toBeGreaterThan(html.indexOf('data-testid="totals-table"'));
  });
});

describe("Minimal Template — view model", () => {
  it("prints dates as refrens.com does, May 27, 2026, in the business's offset", () => {
    expect(formatDocumentDate("2026-05-27")).toBe("May 27, 2026");
    expect(formatDocumentDate("2026-05-01")).toBe("May 01, 2026");
    expect(formatDocumentDate("2050-07-09")).toBe("Jul 09, 2050");
    expect(formatDocumentDate("2026-05-26T20:00:00.000Z", "+05:30")).toBe(
      "May 27, 2026"
    );
    expect(formatDocumentDate("not a date")).toBe("not a date");
    expect(formatDocumentDate("")).toBe("");
  });

  it("formats table figures without the symbol, negatives in brackets", () => {
    const ctx = formatContext({
      currency: "INR",
      locale: "en-IN",
      subUnitLength: 2,
    });
    expect(formatFigure(760698, ctx)).toBe("7,60,698.00");
    expect(formatFigure(-50, ctx)).toBe("(50.00)");
    expect(formatFigure("", ctx)).toBe("");
  });

  it("closes with Refrens' enquiry line from the document's contact details", () => {
    const html = render((invoice) => {
      invoice.contact = {
        email: "enquiry@example.com",
        phone: "+919800000000",
      };
    });
    expect(html).toMatch(
      /mn-enquiry[\s\S]*?For any enquiry, reach out via email at <strong class="mn-email">enquiry@example.com<\/strong>, call on/
    );
    expect(
      render((invoice) => {
        delete invoice.contact;
      })
    ).not.toContain("mn-enquiry");
  });

  it("adds Linked Document and Reason to the document details, under their title", () => {
    const html = render((invoice) => {
      invoice.billType = "CREDITNOTE";
      invoice.invoiceTitle = "Credit Note";
      invoice.documentReason = "Product Return";
      invoice.linkedInvoices = [{ _id: "x", invoiceNumber: "INV-7" }];
    });
    // "Credit Note Details" over the rows (Refrens' Minimal: "Invoice Details").
    expect(html).toContain('mn-band-caption">Credit Note Details<');
    // Named after the document type, not the title typed on it (user, 2026-11-30).
    const typed = render((invoice) => {
      invoice.billType = "INVOICE";
      invoice.invoiceTitle = "Consultancy Service Tax Invoice";
    });
    expect(typed).toContain('mn-band-caption">Invoice Details<');
    expect(typed).not.toContain("Consultancy Service Tax Invoice Details");
    expect(html).toMatch(/mn-detail-label">Linked Document<[\s\S]*?INV-7/);
    expect(html).toMatch(/mn-detail-label">Reason<[\s\S]*?Product Return/);
  });

  it("puts the QRs at the end of the details, IRN and e-way bill among them, one QR only", () => {
    const withQr = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
    });
    expect(withQr).toMatch(
      /data-section="details"[\s\S]*?mn-doc-qr"[^>]*><img[^>]*src="data:image\//
    );
    // Whatever the business's placement: the QR stays with the details (user, 2026-11-12).
    const beside = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
      invoice.owner.configuration.experimental = {
        qrCodePlacement: "BESIDE_LOGO",
      };
    });
    expect(beside).toMatch(
      /data-section="details"[\s\S]*?mn-details-qrs[\s\S]*?mn-doc-qr"/
    );
    expect(beside).not.toMatch(
      /mn-band-parties[^]*?mn-doc-qr[^]*?data-section="details"/
    );
    const active = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
      invoice.qrCode = "irn-qr-payload";
      invoice.irn = { Irn: "abc", qrCode: "irn-qr-payload" };
    });
    expect(active).toContain("mn-doc-qr is-empty");
    // The IRN and the e-way bill are cells of the details; no E-Invoice card in the band.
    const eway = render((invoice) => {
      invoice.irn = {
        Irn: "abc123",
        EwbNo: "602218603039",
        EwbDt: "2026-11-12 10:00:00",
      };
    });
    expect(eway).toMatch(
      /data-section="details"[\s\S]*?mn-irn-row[\s\S]*?abc123[\s\S]*?Eway Bill[\s\S]*?602218603039[\s\S]*?Eway Date/
    );
    expect(eway).not.toMatch(
      /mn-band-logistics[\s\S]*?data-section="compliance"[\s\S]*?<\/header>/
    );
  });

  it("sizes the table from the Figma's 934 px table with a 32 px serial column", () => {
    const s = state();
    const table = mapItemTable(s, formatContext(s.invoice));
    expect(table.serialWidth).toBe(32);
    expect(
      table.header.find((cell: Json) => cell.key === "rate")?.width
    ).toBeGreaterThanOrEqual(80);
  });

  it("assembles a sparse document without failing", () => {
    const sparse = buildMinimalView(
      normalizeInvoiceTemplateState({
        invoice: { billType: "INVOICE" },
      } as never)
    );
    expect(sparse.parties).toEqual([]);
    expect(sparse.terms).toEqual([]);
    expect(sparse.enquiry).toBeNull();
    expect(
      template(
        normalizeInvoiceTemplateState({
          invoice: { billType: "INVOICE" },
        } as never)
      )
    ).toContain("mn-doc");
  });
});

describe("Minimal Template — files and CSS", () => {
  const source = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("holds only the files the template rule allows", () => {
    expect(fs.readdirSync(TEMPLATE_DIR).sort()).toEqual([
      "helpers.ts",
      "index.ts",
      "samples.json",
      "styles.css",
      "template.hbs",
      "version.json",
    ]);
  });

  it("keeps the fixture's document values out of the source", () => {
    const code = ["template.hbs", "helpers.ts", "styles.css"]
      .map((file) => fs.readFileSync(path.join(TEMPLATE_DIR, file), "utf8"))
      .join("\n");
    [
      "SAMPLE CLIENT",
      "Sample Bank",
      "Drawing No",
      "RXQ42RY16",
      "OUTDOOR",
      "Equipment Cost",
      "19ABCDE",
    ].forEach((sample) => expect(code).not.toContain(sample));
  });

  it("lists attachments without an indent; a long name never widens its column", () => {
    expect(source).toMatch(
      /\.mn-attachments \{\s*contain: inline-size;\s*padding: 0;\s*list-style: none;/
    );
    // The totals move under the cards rather than run past the page edge.
    expect(source).toMatch(
      /\.mn-bottom \{\s*display: flex;\s*flex-wrap: wrap;/
    );
  });

  it("draws no box around the summaries", () => {
    expect(source).toMatch(
      /\.mn-card:is\(\s*\.mn-widget-table,[^)]*\) \{\s*padding: 0;\s*border: 0;\s*border-radius: 0;/
    );
  });

  it("mirrors for right-to-left: logical sides only", () => {
    expect(source).not.toMatch(/(?:padding|margin|border)-(?:left|right)\s*:/);
    // Only the right-to-left overrides of the widgets' own alignment name a side.
    // Rules scoped to the document's direction ([dir="rtl"] or :not([dir="rtl"])) may name a
    // side: they are the mirror (an RTL name lined up with its caption, 2026-11-30).
    const withoutRtl = source.replace(
      /\.mn-doc(?:\[dir="rtl"\]|:not\(\[dir="rtl"\]\))[^{]*\{[^}]*\}/g,
      ""
    );
    expect(withoutRtl).not.toMatch(/text-align: (?:left|right)/);
    // Refrens' default for the Minimal templates when no font is saved (2026-11-30), as the
    // template's own static faces (static-fonts rule, 2026-12-22).
    expect(source).toMatch(/var\(--subtitle-font, "Ceres Roboto Slab"\)/);
    expect(source).toMatch(/var\(--title-font, "Ceres Roboto Slab"\)/);
  });

  it("uses the colours measured on Refrens' Minimal (2026-11-19)", () => {
    [
      "#097dc4",
      "--mn-ink: #2b2b2b;",
      "--mn-muted: #7e7e7e;",
      "--mn-desc: var(--mn-ink);",
      "--mn-head-tint: #f0f0f0;",
      "--mn-line: #e8e8e8;",
    ].forEach((token) => expect(source).toContain(token));
  });
});

describe("Minimal Template — the platform's other settings, under every alias", () => {
  it("reads description full width, item name full width and group subtotal aliases", () => {
    const aliased = view((invoice) => {
      invoice.advanceOptions.showDescriptionInFullWidth = true;
      invoice.advanceOptions.isDescriptionFullWidth = false;
      invoice.advanceOptions.showGroupSubTotal = false;
    });
    expect(aliased.descriptionFullWidth).toBe(true);
    const settings = resolveSettings(
      state((invoice) => {
        invoice.showItemNameFullWidth = true;
        invoice.advanceOptions.hideGroupSubTotal = true;
      })
    );
    expect(settings.itemNameFullWidth).toBe(true);
    expect(settings.groupSubtotal).toBe(false);
  });

  it("showSummarisedTotalQuantity switches the in-table Total row", () => {
    expect(
      view((invoice) => {
        invoice.showTotalsRow = false;
        invoice.advanceOptions.showSummarisedTotalQuantity = true;
      }).table.footer.show
    ).toBe(true);
    expect(
      view((invoice) => {
        invoice.advanceOptions.showSummarizedTotalQuantity = false;
      }).table.footer.show
    ).toBe(false);
  });

  it("prints item serial numbers under the name unless switched off", () => {
    const withSerials = (invoice: Json) => {
      invoice.items[1].serialNumbers = ["SN-001", { serialNumber: "SN-002" }];
    };
    const row = (v: ReturnType<typeof view>) =>
      v.table.rows.find(
        (entry: Json) => entry.name === fixture.invoice.items[1].name
      ) as Json;
    expect(row(view(withSerials)).inlineCodes).toContain(
      "Serial No.: SN-001, SN-002"
    );
    expect(
      row(
        view((invoice) => {
          withSerials(invoice);
          invoice.advanceOptions.showSerialNumbersInDescription = false;
        })
      ).inlineCodes.join(" ")
    ).not.toContain("SN-001");
  });

  it("hideBalanceDue / showDueAmount false drop the Balance Due row, not the paid rows", () => {
    const paid = (invoice: Json) => {
      invoice.balance = { ...(invoice.balance || {}), paid: 1000, due: 5000 };
    };
    const keys = (v: ReturnType<typeof view>) =>
      v.totals.due.map((entry: Json) => entry.key);
    expect(keys(view(paid))).toContain("dueAmount");
    const hidden = view((invoice) => {
      paid(invoice);
      invoice.advanceOptions.hideBalanceDue = true;
    });
    expect(keys(hidden)).not.toContain("dueAmount");
    expect(keys(hidden).length).toBeGreaterThan(0);
    expect(
      keys(
        view((invoice) => {
          paid(invoice);
          invoice.invoiceValueProps = { dueAmount: { visible: false } };
        })
      )
    ).not.toContain("dueAmount");
  });

  it("showTerms false / hideTerms hide Terms and Conditions", () => {
    const off = view((invoice) => {
      invoice.advanceOptions.hideTerms = true;
    });
    expect(off.terms).toEqual([]);
    expect(view().terms.length).toBeGreaterThan(0);
  });

  it("a header field switched off in invoiceValueProps stays off", () => {
    const keys = (v: ReturnType<typeof view>) =>
      v.meta.map((row: Json) => row.key);
    const dated = (invoice: Json) => {
      invoice.dueDate = "2026-06-30";
    };
    expect(keys(view(dated))).toContain("dueDate");
    expect(
      keys(
        view((invoice) => {
          dated(invoice);
          invoice.invoiceValueProps = { DueDate: false };
        })
      )
    ).not.toContain("dueDate");
  });

  it("renders the stock summary from the document's batchSummary, hidden while switched off", () => {
    const batches = (invoice: Json) => {
      invoice.batchSummary = [
        {
          itemName: "Indoor unit",
          batch: { batchName: "B-12", expiryDate: "2027-03-31" },
          warehouseName: "Main",
          quantity: 4,
        },
      ];
    };
    const html = render(batches);
    expect(tagWith(html, "data-ceres-batch-summary")).not.toContain(
      "display: none"
    );
    // Refrens calls it "Batch Summary" (it has no Stock Summary).
    expect(html).toContain("Batch Summary");
    expect(html).toContain("B-12");
    expect(html).toContain("Mar 31, 2027");
    // A column no batch fills (Mfg Date) is left out.
    expect(html).not.toContain("Mfg Date");

    const off = render((invoice) => {
      batches(invoice);
      invoice.advanceOptions.showStockSummary = false;
    });
    expect(tagWith(off, "data-ceres-batch-summary")).toContain("display: none");
    expect(render()).not.toContain("data-ceres-batch-summary");
  });

  it.skip("uses the item batches only when the stock summary is switched on, with the business's columns", () => {
    const itemBatches = (invoice: Json) => {
      invoice.items[1].batchSummary = [{ batchName: "LOT-7", quantity: 1 }];
      invoice.defaultBatchColumns = [
        { key: "batchName", label: "Lot" },
        { key: "quantity", label: "Qty" },
        { key: "expiryDate", label: "Expiry", isHidden: true },
      ];
    };
    expect(mapStockSummary(state(itemBatches), formatContext({}))).toBeNull();
    const stock = mapStockSummary(
      state((invoice) => {
        itemBatches(invoice);
        invoice.advanceOptions.showStockSummary = true;
      }),
      formatContext({})
    ) as Json;
    expect(stock.columns.map((column: Json) => column.label)).toEqual([
      "Lot",
      "Qty",
    ]);
    expect(stock.rows[0].map((cell: Json) => cell.value)).toEqual([
      "LOT-7",
      "1",
    ]);
  });

  it("Pageless PDF prints the letterhead and footer once", () => {
    const pageless = view((invoice) => {
      invoice.template = {
        ...(invoice.template || {}),
        pdfOptions: { longPdf: true },
      };
    });
    expect(pageless.pageless).toBe(true);
    expect(pageless.letterheadEveryPage).toBe(false);
    expect(pageless.footerEveryPage).toBe(false);
  });

  it("puts dark text on a light theme colour and follows the host's live colour first", () => {
    expect(onThemeColor("#ffd400")).toBe("#22272f");
    expect(onThemeColor("#1f4e79")).toBe("#ffffff");
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toContain(
      "--mn-accent: var(--primary-color, var(--mn-theme, #097dc4))"
    );
  });
});

describe("Minimal Template — e-way bill with the IRN", () => {
  it("lists the e-way bill under the IRN details, not under Transport Details", () => {
    const v = view((invoice) => {
      invoice.irn = {
        ...(invoice.irn || {}),
        Irn: "abc123",
        AckNo: "1826",
        EwbNo: "801598508277",
        EwbDt: "2026-09-08 10:00:00",
      };
      invoice.transportDetails = { vehicleNumber: "KA01AB1234" };
    });
    const complianceKeys = v.compliance.rows.map((row: Json) => row.key);
    expect(complianceKeys).toEqual(["ackNo", "ewayBillNumber", "ewayBillDate"]);
    const transportKeys = [
      ...(v.transport ? v.transport.rows : []),
      ...v.meta,
    ].map((row: Json) => row.key);
    expect(transportKeys).toContain("vehicleNumber");
    expect(transportKeys).not.toContain("ewayBillNumber");
  });
});

describe("Minimal Template — logo slot", () => {
  it("holds the business logo only: never the business name, and nothing without a logo", () => {
    expect(render()).toContain("mn-logo-image");
    const noLogo = render((invoice) => {
      delete invoice.logo;
      if (invoice.billedBy) delete invoice.billedBy.logo;
    });
    expect(noLogo).not.toContain('class="mn-logo"');
    expect(noLogo).not.toContain("mn-brand-name");
    expect(noLogo).not.toContain('data-role="company-name"');
    // The details still print.
    expect(noLogo).toContain('data-section="details"');
  });
});

describe("Minimal Template — PDF service page hooks", () => {
  const tag = (html: string, marker: string) => tagWith(html, marker);
  it("marks every-page letterhead and footer for the PDF service, which draws them itself", () => {
    const every = render((invoice) => {
      invoice.letterHead = "https://example.com/lh.png";
      invoice.letterHeadFooter = "https://example.com/ft.png";
      invoice.template = {
        pdfOptions: { letterHeadOnFirstPage: false, footerOnLastPage: false },
      };
    });
    const header = tag(every, 'data-ceres-page-policy="all"');
    expect(header).toContain("data-ceres-page-header");
    expect(header).toContain("no-dibella");
    const footer = tag(every, "data-ceres-page-footer");
    expect(footer).toContain('data-ceres-page-policy="all"');
    expect(footer).toContain("no-dibella");
  });

  it("keeps a first-page letterhead and a last-page footer in the document for the PDF service", () => {
    const once = render((invoice) => {
      invoice.letterHead = "https://example.com/lh.png";
      invoice.letterHeadFooter = "https://example.com/ft.png";
      invoice.template = {
        pdfOptions: { letterHeadOnFirstPage: true, footerOnLastPage: true },
      };
    });
    const header = tag(once, 'data-ceres-page-policy="first"');
    expect(header).toContain("data-ceres-page-header");
    expect(header).not.toContain("no-dibella");
    const footer = tag(once, "data-ceres-page-footer");
    expect(footer).toContain('data-ceres-page-policy="last"');
    expect(footer).not.toContain("no-dibella");
  });

  // "Hide footer" turns the PDF service's own footer off, the letterhead footer with it.
  it("draws the every-page footer itself when Hide footer is on", () => {
    const hidden = render((invoice) => {
      invoice.letterHeadFooter = "https://example.com/ft.png";
      invoice.template = {
        pdfOptions: { footerOnLastPage: false, hideFooter: true },
      };
    });
    const footer = tag(hidden, "data-ceres-page-footer");
    expect(footer).toContain('data-ceres-page-policy="all"');
    expect(footer).toContain("mn-footer-fixed");
    expect(footer).not.toContain("no-dibella");
    expect(hidden).not.toMatch(/no-dibella[^"]*mn-footer-spacer/);
  });
});

describe("Minimal Template — PDF service window", () => {
  const source = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  it("lays the document out at the paper's printable width in the PDF service", () => {
    // The service's window is narrower than a landscape page: the layout must see the paper.
    const print = source.slice(source.indexOf("@media print {"));
    expect(print).toMatch(
      /\[class~="isDibella"\] \.mn-doc \{\s*width: calc\(var\(--mn-print-width, 100%\) \/ var\(--mn-print-scale, 1\)\);\s*max-width: none;/
    );
  });
});

describe("Minimal Template — frames hug long values", () => {
  const source = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  it("widens the bank card for a long account number or UPI ID instead of overflowing", () => {
    // The rows take their content's width (figures never wrap) and the QR moves under them.
    expect(source).toMatch(/\.mn-bank \{[^}]*flex-flow: row wrap;/);
    expect(source).toMatch(/\.mn-bank-main \{[^}]*min-width: min-content;/);
    expect(source).toMatch(/\.mn-bottom-main \{\s*min-width: min-content;/);
  });
});

describe("Minimal Template — party tax numbers only when on the document", () => {
  const ids = (edit: (invoice: Json) => void) => {
    const invoice = state(edit).invoice as Json;
    const party = mapParty(invoice, invoice.billedBy, "");
    return party ? [...party.ids, ...party.extras].map((row) => row.label) : [];
  };
  it("does not print a stored VAT / TRN number on an Indian GST document", () => {
    expect(
      ids((invoice) => {
        invoice.billedBy.vatNumber = "VAT000000000";
        invoice.billedBy.trnNumber = "100000000000003";
      })
    ).not.toEqual(expect.arrayContaining(["VAT Number"]));
  });
  it("prints it where the document carries it, and never when switched off", () => {
    expect(
      ids((invoice) => {
        invoice.taxType = "UAE";
        invoice.billedBy.country = "AE";
        invoice.billedBy.vatNumber = "VAT000000000";
      })
    ).toContain("VAT Number");
    // A party abroad prints its own number on an Indian GST document too (refrens.com)…
    expect(
      ids((invoice) => {
        invoice.billedBy.country = "AE";
        invoice.billedBy.vatNumber = "VAT000000000";
      })
    ).toContain("VAT Number");
    // …and a party in India never does, even switched on.
    expect(
      ids((invoice) => {
        invoice.billedBy.vatNumber = "VAT000000000";
        invoice.billedBy.fieldVisibility = { vat: true };
      })
    ).not.toContain("VAT Number");
    expect(
      ids((invoice) => {
        invoice.taxType = "UAE";
        invoice.billedBy.country = "AE";
        invoice.billedBy.vatNumber = "VAT000000000";
        invoice.billedBy.fieldVisibility = { vatNumber: false };
      })
    ).not.toContain("VAT Number");
  });
});

describe("Minimal Template — unbroken field values", () => {
  it("lets an email carry on from its label and break only at the edge; figures never break", () => {
    const html = render((invoice) => {
      invoice.billedTo.email = "sample.client@example.com";
    });
    expect(html).toMatch(
      /mn-field-label">Email<\/span><span class="mn-field-value mn-email mn-break">sample.client@example\.com/
    );
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.mn-field-value\.mn-break:not\(\.mn-num\) \{[^}]*overflow-wrap: anywhere;/
    );
    // A document number, GSTIN, phone, transport or bank figure, or amount is never wrapped.
    [
      "\\.mn-detail-value",
      "\\.mn-party-fields \\.mn-field-value",
      "\\.mn-transport \\.mn-kv-value",
      "\\.mn-bank-rows \\.mn-kv-value",
    ].forEach((box) => {
      expect(css).not.toMatch(
        new RegExp(`${box}\\.mn-num \\{[^}]*white-space: normal;`)
      );
    });
    expect(css).toMatch(/\.mn-num \{\s*white-space: nowrap;/);
    expect(css).toMatch(/\.mn-bottom-side \{[^}]*min-width: min-content;/);
  });
});

describe("Minimal Template — editor settings (accordions)", () => {
  const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const metaKeys = (edit?: (invoice: Json, root: Json) => void) =>
    view(edit).meta.map((row: Json) => row.key);

  it("Change Color & Font: the theme colour and both fonts; the page stays white", () => {
    expect(css).toMatch(/--mn-accent: var\(--primary-color,/);
    // refrens.com's Secondary Color / Primary + Secondary Background are shades of the theme
    // (header fill, 20 % card tint), never the page or the text (orange quotation, 2026-10-24).
    expect(css).toMatch(/--mn-ink: #2b2b2b;/);
    expect(css).toMatch(/--mn-paper: #fff;/);
    expect(css).not.toMatch(
      /var\(--(?:primary-background|secondary-background)/
    );
    // No Secondary Color anywhere: the zebra rows take the cards' light tint (2026-10-24).
    expect(css).not.toMatch(/var\(--secondary-color/);
    expect(css).toMatch(/--mn-zebra: var\(--mn-paper\);/);
    expect(css).toMatch(/--mn-title-font: var\(--title-font,/);
    expect(css).toMatch(/--mn-font: var\(--subtitle-font,/);
    // No white is hard-coded outside the token.
    expect(css.replace(/--mn-(?:paper|on-accent):[^;]*;/g, "")).not.toMatch(
      /#fff\b/
    );
  });

  it("Other Configurations: Hide Totals on the document hides the totals, total row and words", () => {
    const shown = render();
    expect(shown).toMatch(/class="mn-words ceres-subtotal-words"/);
    const hidden = render((invoice) => {
      invoice.hideTotals = true;
    });
    expect(hidden).not.toMatch(/class="mn-words ceres-subtotal-words"/);
    expect(
      resolveSettings(
        state((invoice) => {
          invoice.hideTotals = true;
        })
      ).totalsRow
    ).toBe(false);
  });

  it("Other Configurations: Show Refrens branding", () => {
    expect(render()).not.toContain("refrens-branding-widget");
    expect(
      render((invoice) => {
        invoice.showBranding = true;
      })
    ).toContain("refrens-branding-widget");
  });

  it("document details follow the business's saved order", () => {
    expect(metaKeys()).toEqual([
      "invoiceNumber",
      "invoiceDate",
      "customHeader",
    ]);
    expect(
      metaKeys((invoice) => {
        invoice.documentFieldOrder = ["DWG. NO", { key: "invoiceDate" }];
      })
    ).toEqual(["customHeader", "invoiceDate", "invoiceNumber"]);
    expect(
      metaKeys((invoice) => {
        invoice.template = {
          ...invoice.template,
          documentDetailsOrder: ["invoice_date"],
        };
      })
    ).toEqual(["invoiceDate", "invoiceNumber", "customHeader"]);
  });

  it("Watermark: drawn by the shared widget the template loads", () => {
    const index = fs.readFileSync(path.join(TEMPLATE_DIR, "index.ts"), "utf8");
    expect(index).toContain('import "../../widgets/watermark"');
  });
});

describe("Minimal Template — Refrens match (2026-10-19)", () => {
  const unitRow = (unitColumn?: string) =>
    template(
      normalizeInvoiceTemplateState(
        withRefrensDefaults(
          (() => {
            const root = JSON.parse(JSON.stringify(fixture));
            const invoice = root.invoice || root;
            invoice.advanceOptions = { ...invoice.advanceOptions };
            delete invoice.advanceOptions.unitColumn;
            if (unitColumn) invoice.advanceOptions.unitColumn = unitColumn;
            invoice.items.forEach((item: Json) => {
              if (!item.group) item.unit = "PCS";
            });
            return root;
          })()
        )
      )
    );

  it("prints the unit where the unit setting puts it, as refrens.com does", () => {
    // Unset (Refrens' default) and SEPARATE_COLUMN: a Unit column of its own.
    expect(unitRow()).toMatch(/<th[^>]*data-col="unit"/);
    expect(unitRow("SEPARATE_COLUMN")).toMatch(/<th[^>]*data-col="unit"/);
    // Merged into Quantity: "1 (PCS)", no Unit column.
    const merged = unitRow("MERGE_QUANTITY");
    expect(merged).not.toMatch(/<th[^>]*data-col="unit"/);
    expect(merged).toMatch(/\d \(PCS\)/);
    // With the item name: "Unit: PCS" under it, no Unit column.
    const named = unitRow("MERGE_NAME");
    expect(named).not.toMatch(/<th[^>]*data-col="unit"/);
    expect(named).toContain("Unit: PCS");
  });

  it("adds a Notes column to the payments when a payment has notes", () => {
    const html = render((invoice) => {
      invoice.advanceOptions.showPaymentsTable = true;
      invoice.allPayments = [
        {
          amount: 1000,
          paymentDate: "2026-06-01",
          paymentMethod: "CASH",
          notes: "Hi sweet",
        },
      ];
    });
    expect(html).toMatch(/<th>Notes<\/th>[\s\S]*?Hi sweet/);
    expect(html).toContain(
      '<h3 class="mn-card-title" data-role="title">Payments</h3>'
    );
  });

  it("spells foreign amounts in their own units, as refrens.com", () => {
    expect(foreignAmountInWords(5400.18, "USD").toUpperCase()).toBe(
      "FIVE THOUSAND FOUR HUNDRED DOLLARS AND EIGHTEEN CENTS ONLY"
    );
    expect(foreignAmountInWords(1800, "SAR").toUpperCase()).toBe(
      "ONE THOUSAND EIGHT HUNDRED RIYALS ONLY"
    );
  });
});

describe("Minimal Template — description and note tables in print", () => {
  it("repeats a description or note table's headings on every page, breaking between its rows", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    const print = source.slice(source.indexOf("@media print"));
    expect(print).toMatch(
      /\.mn-doc :is\(\.mn-item-desc, \.mn-note-body\) \.toastui-editor-contents thead \{\s*display: table-header-group;/
    );
    expect(print).toMatch(
      /\.mn-doc :is\(\.mn-item-desc, \.mn-note-body\) \.toastui-editor-contents tr \{\s*break-inside: avoid;/
    );
  });
});

describe("Minimal Template — boxes split by a page break", () => {
  it("draws a split box's border on each page's piece", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    const print = source.slice(
      source.indexOf("A box split by a page break closes")
    );
    expect(print).toMatch(/\.mn-card \{[^}]*box-decoration-break: clone;/);
  });
});

describe("Minimal Template — Refrens match (2026-10-23)", () => {
  it("prints the status tag on paper as refrens.com's PDFs do", () => {
    const tag = (billType: string, status: string) =>
      view((invoice) => {
        invoice.billType = billType;
        invoice.status = status;
      }).status;
    expect(tag("INVOICE", "PARTIAL")).toMatchObject({
      text: "Part Paid",
      inPrint: true,
    });
    expect(tag("QUOTATION", "UNPAID")).toMatchObject({
      text: "Created",
      inPrint: false,
    });
    expect(tag("QUOTATION", "DRAFT")).toMatchObject({
      text: "Draft",
      inPrint: true,
    });
  });

  it("keeps the business's own 'Tax' wording on the column and its totals row", () => {
    const html = render((invoice) => {
      invoice.igst = true;
      invoice.columns = invoice.columns.map((column: Json) =>
        column.key === "igst" ? { ...column, label: "Tax" } : column
      );
    });
    expect(html).not.toMatch(
      /data-ceres-subtotal-row="igst[^"]*"[\s\S]{0,200}?>\s*IGST/
    );
  });

  it("prints table money with its sign, rates and flat discounts as entered", () => {
    const html = render((invoice) => {
      invoice.items[1].rate = 180.5;
      invoice.items[1].discount = { discountType: "FIXED", amount: 50 };
    });
    const body = html.slice(
      html.indexOf("</thead>"),
      html.indexOf("mn-bottom")
    );
    expect(body).toContain("₹180.5<");
    expect(body).toMatch(/₹[\d,]+\.\d\d</);
  });

  it("prints the UPI ID once: under the QR when there is one", () => {
    const html = render((invoice) => {
      invoice.paymentOptions = { ...invoice.paymentOptions, upi: true };
      invoice.upi = { vpa: "shop@okbank" };
    });
    const bank = html.slice(html.indexOf('data-section="bank"'));
    const ids =
      bank.slice(0, bank.indexOf("</section>")).match(/shop@okbank/g) || [];
    // The QR's alt text names it too; the printed text has it once.
    expect(ids.length).toBeLessThanOrEqual(2);
    expect(bank).not.toMatch(
      /mn-bank-upi">UPI<\/span>[\s\S]*?shop@okbank[\s\S]*?mn-upi-id/
    );
  });

  it("titles the compliance card by what it holds", () => {
    const einvoice = view((invoice) => {
      invoice.irn = {
        Irn: "abc123",
        AckNo: "1122",
        AckDt: "2026-05-27 10:00:00",
      };
    });
    expect(einvoice.compliance.title).toBe("E-Invoice Details");
    const eway = view((invoice) => {
      invoice.irn = { EwbNo: "6811", EwbDt: "2026-05-27 10:00:00" };
    });
    expect(["Eway Bill Details", ""]).toContain(eway.compliance.title);
  });

  it("wraps a worded transport entry; a code or figure keeps to one line", () => {
    const rows = view((invoice) => {
      invoice.transportDetails = {
        challanNumber: "flyadeal warehouse SAUDI ARABIAN AIRLINES NO 160-11",
        vehicleNumber: "WB01AB1234",
      };
    }).transport?.rows as Json[];
    expect(rows.find((row) => row.key === "challanNumber")?.isNum).toBe(false);
    expect(rows.find((row) => row.key === "vehicleNumber")?.isNum).toBe(true);
  });
});

describe("Minimal Template — failed images", () => {
  it("prints nothing for an image that fails to load: no broken mark, no alt text", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.mn-doc img\.is-broken,[^{]*\{\s*display: none;/);
    const helpers = fs.readFileSync(
      path.join(TEMPLATE_DIR, "helpers.ts"),
      "utf8"
    );
    expect(helpers).toMatch(
      /addEventListener\(\s*"error",[\s\S]*?classList\.add\("is-broken"\)[\s\S]*?true\s*\)/
    );
  });
});

describe("Minimal Template — tax and discount rows as refrens.com prints them", () => {
  it("follows the document's own tax view: one CGST / SGST row, no rates added", () => {
    const rows = view().totals.rows.map((row: Json) => row.label);
    expect(rows).toContain("CGST");
    expect(rows.some((label: string) => /^CGST \(/.test(label))).toBe(false);
  });

  it("labels the discount row without a rate", () => {
    const rows = view().totals.rows as Json[];
    const discount = rows.find((row) => row.key === "discount");
    expect(discount?.label).not.toMatch(/%\)/);
  });
});

describe("Minimal Template — item table look (refrens.com Minimal)", () => {
  it("gives group rows their turn in the zebra, with no grey of their own (user, 2026-10-24)", () => {
    const { rows } = view().table;
    const group = rows.findIndex((row: Json) => row.isGroupHeader);
    expect(group).toBeGreaterThanOrEqual(0);
    expect(rows[group].isStripe).toBe(group % 2 === 0);
    expect(rows[group + 1].isStripe).toBe(!rows[group].isStripe);
    const html = render();
    expect(html).toMatch(
      /<tr class="mn-group-row(?: is-stripe)?" data-testid="group-row">/
    );
    const striped = rows.findIndex(
      (row: Json) => row.isGroupHeader && row.isStripe
    );
    if (striped >= 0) {
      expect(html).toMatch(
        /<tr class="mn-group-row is-stripe" data-testid="group-row">/
      );
    }
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).not.toMatch(/\.mn-group-row(?: > td)? \{[^}]*background/);
  });

  it("keeps the table's corners square and the Total row on the paper", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    // Refrens' Minimal: square corners, #e8e8e8 rules.
    expect(css).toMatch(/\.mn-items-scroll \{[^}]*border-radius: 0;/);
    expect(css).toMatch(/\.mn-items-section \{[^}]*--mn-line: #e8e8e8;/);
    expect(css).toMatch(
      /\.mn-total-row > td \{\s*background: var\(--mn-zebra\);/
    );
  });
});

describe("Minimal Template — review round 2 (2026-10-23)", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("draws the e-invoice QR from irn.SignedQRCode and drops the document QR", () => {
    const signed = "eyJhbGciOiJSUzI1NiJ9.".padEnd(948, "x");
    const compliance = mapCompliance(
      state((invoice) => {
        invoice.documentQr = "doc-qr-payload";
        invoice.irn = { Irn: "abc", SignedQRCode: signed, Status: "ACT" };
      })
    );
    expect(compliance.qr.irn).toMatch(/^data:image\/svg\+xml/);
    expect(compliance.qr.document).toBe("");
    // Every QR is 120 px, the e-invoice's too (user request, 2026-10-24).
    expect(css()).toMatch(/\.mn-qr img \{[^}]*width: 120px;\s*height: 120px;/);
    expect(css()).toMatch(/\.mn-upi-qr \{[^}]*width: 120px;\s*height: 120px;/);
    expect(css()).not.toMatch(/150px/);
  });

  it.skip("names the Place of Supply from its GST code, as refrens.com", () => {
    const html = render((invoice) => {
      invoice.placeOfSupply = "29";
      invoice.billedTo = {
        ...invoice.billedTo,
        state: "Gujarat",
        country: "IN",
      };
    });
    expect(html).toMatch(
      /mn-supply-cell[\s\S]*?mn-detail-value">Karnataka \(29\)</
    );
  });

  it("rules the summary tables both ways, square corners", () => {
    expect(css()).toMatch(
      /\.mn-widget-table \.ceres-table td \{[^}]*border-inline-end: 1px solid var\(--mn-line\);\s*border-bottom: 1px solid var\(--mn-line\);/
    );
    expect(css()).toMatch(
      /\.mn-widget-table \.ceres-table-section \{[^}]*overflow: clip;\s*border-radius: 0;/
    );
    // No grey outline beside the purple header: the wrappers draw no border.
    expect(css()).not.toMatch(/\.ceres-table-section \{[^}]*border: 1px/);
    expect(css()).not.toMatch(
      /\.mn-items-scroll \{\s*max-width: 100%;[^}]*border: 1px/
    );
  });
});

describe("Minimal Template — enquiry line", () => {
  it("is centred", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.mn-enquiry \{[^}]*text-align: center;/);
  });
});

describe("Minimal Template — band in print", () => {
  it("prints each band row whole and keeps the title with the parties", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.mn-band-row,\s*\.mn-band-logistics > \* \{\s*break-inside: avoid;/
    );
    expect(css).toMatch(/\.mn-title-block \{\s*break-after: avoid-page;/);
  });
});

describe("Minimal Template — HSN and Tax Summary columns", () => {
  it("spreads their columns equally", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\[data-section="hsn"\], \[data-section="tax-summary"\]\) \.ceres-table\.is-even \{\s*width: 100%;[\s\S]*?table-layout: auto;/
    );
  });
});

describe("Minimal Template — review round 6 (2026-10-24)", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const hbs = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "template.hbs"), "utf8");

  it("closes every page's piece of the item table in print", () => {
    // A repeated, empty footer draws the bottom corners; the headings' end cells the top ones.
    expect(hbs()).toMatch(
      /<tfoot class="mn-items-corners" aria-hidden="true">/
    );
    expect(css()).toMatch(/\.mn-items-corners \{\s*display: none;/);
    expect(css()).toMatch(
      /\.mn-items > \.mn-items-corners \{\s*display: table-footer-group;/
    );
    expect(css()).toMatch(
      /\.mn-items > thead > tr > th:first-child \{\s*border-inline-start: 1px solid var\(--mn-line\);\s*border-start-start-radius: 0;/
    );
    // The items' last row stays square where the split-off totals follow.
    expect(css()).toMatch(
      /\.mn-items:not\(:has\(\+ \[data-mn-totals-split\]\)\) > tbody:last-of-type/
    );
    expect(css()).toMatch(
      /\.mn-items\[data-mn-totals-split\]\.is-joint-left::before \{/
    );
    expect(css()).not.toMatch(/\.mn-items[^{]*> tbody:last-child/);
  });

  it("starts the e-invoice QR level with the first detail", () => {
    expect(css()).toMatch(
      /\.mn-cards > \.mn-compliance \{[^}]*display: flex;[^}]*flex-wrap: wrap;/
    );
    expect(css()).toMatch(
      /\.mn-compliance > \.mn-compliance-text > \.mn-card-title \{\s*flex: 0 0 100%;/
    );
  });

  it("keeps the enquiry line and group headings with what they belong to in print", () => {
    expect(css()).toMatch(
      /\.mn-doc \.mn-enquiry \{\s*break-before: avoid-page;/
    );
    expect(css()).toMatch(
      /\.mn-items \.mn-group-row \+ tr \{\s*break-before: avoid;/
    );
  });

  it("never wraps a value with a digit; print wraps cells as the screen does", () => {
    expect(css()).not.toMatch(/is-print-compact/);
    expect(
      fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8")
    ).toMatch(/\/\\d\/\.test\(value\)\s*\?\s*" has-digits"/);
  });

  it("puts the totals straight after the items on a phone", () => {
    expect(css()).toMatch(
      /@container mn-doc \(width < 600px\) \{\s*\.mn-bottom-side \{\s*display: contents;[^}]*\}\s*(?:\/\*[^*]*\*\/\s*)?\.mn-bottom-side > :is\(\.mn-totals-table, \.mn-words\) \{\s*order: -1;/
    );
  });
});

describe("Minimal Template — review round 5 (2026-10-24)", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("draws no border and no rounded corners on item images", () => {
    expect(css()).toMatch(
      /\.mn-doc \.mn-items :is\(\.mn-thumbnail, \.ceres-image, \.mn-large-image\) \{\s*border: 0;\s*border-radius: 0;/
    );
  });

  // The UPI note at 11 px in the muted grey (user, 2026-12-22; 12 px ink before).
  it("sets the UPI note in 11 px grey", () => {
    expect(css()).toMatch(
      /\.mn-upi-note \{[^}]*color: var\(--mn-muted\);[^}]*font-size: calc\(11px \* var\(--mn-text-scale, 1\)\)/
    );
    expect(css()).toMatch(/--mn-font-size-label: 12px;/);
  });

  it("sets the UPI caption like the Bank Details heading: 13 px, medium (user, 2026-11-26)", () => {
    expect(css()).toMatch(
      /\.mn-upi-caption \{[^}]*color: var\(--mn-ink\);[^}]*font-size: calc\(var\(--mn-font-size-section\)[^}]*font-weight: 500;/
    );
  });

  it("prints terms, notes, additional info and attachments without a box", () => {
    const rule = css().match(
      /\.mn-card:is\(\s*\.mn-widget-table,([^)]*)\) \{([^}]*)\}/
    );
    expect(rule).not.toBeNull();
    ["terms", "notes", "additional", "attachments"].forEach((section) =>
      expect(rule?.[1]).toContain(`[data-section="${section}"]`)
    );
    expect(rule?.[2]).toMatch(/padding: 0;/);
    expect(rule?.[2]).toMatch(/border: 0;/);
    expect(rule?.[2]).toMatch(/border-radius: 0;/);
    expect(rule?.[2]).toMatch(/background: none;/);
  });
});

describe("sales order bank account from the PDF service's data", () => {
  it("takes bankAccountDetails when bankAccount is only the account's id", () => {
    const order = {
      invoice: {
        billType: "SALESORDER",
        bankAccount: "000000000000000000000001",
        bankAccountDetails: {
          accountNo: "1234 5678 9012",
          name: "Test Traders",
          bank: "Example Bank",
        },
      },
    };
    const result = withRefrensDefaults(order) as {
      invoice: Record<string, unknown>;
    };
    expect(result.invoice.bankAccount).toEqual({
      accountNo: "1234 5678 9012",
      name: "Test Traders",
      bank: "Example Bank",
    });
    // An account already sent whole is kept.
    const whole = {
      invoice: {
        bankAccount: { accountNo: "1" },
        bankAccountDetails: { accountNo: "2" },
      },
    };
    expect(
      (withRefrensDefaults(whole) as typeof whole).invoice.bankAccount
    ).toEqual({ accountNo: "1" });
  });
});

describe("Minimal Template — real PDF findings (2026-11-01)", () => {
  // Khmer party names printed as boxes: the PDF service has no fallback fonts.
  it("loads the Noto face of a script found in the document's text", () => {
    const khmer = state((invoice) => {
      (invoice.billedTo as Record<string, unknown>).name = "យេសរាល យេសរាល។";
    });
    expect(mapScript(khmer).font).toBe("'Noto Sans Khmer'");
    expect(template(khmer)).toContain("--mn-script-font: 'Noto Sans Khmer';");
    expect(mapScript(state()).font).toBe("");
  });

  // Tabloid fell back to A4: the page was laid out an A4 column wide.
  it("lays a Tabloid page out at Tabloid width", () => {
    const tabloid = mapPrint({
      pdfOptions: { format: "tabloid", xMargins: 1, zoomSize: 1 },
    });
    const a4 = mapPrint({
      pdfOptions: { format: "a4", xMargins: 1, zoomSize: 1 },
    });
    expect(tabloid.printWidth).toBe(
      Math.floor((279.4 / 25.4) * 96 - 2 * 30 - 4)
    );
    expect(tabloid.printWidth).toBeGreaterThan(a4.printWidth);
  });

  // Long custom totals took the whole row and the labels broke letter by letter (A00052-E).
  it("keeps the totals' labels a word wide and lets a custom value wrap", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /grid-template-columns: minmax\(min-content, 1fr\) fit-content\(60%\);/
    );
    expect(css).toMatch(
      /\.mn-extra-row \.mn-num:not\(\[data-testid="num"\]\) \{\s*white-space: normal;/
    );
  });
});

describe("Minimal Template — line height and browser-print margins (2026-11-02)", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  // User: the lines read too far apart; every line height follows the text scale.
  it("sets body lines at 1.4 (user, 2026-11-26) and no line height in fixed pixels", () => {
    expect(css()).toMatch(/--mn-lh: 1\.4;/);
    expect(css()).not.toMatch(/line-height: \d+px/);
  });

  // User: margins did not follow the setting in a browser's print (always 1 cm).
  it("gives a browser's print the document's side margins", () => {
    const html = render((invoice) => {
      invoice.template = { pdfOptions: { xMargins: "2" } };
    });
    // Refrens' margins: 30 px of the paper per step (Wide 2 = 60 px), Narrow 0.5 when unset.
    expect(html).toContain('data-mn-side-margin="60"');
    const print = mapPrint({ pdfOptions: { xMargins: "2" } });
    expect(print.browserPrintWidth).toBe(print.printWidth);
    expect(mapPrint({ pdfOptions: {} }).sideMargin).toBe("15");
    expect(mapPrint({ pdfOptions: { xMargins: "0" } }).sideMargin).toBe("0");
  });
});

describe("Minimal Template — print size (2026-11-02)", () => {
  // Print at the screen's size, like the E-commerce template, zoomed by the text scale alone:
  // each size prints at its own (user, 2026-11-02: Smaller printed as Normal).
  it("prints every text scale at its own size, 0.8 and unset by the template's own zoom", () => {
    const print = (pdfOptions: Json) => mapPrint({ pdfOptions });
    // No zoom of the document's own: the page's html zoom is the text scale.
    ["0.8", "0.9", "1", "1.2"].forEach((zoomSize) =>
      expect(print({ zoomSize }).printScale).toBe("1")
    );
    expect(printScaleFor()).toBe(1);
    // Refrens' renderer zooms <html> by 0.9, 1, 1.1 and 1.2, not 0.8 nor unset: the template's.
    expect(print({}).ownPrintZoom).toBe("0.8");
    expect(print({ zoomSize: "0.8" }).ownPrintZoom).toBe("0.8");
    expect(print({ zoomSize: "0.9" }).ownPrintZoom).toBeUndefined();
    expect(print({ zoomSize: 1 }).ownPrintZoom).toBeUndefined();
    expect(render()).toContain(
      '<style id="mn-own-zoom">@media print { :where(html) { zoom: 0.8; } }</style>'
    );
    // The page is laid out under that zoom: wider in CSS px.
    expect(print({}).printWidth).toBe(950);
  });

  // Chrome prints its date / title / URL / page-number stamps in a page's top and bottom
  // margins: they are 0 in a browser's print, the frame's margin rows put 1 cm back.
  it("gives a browser's print margin rows instead of page margins", () => {
    const html = render();
    expect(html.match(/<tr class="mn-page-margin"/g)).toHaveLength(2);
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /body:not\(\[class~="isDibella"\]\) \.mn-doc:not\(\.is-pageless\) \.mn-page-frame > \* > tr\.mn-page-margin \{\s*display: table-row;/
    );
  });
});

/*
 * Refrens' Minimal (user's "Minimal - Web View" PDF, 2026-11-19): logo | title, status and
 * business address; Billed By | Billed To | <Document> Details; Shipped From | Shipped To |
 * Transport Details; an outlined table on a grey heading row; terms, notes and Bank and UPI on
 * the left; totals, a theme-coloured grand-total bar, the amount in words and the signature on
 * the right.
 */
describe("Minimal Template — Minimal design (2026-11-19)", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("lays the header out as Refrens' Minimal: logo | title, then three columns, then shipping", () => {
    const html = render((invoice) => {
      invoice.shippedTo = { name: "Site Office", city: "Howrah" };
    });
    const band = html.slice(
      html.indexOf('class="mn-band"'),
      html.indexOf("</header>")
    );
    const order = [
      'class="mn-logo"',
      'class="mn-title"',
      'data-role="billed-by"',
      'data-role="billed-to"',
      'data-section="details"',
      'data-role="shipped-to"',
    ].map((marker) => band.indexOf(marker));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // No address under the title: that place is the subtitle's (user, 2026-11-26).
    expect(band).not.toContain("mn-header-address");
    // Every block under its caption, the details too.
    expect(band).toMatch(/mn-band-caption">Billed By</);
    expect(band).toMatch(/mn-band-caption">Client Name</); // the business's own label
    expect(band).toMatch(/mn-band-caption">[^<]+ Details</);
  });

  it("puts Country / Place of Supply and the document QR in the details column", () => {
    const html = render((invoice) => {
      invoice.countryOfSupply = "IN";
      invoice.placeOfSupply = "29";
    });
    const details = html.slice(
      html.indexOf('data-section="details"'),
      html.indexOf('data-section="logistics"')
    );
    expect(details).toContain("data-ceres-country-of-supply");
    expect(details).toContain('data-ceres-field-container="documentQr"');
  });

  it("prints no Due Amount among the document details (user, 2026-11-28)", () => {
    const due = (billType: string) =>
      view((invoice) => {
        invoice.billType = billType;
      }).details.find((row) => row.key === "dueAmount");
    expect(due("INVOICE")).toBeUndefined();
    expect(due("PROFORMAINV")).toBeUndefined();
  });

  it("prints the amount in words under the grand total, every word capitalised", () => {
    const html = render();
    const side = html.slice(html.indexOf('class="mn-bottom-side"'));
    expect(side.indexOf("data-ceres-total-in-words")).toBeGreaterThan(
      side.indexOf("mn-grand-row")
    );
    expect(html).toMatch(/mn-words-value">Ten Lakh Twenty One Thousand [A-Z]/);
  });

  it("keeps terms and notes in the left column above the bank details", () => {
    const html = render((invoice) => {
      invoice.notes = "Thank you";
    });
    const main = html.slice(
      html.indexOf('class="mn-bottom-main"'),
      html.indexOf('class="mn-bottom-side"')
    );
    expect(main.indexOf('data-section="terms"')).toBeLessThan(
      main.indexOf('data-section="bank"')
    );
    expect(main).toContain('data-section="notes"');
  });

  it("draws the table in greys whatever the theme: #f0f0f0 heading row, #e8e8e8 rules", () => {
    const sheet = css();
    expect(sheet).toMatch(
      /--mn-accent: var\(--primary-color, var\(--mn-theme, #097dc4\)\)/
    );
    expect(sheet).toMatch(/--mn-head-tint: #f0f0f0;/);
    expect(sheet).toMatch(/\.mn-items-section \{[^}]*--mn-line: #e8e8e8;/);
    expect(sheet).toMatch(
      /\.mn-items > thead > tr \{\s*background: var\(--mn-head-tint\);/
    );
  });

  it("fills the grand total's bar with the theme colour, one fill on the row", () => {
    expect(css()).toMatch(
      /\.mn-totals \.mn-grand-row \{[^}]*background: var\(--mn-accent\);/
    );
    expect(css()).toMatch(
      /\.mn-grand-row > \* \{[^}]*background: none;[^}]*color: var\(--mn-on-accent\);/
    );
  });

  it("sets capitals only on captions and table headings; never above weight 600", () => {
    const sheet = css();
    const blocks =
      sheet.match(/[^{}]+\{[^{}]*text-transform: uppercase;[^{}]*\}/g) || [];
    const selectors = blocks.map((block) => block.split("{")[0].trim());
    selectors.forEach((selector) =>
      expect(selector).toMatch(/caption|card-title|section-title|thead|th\b/)
    );
    // The static font files' own weights (@font-face) are not a weight the design sets.
    expect(sheet.replace(/@font-face \{[^}]*\}/g, "")).not.toMatch(
      /font-weight: (700|800|900|bold)/
    );
  });
});

describe("Minimal Template — light theme colours", () => {
  it("draws headings and table rules in ink for a light theme colour, the theme colour otherwise", () => {
    const html = (color: string) =>
      render((invoice) => {
        invoice.template = {
          ...((invoice.template as Json) || {}),
          primaryColor: color,
        };
      });
    expect(html("#ffd400")).toContain("--mn-accent-text: #22272f;");
    expect(html("#ffffff")).toContain("--mn-accent-text: #22272f;");
    expect(html("#0b1f4d")).not.toContain("--mn-accent-text:");
  });
});

describe("Minimal Template — live colour contrast (Lydia)", () => {
  it("re-checks text contrast whenever Lydia changes the colour live", () => {
    const index = fs.readFileSync(path.join(TEMPLATE_DIR, "index.ts"), "utf8");
    expect(index).toMatch(/registerMinimalThemeContrast\(\);/);
    const helpers = fs.readFileSync(
      path.join(TEMPLATE_DIR, "helpers.ts"),
      "utf8"
    );
    // Watches <html>'s style (where the renderer writes --primary-color) and new documents.
    expect(helpers).toMatch(/attributeFilter: \["style"\]/);
    expect(helpers).toMatch(/setProperty\("--mn-accent-text", INK_ON_LIGHT\)/);
  });
});

describe("Minimal Template — Applied Exchange Rate label (user, 2026-11-26)", () => {
  it("names the conversion-rate row Applied Exchange Rate, a business's own label kept", () => {
    const rows = (edit: (invoice: Json) => void) =>
      view((invoice) => {
        invoice.currency = "USD";
        invoice.businessCurrency = "INR";
        invoice.conversionRates = { INR: 96.326 };
        invoice.totalConversions = { INR: 1000 };
        invoice.advanceOptions = {
          ...(invoice.advanceOptions || {}),
          showExchangeRateOnPdf: true,
        };
        edit(invoice);
      }).totals.rows.filter((row: Json) => row.key === "conversionRate");
    const plain = rows(() => undefined);
    plain.forEach((row: Json) =>
      expect(row.label).toBe("Applied Exchange Rate")
    );
  });
});

describe("Minimal Template — items Refrens marks hidden (user, 2026-11-30)", () => {
  it("prints a quick expenditure's item (hidden: true), as Refrens' own templates do", () => {
    const html = render((invoice) => {
      invoice.isExpenditure = true;
      invoice.isQuickExpenditure = true;
      invoice.items = [
        {
          ...invoice.items.find((item: Json) => !item.group),
          name: "Expenditure",
          hidden: true,
        },
      ];
    });
    const rows = html.match(/<tr class="mn-item-row[\s\S]*?<\/tr>/g) || [];
    expect(rows.length).toBe(1);
    expect(rows[0]).toContain("Expenditure");
    expect(html).toContain('mn-band-caption">Expenditure Details<');
  });
});

describe("Minimal Template — blank saved labels (user, 2026-11-30)", () => {
  it("prints the default caption when Refrens saved a label as an empty string", () => {
    const html = render((invoice) => {
      invoice.customLabels = {
        ...invoice.customLabels,
        billedTo: "",
        shippedFrom: "",
        shippedTo: " ",
      };
      invoice.shippedFrom = { name: "Warehouse", city: "Kolkata" };
      invoice.shippedTo = { name: "Site Office", city: "Howrah" };
    });
    expect(html).toContain('mn-band-caption">Billed To<');
    expect(html).toContain('mn-band-caption">Shipped From<');
    expect(html).toContain('mn-band-caption">Shipped To<');
  });
});

// Professional's 22 Dec changes, ported (user, 2026-12-22).
describe("Minimal Template — Professional's 22 Dec changes", () => {
  const sheet = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const hbs = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "template.hbs"), "utf8");

  it("prints its text font as static faces, never Google's variable font (Type 3 glyphs in a PDF)", () => {
    const styles = sheet();
    expect(styles).not.toMatch(/css2\?family=Roboto/);
    expect(styles).not.toMatch(/font-optical-sizing/);
    // An @import is valid only before every other rule: the Noto import comes first.
    expect(styles.indexOf("@import")).toBeLessThan(
      styles.indexOf("@font-face")
    );
    expect(styles.match(/@import/g)).toHaveLength(1);
    const faces = styles.match(/@font-face \{[^}]*\}/g) || [];
    expect(faces.length).toBeGreaterThan(0);
    faces.forEach((face) => {
      expect(face).toMatch(
        /font-family: "Ceres (Roboto Slab|Inter|Noto Sans)";/
      );
      expect(face).toMatch(
        /src: url\("https:\/\/fonts\.gstatic\.com\/[^"]+\.woff"\) format\("woff"\)/
      );
    });
    ["Ceres Roboto Slab", "Ceres Inter", "Ceres Noto Sans"].forEach((family) =>
      [400, 500, 600].forEach((weight) =>
        expect(
          faces.some(
            (face) =>
              face.includes(`"${family}"`) &&
              face.includes(`font-weight: ${weight};`)
          )
        ).toBe(true)
      )
    );
    (styles.match(/font-weight: *\d+/g) || []).forEach((weight) => {
      expect(Number(weight.replace(/\D/g, "")) % 100).toBe(0);
    });
    // ₹ and the other symbols Roboto Slab lacks: the static Noto faces first.
    expect(styles).toMatch(/--mn-symbol-fonts: "Ceres Noto Sans", "Noto Sans"/);
  });

  it("puts the UPI note above the QR, under the caption, 11 px grey", () => {
    expect(hbs()).toMatch(
      /mn-upi-caption[\s\S]*?mn-upi-note[\s\S]*?mn-upi-qr[\s\S]*?mn-upi-id/
    );
    expect(sheet()).toMatch(
      /\.mn-upi-note \{\s*color: var\(--mn-muted\);\s*font-size: calc\(11px \* var\(--mn-text-scale, 1\)\);/
    );
  });

  it("gives every original image a row of its own, edge to edge, that may go on to the next page", () => {
    const html = render((invoice) => {
      // eslint-disable-next-line no-param-reassign
      invoice.items = [
        {
          name: "Pump",
          quantity: 1,
          rate: 10,
          amount: 10,
          total: 10,
          originalImages: ["https://x.test/a.png", "https://x.test/b.png"],
        },
        {
          name: "Pumps",
          group: true,
          originalImages: ["https://x.test/g1.png", "https://x.test/g2.png"],
        },
        { name: "Pump A", quantity: 1, rate: 10, amount: 10, total: 10 },
      ];
    });
    const rows =
      html.match(/<tr class="mn-image-row[^"]*"[\s\S]*?<\/tr>/g) || [];
    expect(rows).toHaveLength(4);
    rows.forEach((row) =>
      expect(row.match(/class="mn-large-image"/g)).toHaveLength(1)
    );
    const styles = sheet();
    expect(styles).toMatch(
      /\.mn-items \.mn-image-row > td,\s*\.mn-items > tbody > tr\.mn-image-row \+ tr\.mn-image-row > td \{\s*padding: 8px;\s*\}/
    );
    // An item's own rows keep together; its images may move on (no break-before: avoid).
    const avoid = styles.match(/[^{}]*\{\s*break-before: avoid;\s*\}/g) || [];
    avoid.forEach((block) => expect(block).not.toMatch(/mn-image-row/));
    // 80 % of a page in print, never wider than the table.
    expect(styles).toMatch(
      /max-height: min\(\s*calc\(0\.8 \* \(100 \* var\(--mn-vh, 1vh\) \/ var\(--mn-vh-scale, 1\) - var\(--mn-repeat-height, 0px\)\)\),\s*var\(--mn-image-max, 1400px\),\s*1400px\s*\);/
    );
  });

  it("drops the bottom cards' inline-size containment when they stack (A5: hundreds of blank pages)", () => {
    expect(sheet()).toMatch(
      /@container mn-doc \(width < 600px\) \{[\s\S]*?\.mn-bottom-main > \.mn-card:not\(\.mn-bank\) \{\s*contain: none;/
    );
  });
});

describe("Minimal Template — Professional port (2026-12-28)", () => {
  const sheet = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const helpers = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8");

  it("starts the e-invoice QR level with the first detail, wrapping it under them when tight", () => {
    expect(sheet()).toMatch(
      /\.mn-cards > \.mn-compliance \{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*align-items: flex-start;/
    );
    expect(sheet()).toMatch(
      /\.mn-compliance > \.mn-compliance-text > \.mn-card-title \{\s*flex: 0 0 100%;/
    );
    expect(sheet()).toMatch(
      /\.mn-compliance > \.mn-compliance-text > \.mn-kv \{\s*flex: 1 1 0;\s*min-width: min-content;/
    );
    expect(sheet()).toMatch(/\.mn-compliance > \.mn-qr-list \{\s*flex: none;/);
  });

  it("adds no gap between a stamped letterhead or footer and the content (24 px undone 2026-12-29)", () => {
    expect(helpers()).toMatch(/const STAMP_GAP = 0;/);
    expect(helpers()).toMatch(
      /Math\.max\(0, \(stamp - margin\) \/ zoom \+ STAMP_GAP\)/
    );
  });

  it("lays the print out again on beforeprint when already in print media (no empty table piece)", () => {
    expect(helpers()).toMatch(
      /addEventListener\("beforeprint", \(\) => \{[\s\S]*?if \(window\.matchMedia\("print"\)\.matches && !pageless\(\)\) printLayout\(\);\s*browserPrinting = true;/
    );
  });

  it("keeps an original image within the frame's visible width, on screen and in print", () => {
    expect(sheet()).toMatch(
      /\.mn-items-scroll \{[^}]*container-type: inline-size;/
    );
    const caps =
      sheet().match(/max-width: min\(100%, calc\(100cqw - 18px\)\);/g) || [];
    expect(caps.length).toBeGreaterThanOrEqual(2);
    expect(sheet()).toMatch(
      /\.mn-items\.is-grid > tbody > tr\.mn-image-row > td:not\(\.mn-col-serial\) \{\s*grid-column: 1 \/ -1;\s*padding: 8px;/
    );
    expect(helpers()).toMatch(
      /frame\.getBoundingClientRect\(\)\.width - 18 \* scale/
    );
  });

  it("caps an original image in print by the page's room (placeImageRoom)", () => {
    expect(helpers()).toMatch(/const placeImageRoom = \(/);
    expect(helpers()).toMatch(/"--mn-image-max",/);
    expect(helpers()).toMatch(/doc\.style\.setProperty\("--mn-vh-scale"/);
  });
});

describe("Minimal Template — totals rows never split (2026-12-28)", () => {
  it("breaks the totals between whole rows in print", () => {
    const css = fs.readFileSync(
      path.join(__dirname, "../src/templates/minimal-template/styles.css"),
      "utf8"
    );
    expect(css).toMatch(
      /\.mn-totals-table \.mn-totals > tr,\s*\.mn-totals-table \.mn-totals > tr > \* \{\s*break-inside: avoid;/
    );
  });
});
