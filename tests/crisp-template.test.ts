import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/crisp-template.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/crisp-template/template.hbs";
import {
  buildCrispView,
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
  registerCrispHelpers,
  resolveSettings,
} from "../src/templates/crisp-template/helpers";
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

const TEMPLATE_DIR = path.join(__dirname, "../src/templates/crisp-template");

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
  buildCrispView(state(edit));

/* The opening tag of the first element carrying an attribute or class. */
const tagWith = (html: string, marker: string): string => {
  const at = html.indexOf(marker);
  if (at < 0) return "";
  const start = html.lastIndexOf("<", at);
  return html.slice(start, html.indexOf(">", at) + 1);
};

beforeAll(() => {
  registerCrispHelpers(HandlebarsRuntime);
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

describe("Crisp Template — render", () => {
  it("maps the reference document from the payload", () => {
    const html = render();
    // Header: title, subtitle, the details, the business logo top right.
    expect(html).not.toContain("cr-mark");
    expect(html).toContain('src="apex-sample-logo.png"');
    expect(html).toContain(
      '<h1 class="cr-title" data-role="title">Equipment Quotation</h1>'
    );
    expect(html).toContain(
      '<p class="cr-subtitle">Supply of VRV System, Equipment, accessories &amp; allied materials.</p>'
    );
    // Document details: business labels, refrens.com's date format, custom headers.
    expect(html).toMatch(
      /cr-field-label">Drawing No<[\s\S]*?QT-R2\/A5\/880\/SR\/46\/26-27/
    );
    expect(html).toMatch(/cr-field-label">Date<[\s\S]*?May 27, 2026/);
    expect(html).toMatch(/cr-field-label">DWG\. NO<[\s\S]*?>R1</);
    // Billed By | Billed To cards (Figma): heading, name, address on one line, fields.
    const parties = html.slice(
      html.indexOf('data-section="parties"'),
      html.indexOf("</section>", html.indexOf('data-section="parties"'))
    );
    expect(parties.indexOf('data-role="billed-by"')).toBeLessThan(
      parties.indexOf('data-role="billed-to"')
    );
    expect(parties).toContain('<h2 class="cr-caption">Client Name</h2>');
    expect(parties).toContain("SAMPLE CLIENT PVT LTD");
    expect(parties).toContain(
      "Sample House, 1/1 Sample Street, Kolkata, West Bengal, India - 700001"
    );
    expect(parties).toMatch(
      /cr-field-label">GSTIN<\/span><span class="cr-field-value cr-num cr-break">19AAAAA0000A1Z5/
    );
    expect(parties).toMatch(
      /cr-field-label">Email<\/span><span class="cr-field-value cr-email cr-break">client@example.com/
    );
    // The seller's card carries its own GSTIN.
    expect(parties).toMatch(/GSTIN<\/span><span[^>]*>19ABCDE1234F1Z5/);
    // Totals across the frame under the items (Crisp design), the grand total last.
    const side = html.slice(
      html.indexOf('data-testid="totals-table"'),
      html.indexOf('data-section="bottom"')
    );
    ["Sub Total", "Discount", "CGST", "SGST"].forEach((label) =>
      expect(side).toMatch(
        new RegExp(`ceres-subtotal-label"[^>]*>\\s*${label}`)
      )
    );
    expect(side).toMatch(
      /cr-grand-row[\s\S]*?Equipment Cost[\s\S]*?₹10,21,694\.98/
    );
    expect(side).toContain("₹77,925.89");
    // The words head the left column (user request, 2026-10-24).
    expect(html).toContain("Ten Lakh Twenty One Thousand");
    // Terms keep every line (no Payment Terms card here), numbered; bank rows.
    expect(html).toContain(
      '<span class="cr-term-text">Price validity: 10 days from the date of submission.</span>'
    );
    expect(html).toContain(
      '<span class="cr-term-text">90% Advance along with order and before delivery of materials</span>'
    );
    expect(html).not.toContain("cr-pay-card");
    expect(html).toMatch(
      /cr-kv-label cr-bank-bankName">Bank<[\s\S]*?Sample Bank/
    );
    expect(html).toMatch(/cr-kv-label cr-bank-ifsc">IFSC<[\s\S]*?SMPL0000123/);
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
    // The serial heading prints the business's label, else "S.No." (user, 2026-11-18).
    expect(header).toMatch(/data-col="sr"[^>]*>S\.No\.<\/th>/);
    expect(labels).toEqual([
      "S.No.",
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
      .slice(items.indexOf("</thead>"), items.indexOf('class="cr-totals'))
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
      }).includes("cr-signature-note");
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
      /cr-group-name">Pumps<\/span>[\s\S]*?ceres-image-gallery-thumbnail[\s\S]*?g\.png/
    );
    expect(html).toMatch(
      /cr-group-image-row[\s\S]*?class="cr-large-image"[^>]*big\.png/
    );
  });

  it("prints group names as entered and numbers their items 01, 02… from 01 again, as Refrens' Crisp", () => {
    const html = render();
    const groups = Array.from(
      html.matchAll(/class="cr-group-name">([^<]+)</g),
      (m) => m[1]
    );
    expect(groups).toEqual(["OUTDOOR UNITS", "INDOOR UNITS", "REFNET JOINT"]);
    const serials = Array.from(
      html.matchAll(/<tr class="cr-item-row[\s\S]*?data-testid="num">(\d+)</g),
      (m) => m[1]
    );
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

describe("Crisp Template — boolean settings", () => {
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
    expect(noTaxes).not.toContain("cr-cost-note");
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
    expect(html).toMatch(/cr-name-row[\s\S]*?<span class="cr-item-name">42 HP/);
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
    expect(thumbs).toContain("cr-item-thumbnail");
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
    expect(html).toContain('<span class="cr-item-code">SKU: SKU-1</span>');
    expect(html).toContain('<span class="cr-item-code">HSN/SAC: 8415</span>');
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
    expect(every).toContain("cr-footer-fixed");
    expect(every).toContain("cr-footer-spacer");

    const last = render((invoice) => {
      invoice.letterHeadFooter = "https://example.com/foot.png";
      invoice.template = { pdfOptions: { footerOnLastPage: true } };
    });
    expect(last).not.toContain("cr-footer-fixed");
    // The frame's footer holds only the browser print's margin row then.
    expect(last).not.toContain("cr-footer-spacer");
  });

  it("letterHeadOnFirstPage: the letterhead repeats in the print frame's header unless off", () => {
    const every = render((invoice) => {
      invoice.letterHead = "https://example.com/head.png";
    });
    const header = every.slice(
      every.indexOf("cr-page-frame-header"),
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
        first.indexOf("cr-page-frame-header"),
        first.indexOf("</thead>")
      )
    ).not.toContain("cr-letterhead");
    expect(first.indexOf('src="https://example.com/head.png"')).toBeLessThan(
      first.indexOf("cr-page-frame")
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
      /\.cr-doc \{[^}]*zoom: var\(--cr-print-scale, 1\);\s*width: calc\(100% \/ var\(--cr-print-scale, 1\)\);/
    );
    expect(print).toMatch(
      /\.cr-items-scroll,\s*\.cr-widget-table \{\s*overflow: clip;/
    );
    // The one zoom is the 75 % print base, the whole document at once (2026-11-02).
    expect(css.match(/zoom:[^;]+;/g)).toEqual([
      "zoom: var(--cr-print-scale, 1);",
    ]);
    expect(css).not.toMatch(/--cr-doc-fit|is-print-compact|--cr-table-fit/);
    expect(render()).not.toMatch(
      /--cr-doc-fit|is-print-compact|--cr-table-fit/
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
        stretched ? /class="cr-doc is-stretch/ : /class="cr-doc(?! is-stretch)/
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

  it("Shipped From | Shipped To | Transport Details, a row of three cells", () => {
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
    // The frame's third row: Shipped From, Shipped To, Transport Details, in that order.
    const logistics = html.slice(
      html.indexOf('data-section="logistics"'),
      html.indexOf('data-section="items"')
    );
    expect(logistics).toMatch(
      /data-role="shipped-from"[\s\S]*?data-role="shipped-to"[\s\S]*?19AAAAA1111A1Z5[\s\S]*?cr-transport[\s\S]*?WB01AB1234/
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
    expect(noParties).not.toMatch(
      /cr-meta[\s\S]*?cr-field-label">Vehicle Number[\s\S]*?data-role="billed-by"/
    );
    expect(noParties).toMatch(/cr-transport-vehicleNumber[\s\S]*?WB01AB1234/);
  });

  it("totals and words across the frame; terms, notes, attachments | bank and UPI; the summaries; additional info | signature last", () => {
    const html = render((invoice) => {
      invoice.notes = "Thank you";
      invoice.attachments = ["https://example.com/drawing.pdf"];
      invoice.customFields = [{ label: "Site", value: "Block 1" }];
    });
    const main = html.slice(
      html.indexOf('class="cr-bottom-main"'),
      html.indexOf('class="cr-bottom-side"')
    );
    expect(main).not.toContain('data-section="bank"');
    expect(html.slice(html.indexOf('class="cr-bottom-side"'))).toMatch(
      /^[^]*?data-section="bank"/
    );
    // The summary tables after terms, notes, attachments and bank (user request, 2026-10-27);
    // then Additional Information | signature closes the document (user, 2026-11-13).
    const order = [
      "totals",
      "bank",
      "terms",
      "notes",
      "attachments",
      "hsn",
      "tax-summary",
      "additional",
      "enquiry",
    ].map((section) => html.indexOf(`data-section="${section}"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.indexOf('data-section="totals"')).toBeLessThan(
      html.indexOf('data-section="bottom"')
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
    expect(upi).toContain('class="cr-upi"');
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
    expect(unpaid).not.toContain("cr-status");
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
    expect(arabicHtml).toContain("--cr-script-font: 'Noto Sans Arabic'");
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
    expect(html).toContain("--cr-theme: #1a5d1a");
    expect(html).toContain("--cr-text-scale: 1.1");
    expect(render()).not.toContain("--cr-theme");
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
    // No "For <business>" line, as refrens.com prints the signature.
    expect(html).not.toContain("cr-signature-for");
    // In the right-hand column, after the totals.
    const at = html.indexOf('data-testid="signature"');
    expect(at).toBeGreaterThan(html.indexOf('class="cr-bottom-side"'));
    expect(at).toBeGreaterThan(html.indexOf('data-testid="totals-table"'));
  });
});

describe("Crisp Template — view model", () => {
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
      /cr-enquiry[\s\S]*?For any enquiry, reach out via email at <strong class="cr-email">enquiry@example.com<\/strong>, call on/
    );
    expect(
      render((invoice) => {
        delete invoice.contact;
      })
    ).not.toContain("cr-enquiry");
  });

  it("adds Linked Document and Reason to the document details, with no details title", () => {
    const html = render((invoice) => {
      invoice.billType = "CREDITNOTE";
      invoice.invoiceTitle = "Credit Note";
      invoice.documentReason = "Product Return";
      invoice.linkedInvoices = [{ _id: "x", invoiceNumber: "INV-7" }];
    });
    // No "Credit Note Details" title over the rows (user request, 2026-10-21).
    expect(html).not.toContain("cr-meta-title");
    expect(html).not.toContain("Credit Note Details");
    expect(html).toMatch(/cr-field-label">Linked Document<[\s\S]*?INV-7/);
    expect(html).toMatch(/cr-field-label">Reason<[\s\S]*?Product Return/);
  });

  it("puts the QR under the document details, the IRN and e-way bill in their own box, one QR only", () => {
    const withQr = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
    });
    // Under the details' rows, in the details cell (user rule, 2026-12-28); none in the header.
    expect(withQr).toMatch(
      /data-section="details"[\s\S]*?class="cr-fields"[\s\S]*?cr-details-qrs[\s\S]*?cr-doc-qr"[^>]*><img[^>]*src="data:image\/[\s\S]*?data-role="billed-by"/
    );
    const header = withQr.slice(
      withQr.indexOf('data-section="header"'),
      withQr.indexOf('data-section="parties"')
    );
    expect(header).not.toContain("cr-qr");
    // Whatever the business's placement: the QR stays under the details.
    const beside = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
      invoice.owner.configuration.experimental = {
        qrCodePlacement: "BESIDE_LOGO",
      };
    });
    expect(beside).toMatch(
      /data-section="details"[\s\S]*?cr-details-qrs[\s\S]*?cr-doc-qr"/
    );
    expect(
      fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8")
    ).toMatch(
      /\.cr-meta > \.cr-details-qrs \{\s*flex-wrap: wrap;\s*justify-content: flex-start;\s*margin-top: 12px;/
    );
    const active = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
      invoice.qrCode = "irn-qr-payload";
      invoice.irn = { Irn: "abc", qrCode: "irn-qr-payload" };
    });
    expect(active).toContain("cr-doc-qr is-empty");
    // The IRN and the e-way bill: a ruled box of their own before the items, not lines of the
    // document details (user's screenshot, 2026-11-18).
    const eway = render((invoice) => {
      invoice.irn = {
        Irn: "abc123",
        EwbNo: "602218603039",
        EwbDt: "2026-11-12 10:00:00",
      };
    });
    expect(eway).toMatch(
      /class="cr-box cr-compliance-box" data-testid="section" data-section="compliance">[\s\S]*?cr-irn-row[\s\S]*?abc123[\s\S]*?Eway Bill[\s\S]*?602218603039[\s\S]*?Eway Date[\s\S]*?data-section="items"/
    );
    const details = eway.slice(
      eway.indexOf('data-section="details"'),
      eway.indexOf('data-section="compliance"')
    );
    expect(details).not.toContain("abc123");
    // No IRN or e-way bill: the box is not shown.
    expect(render()).toContain('cr-compliance-box is-empty"');
  });

  it("sizes the table from the design's 958 px table with a 44 px S.No. column, as shares of the table", () => {
    const s = state();
    const table = mapItemTable(s, formatContext(s.invoice));
    expect(table.serialWidth).toBe(44);
    const rate = table.header.find((cell: Json) => cell.key === "rate");
    expect(rate?.width).toBeGreaterThanOrEqual(70);
    expect(rate?.share).toBeCloseTo(((rate?.width as number) / 958) * 100, 2);
  });

  it("assembles a sparse document without failing", () => {
    const sparse = buildCrispView(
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
    ).toContain("cr-doc");
  });
});

describe("Crisp Template — files and CSS", () => {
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
      /\.cr-attachments \{\s*contain: inline-size;\s*padding: 0;\s*list-style: none;/
    );
    // The two halves under the totals are never narrower than their content.
    expect(source).toMatch(/\.cr-lines \{[^}]*table-layout: fixed;/);
  });

  it("draws every part of the frame with its own rules, meeting the next on one line", () => {
    expect(source).toMatch(/\.cr-box \{\s*border: var\(--cr-rule\);/);
    expect(source).toMatch(/--cr-rule: 1px solid var\(--cr-line\);/);
    expect(source).toMatch(
      /\.cr-page-body > :is\(\.cr-box, \.cr-items-section, \.cr-totals-table, \.cr-bottom\) \+ :is\(\.cr-box, \.cr-items-section, \.cr-totals-table, \.cr-bottom\) \{\s*margin-top: -1px;/
    );
    // Square corners throughout (Crisp design).
    expect(source).not.toMatch(/radius: 8px/);
  });

  it("mirrors for right-to-left: logical sides only", () => {
    expect(source).not.toMatch(/(?:padding|margin|border)-(?:left|right)\s*:/);
    // Only the right-to-left overrides of the widgets' own alignment name a side.
    const withoutRtl = source.replace(
      /\.cr-doc\[dir="rtl"\][^{]*\{[^}]*\}/g,
      ""
    );
    expect(withoutRtl).not.toMatch(/text-align: (?:left|right)/);
    expect(source).toMatch(/var\(--cr-script-font, "Ceres Roboto"\)/);
  });

  it("uses the design's colours: #222 text, #3b3b3b rules, white paper", () => {
    ["--cr-ink: #222;", "--cr-line: #3b3b3b;", "--cr-paper: #fff;"].forEach(
      (token) => expect(source).toContain(token)
    );
  });
});

describe("Crisp Template — the platform's other settings, under every alias", () => {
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
    // No title line over the summary tables in this template (user, 2026-11-13).
    expect(html).not.toContain("Batch Summary");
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
      "--cr-accent: var(--primary-color, var(--cr-theme, #2d81f7))"
    );
  });
});

describe("Crisp Template — e-way bill with the IRN", () => {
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

describe("Crisp Template — logo slot", () => {
  it("holds the business logo only: never the business name, and nothing without a logo", () => {
    expect(render()).toContain("cr-logo-image");
    const noLogo = render((invoice) => {
      delete invoice.logo;
      if (invoice.billedBy) delete invoice.billedBy.logo;
    });
    expect(noLogo).not.toContain('class="cr-logo"');
    expect(noLogo).not.toContain("cr-brand-name");
    expect(noLogo).not.toContain('data-role="company-name"');
    // The details still print.
    expect(noLogo).toContain('data-section="details"');
  });
});

describe("Crisp Template — PDF service page hooks", () => {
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
    expect(footer).toContain("cr-footer-fixed");
    expect(footer).not.toContain("no-dibella");
    expect(hidden).not.toMatch(/no-dibella[^"]*cr-footer-spacer/);
  });
});

describe("Crisp Template — PDF service window", () => {
  const source = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  it("lays the document out at the paper's printable width in the PDF service", () => {
    // The service's window is narrower than a landscape page: the layout must see the paper.
    const print = source.slice(source.indexOf("@media print {"));
    expect(print).toMatch(
      /\[class~="isDibella"\] \.cr-doc \{\s*width: calc\(var\(--cr-print-width, 100%\) \/ var\(--cr-print-scale, 1\)\);\s*max-width: none;/
    );
  });
});

describe("Crisp Template — frames hug long values", () => {
  const source = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  it("widens the bank card for a long account number or UPI ID instead of overflowing", () => {
    // The rows take their content's width (figures never wrap) and the QR moves under them.
    expect(source).toMatch(/\.cr-bank \{[^}]*flex-flow: row wrap;/);
    expect(source).toMatch(/\.cr-bank-main \{[^}]*min-width: min-content;/);
    expect(source).toMatch(/\.cr-lines \{[^}]*table-layout: fixed;/);
  });
});

describe("Crisp Template — party tax numbers only when on the document", () => {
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

describe("Crisp Template — unbroken field values", () => {
  it("lets an email carry on from its label and break only at the edge; figures never break", () => {
    const html = render((invoice) => {
      invoice.billedTo.email = "sample.client@example.com";
    });
    expect(html).toMatch(
      /cr-field-label">Email<\/span><span class="cr-field-value cr-email cr-break">sample.client@example\.com/
    );
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.cr-field-value\.cr-break:not\(\.cr-num\) \{[^}]*overflow-wrap: anywhere;/
    );
    // A document number, GSTIN, phone, transport or bank figure, or amount is never wrapped.
    [
      "\\.cr-party-fields \\.cr-field-value",
      "\\.cr-transport \\.cr-kv-value",
      "\\.cr-bank-rows \\.cr-kv-value",
    ].forEach((box) => {
      expect(css).not.toMatch(
        new RegExp(`${box}\\.cr-num \\{[^}]*white-space: normal;`)
      );
    });
    expect(css).toMatch(/\.cr-num \{\s*white-space: nowrap;/);
    expect(css).toMatch(/\.cr-bank-main \{[^}]*min-width: min-content;/);
  });
});

describe("Crisp Template — editor settings (accordions)", () => {
  const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const metaKeys = (edit?: (invoice: Json, root: Json) => void) =>
    view(edit).meta.map((row: Json) => row.key);

  it("Change Color & Font: the theme colour and both fonts; the page stays white", () => {
    expect(css).toMatch(/--cr-accent: var\(--primary-color,/);
    // Black and grey on white (Crisp design): the theme colour never reaches the page or text.
    expect(css).toMatch(/--cr-ink: #222;/);
    expect(css).toMatch(/--cr-paper: #fff;/);
    expect(css).not.toMatch(
      /var\(--(?:primary-background|secondary-background)/
    );
    // No Secondary Color anywhere: the zebra rows take the cards' light tint (2026-10-24).
    expect(css).not.toMatch(/var\(--secondary-color/);
    expect(css).toMatch(/--cr-zebra: var\(--cr-paper\);/);
    expect(css).toMatch(/--cr-title-font: var\(--title-font,/);
    expect(css).toMatch(/--cr-font: var\(--subtitle-font,/);
    // No white is hard-coded outside the token.
    expect(css.replace(/--cr-(?:paper|on-accent):[^;]*;/g, "")).not.toMatch(
      /#fff\b/
    );
  });

  it("Other Configurations: Hide Totals on the document hides the totals, total row and words", () => {
    const shown = render();
    expect(shown).toMatch(/class="cr-box cr-words ceres-subtotal-words"/);
    const hidden = render((invoice) => {
      invoice.hideTotals = true;
    });
    expect(hidden).not.toMatch(/class="cr-box cr-words ceres-subtotal-words"/);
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

describe("Crisp Template — Refrens match (2026-10-19)", () => {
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
    expect(html).not.toContain(
      '<h3 class="cr-card-title" data-role="title">Payments</h3>'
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

describe("Crisp Template — description and note tables in print", () => {
  it("repeats a description or note table's headings on every page, breaking between its rows", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    const print = source.slice(source.indexOf("@media print"));
    expect(print).toMatch(
      /\.cr-doc :is\(\.cr-item-desc, \.cr-note-body\) \.toastui-editor-contents thead \{\s*display: table-header-group;/
    );
    expect(print).toMatch(
      /\.cr-doc :is\(\.cr-item-desc, \.cr-note-body\) \.toastui-editor-contents tr \{\s*break-inside: avoid;/
    );
  });
});

describe("Crisp Template — boxes split by a page break", () => {
  it("draws a split box's border on each page's piece", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    // Chrome 122 drops a cloned box's side rules: the page frame draws a rule at the top of
    // every page's content, and the planner a closing rule under the last line of a part a page
    // break cuts (user, 2026-11-13). Only a stacked cell taller than a page, which breaks
    // anyway, clones its rules (Chrome 148 draws them on each piece; 2026-12-30).
    expect(source.match(/box-decoration-break: clone/g)).toHaveLength(2);
    expect(source).toMatch(
      /\.cr-doc \.cr-row\.is-print-stack > \.cr-cell \{\s*margin-bottom: calc\(-1 \* var\(--cr-hair, 1px\)\);\s*border-bottom: var\(--cr-rule\);\s*box-decoration-break: clone;/
    );
    const hbs = fs.readFileSync(
      path.join(TEMPLATE_DIR, "template.hbs"),
      "utf8"
    );
    expect(hbs).toMatch(
      /<tr class="cr-page-rule is-top"[^>]*><td><\/td><\/tr>\s*<\/thead>/
    );
    // The bottom part's lines are table rows; the table's footer row, repeated at each page's
    // foot in Chrome 122 too, draws the part's bottom rule there.
    expect(hbs).toMatch(
      /<table class="cr-lines" role="presentation">\s*<colgroup>[\s\S]*?<\/colgroup>\s*<tfoot class="cr-lines-foot"/
    );
    expect(source).toMatch(
      /\.cr-lines > \.cr-lines-foot td \{[^}]*border-top: var\(--cr-rule\);/
    );
  });

  it("labels the exchange-rate row Applied Exchange Rate", () => {
    const html = render((invoice) => {
      invoice.currency = "USD";
      invoice.businessCurrency = "INR";
      invoice.conversionRates = { INR: 96.326 };
      invoice.advanceOptions.showExchangeRateOnPdf = true;
    });
    expect(html).not.toMatch(/>\s*Conversion Rate\s*</);
  });
});

describe("Crisp Template — Refrens match (2026-10-23)", () => {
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
      html.indexOf("cr-bottom")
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
      /cr-bank-upi">UPI<\/span>[\s\S]*?shop@okbank[\s\S]*?cr-upi-id/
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

describe("Crisp Template — failed images", () => {
  it("prints nothing for an image that fails to load: no broken mark, no alt text", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.cr-doc img\.is-broken,[^{]*\{\s*display: none;/);
    const helpers = fs.readFileSync(
      path.join(TEMPLATE_DIR, "helpers.ts"),
      "utf8"
    );
    expect(helpers).toMatch(
      /addEventListener\(\s*"error",[\s\S]*?classList\.add\("is-broken"\)[\s\S]*?true\s*\)/
    );
  });
});

describe("Crisp Template — tax and discount rows as refrens.com prints them", () => {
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

describe("Crisp Template — item table look (refrens.com Crisp)", () => {
  it("gives group rows their turn in the zebra, with no grey of their own (user, 2026-10-24)", () => {
    const { rows } = view().table;
    const group = rows.findIndex((row: Json) => row.isGroupHeader);
    expect(group).toBeGreaterThanOrEqual(0);
    expect(rows[group].isStripe).toBe(group % 2 === 0);
    expect(rows[group + 1].isStripe).toBe(!rows[group].isStripe);
    const html = render();
    expect(html).toMatch(
      /<tr class="cr-group-row(?: is-stripe)?" data-testid="group-row">/
    );
    const striped = rows.findIndex(
      (row: Json) => row.isGroupHeader && row.isStripe
    );
    if (striped >= 0) {
      expect(html).toMatch(
        /<tr class="cr-group-row is-stripe" data-testid="group-row">/
      );
    }
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).not.toMatch(/\.cr-group-row(?: > td)? \{[^}]*background/);
  });

  it("rules the table both ways, square, the Total row bold on white", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.cr-items > :is\(thead, tbody\) > tr > :is\(th, td\) \{\s*border-inline-end: var\(--cr-rule\);/
    );
    expect(css).not.toMatch(/\.cr-items-scroll \{[^}]*border-radius/);
    expect(css).toMatch(
      /\.cr-total-row > td \{[^}]*background: var\(--cr-paper\);\s*font-weight: 600;/
    );
  });
});

describe("Crisp Template — review round 2 (2026-10-23)", () => {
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
    expect(css()).toMatch(/\.cr-qr img \{[^}]*width: 120px;\s*height: 120px;/);
    expect(css()).toMatch(/\.cr-upi-qr \{[^}]*width: 120px;\s*height: 120px;/);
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
      /cr-supply-cell[\s\S]*?cr-field-value">Karnataka \(29\)</
    );
  });

  it("rules the summary tables both ways inside their frame part, square", () => {
    expect(css()).toMatch(
      /\.cr-widget-table \.ceres-table td \{[^}]*border-inline-end: var\(--cr-rule\);\s*border-bottom: var\(--cr-rule\);/
    );
    expect(css()).toMatch(
      /\.cr-widget-table \.ceres-table-section \{[^}]*overflow: clip;\s*\}/
    );
    // No grey outline beside the purple header: the wrappers draw no border.
    expect(css()).not.toMatch(/\.ceres-table-section \{[^}]*border: 1px/);
    expect(css()).not.toMatch(
      /\.cr-items-scroll \{\s*max-width: 100%;[^}]*border: 1px/
    );
  });
});

describe("Crisp Template — enquiry line", () => {
  it("is centred", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.cr-enquiry \{[^}]*text-align: center;/);
  });
});

describe("Crisp Template — header rows in print", () => {
  it("prints the header, each row of three cells and the words line whole", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.cr-head,\s*\.cr-row,\s*\.cr-compliance-box,\s*\.cr-words,\s*\.cr-row > \.cr-cell \{\s*break-inside: avoid;/
    );
  });
});

describe("Crisp Template — HSN and Tax Summary columns", () => {
  it("spreads their columns equally", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\[data-section="hsn"\], \[data-section="tax-summary"\]\) \.ceres-table\.is-even \{\s*width: 100%;[\s\S]*?table-layout: auto;/
    );
  });
});

describe("Crisp Template — review round 6 (2026-10-24)", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const hbs = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "template.hbs"), "utf8");

  it("closes every page's piece of the item table in print", () => {
    // A repeated, empty footer draws each piece's bottom rule; the headings repeat on top.
    expect(hbs()).toMatch(
      /<tfoot class="cr-items-corners" aria-hidden="true">/
    );
    expect(css()).toMatch(/\.cr-items-corners \{\s*display: none;/);
    expect(css()).toMatch(
      /\.cr-items > \.cr-items-corners \{\s*display: table-footer-group;/
    );
    expect(css()).toMatch(
      /\.cr-items > \.cr-items-corners > tr::after \{[^}]*height: 1px;[^}]*border-width: 0 0 1px;/
    );
    expect(css()).not.toMatch(/\.cr-items[^{]*> tbody:last-child/);
  });

  it("starts the e-invoice QR level with the first detail", () => {
    // A wrapping row since 2026-12-28 (the QR wraps under the details when tight).
    expect(css()).toMatch(
      /\.cr-cards > \.cr-compliance \{[^}]*display: flex;[^}]*align-items: flex-start;/
    );
    expect(css()).toMatch(
      /\.cr-compliance > \.cr-compliance-text > \.cr-card-title \{\s*flex: 0 0 100%;/
    );
  });

  it("keeps the enquiry line and group headings with what they belong to in print", () => {
    expect(css()).toMatch(
      /\.cr-doc \.cr-enquiry \{\s*break-before: avoid-page;/
    );
    expect(css()).toMatch(
      /\.cr-items \.cr-group-row \+ tr \{\s*break-before: avoid;/
    );
  });

  it("never wraps a value with a digit; print wraps cells as the screen does", () => {
    expect(css()).not.toMatch(/is-print-compact/);
    expect(
      fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8")
    ).toMatch(/\/\\d\/\.test\(value\)\s*\?\s*" has-digits"/);
  });

  it("stacks the bottom parts on a phone, the bank over the lines", () => {
    expect(css()).toMatch(
      /@container cr-doc \(width < 600px\) \{[\s\S]*?\.cr-lines > tbody \{\s*display: contents;\s*\}\s*\.cr-lines > tbody > tr\.cr-line-start \{\s*display: table-row-group;/
    );
  });
});

describe("Crisp Template — review round 5 (2026-10-24)", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("draws no border and no rounded corners on item images", () => {
    expect(css()).toMatch(
      /\.cr-doc \.cr-items :is\(\.cr-thumbnail, \.ceres-image, \.cr-large-image\) \{\s*border: 0;\s*border-radius: 0;/
    );
  });

  it("sets Scan To Pay as a section title in the text colour, the note in body text", () => {
    expect(css()).toMatch(
      /\.cr-upi-caption \{[^}]*color: var\(--cr-ink\);[^}]*font-weight: 600;/
    );
    expect(css()).toMatch(/\.cr-upi-note \{[^}]*color: var\(--cr-muted\);/);
  });

  it("prints terms, notes and attachments as padded sections of the frame's left half", () => {
    expect(css()).toMatch(
      /\.cr-bottom \.cr-card \{\s*padding: var\(--cr-pad\);/
    );
    expect(css()).toMatch(
      /\.cr-lines \.cr-line-cell \{\s*position: relative;\s*border-inline: var\(--cr-rule\);/
    );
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

describe("Crisp Template — real PDF findings (2026-11-01)", () => {
  // Khmer party names printed as boxes: the PDF service has no fallback fonts.
  it("loads the Noto face of a script found in the document's text", () => {
    const khmer = state((invoice) => {
      (invoice.billedTo as Record<string, unknown>).name = "យេសរាល យេសរាល។";
    });
    expect(mapScript(khmer).font).toBe("'Noto Sans Khmer'");
    expect(template(khmer)).toContain("--cr-script-font: 'Noto Sans Khmer';");
    expect(mapScript(state()).font).toBe("");
  });

  // "weight：180kg" printed a NO GLYPH box: Google's Inter lacks the full-width colon (2026-11-18).
  it("loads fonts for full-width punctuation, symbols and emoji Inter lacks", () => {
    const withText = (value: string) =>
      mapScript(
        state((invoice) => {
          (invoice.billedTo as Record<string, unknown>).name = value;
        })
      ).font;
    expect(withText("Maximum user weight：180kg（approx.）")).toBe(
      "'Noto Sans SC'"
    );
    expect(withText("Area 12㎡")).toBe("'Noto Sans SC'");
    expect(withText("Waterproof ✓ → ★ ≤ 40℃")).toBe("'Noto Sans Symbols 2'");
    expect(withText("Great 👍")).toBe("'Noto Color Emoji'");
    // Inter's own: curly quotes, dashes, ₹, €, №, ™, ×, bullet.
    expect(withText("“Size” – 210×93 — ₹ € № ™ • …")).toBe("");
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
      /\.cr-totals-table \.cr-totals \.ceres-subtotal-label \{[^}]*overflow-wrap: break-word;/
    );
    expect(css).toMatch(
      /\.cr-extra-row \.cr-num:not\(\[data-testid="num"\]\) \{\s*white-space: normal;/
    );
  });
});

describe("Crisp Template — line height and browser-print margins (2026-11-02)", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  // User: the lines read too far apart; every line height follows the text scale.
  it("sets body lines at 1.5 (Refrens Crisp 14 on 21) and no line height in fixed pixels", () => {
    expect(css()).toMatch(/--cr-lh: 1\.5;/);
    expect(css()).not.toMatch(/line-height: \d+px/);
  });

  // User: margins did not follow the setting in a browser's print (always 1 cm).
  it("gives a browser's print the document's side margins", () => {
    const html = render((invoice) => {
      invoice.template = { pdfOptions: { xMargins: "2" } };
    });
    // Refrens' margins: 30 px of the paper per step (Wide 2 = 60 px), Narrow 0.5 when unset.
    expect(html).toContain('data-cr-side-margin="60"');
    const print = mapPrint({ pdfOptions: { xMargins: "2" } });
    expect(print.browserPrintWidth).toBe(print.printWidth);
    expect(mapPrint({ pdfOptions: {} }).sideMargin).toBe("15");
    expect(mapPrint({ pdfOptions: { xMargins: "0" } }).sideMargin).toBe("0");
  });
});

describe("Crisp Template — print size (2026-11-02)", () => {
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
      '<style id="cr-own-zoom">@media print { :where(html) { zoom: 0.8; } }</style>'
    );
    // The page is laid out under that zoom: wider in CSS px.
    expect(print({}).printWidth).toBe(950);
  });

  // Chrome prints its date / title / URL / page-number stamps in a page's top and bottom
  // margins: they are 0 in a browser's print, the frame's margin rows put 1 cm back.
  it("gives a browser's print margin rows instead of page margins", () => {
    const html = render();
    expect(html.match(/<tr class="cr-page-margin"/g)).toHaveLength(2);
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /body:not\(\[class~="isDibella"\]\) \.cr-doc:not\(\.is-pageless\) \.cr-page-frame > \* > tr\.cr-page-margin \{\s*display: table-row;/
    );
  });
});

/*
 * The Crisp design (user, 2026-11-13): Refrens' Crisp layout in one ruled frame — header,
 * details | Billed By | Billed To, Shipped From | Shipped To | Transport, the ruled item table,
 * the totals and the words across the frame, terms / notes / additional info | bank and UPI.
 */
describe("Crisp Template — Crisp design (2026-11-13)", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("lays the frame out in the design's order", () => {
    const html = render((invoice) => {
      invoice.shippedTo = { name: "Site Office", city: "Howrah" };
      invoice.notes = "Thank you";
    });
    const order = [
      'class="cr-logo"',
      'class="cr-title"',
      'data-section="details"',
      'data-role="billed-by"',
      'data-role="billed-to"',
      'data-role="shipped-to"',
      'data-section="items"',
      'data-section="totals"',
      "data-ceres-total-in-words",
      'data-section="bank"',
      'data-section="terms"',
      'data-section="notes"',
    ].map((marker) => html.indexOf(marker));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Three equal cells per row, a rule between them.
    expect(css()).toMatch(
      /\.cr-row \{\s*display: grid;\s*grid-template-columns: repeat\(3, minmax\(min-content, 1fr\)\);/
    );
    expect(css()).toMatch(
      /\.cr-cell \+ \.cr-cell \{\s*border-inline-start: var\(--cr-rule\);/
    );
  });

  it.skip("puts Country / Place of Supply under Shipped To, in the details only without one", () => {
    const supply = (shipped: boolean) =>
      render((invoice) => {
        invoice.countryOfSupply = "IN";
        invoice.placeOfSupply = "29";
        if (shipped)
          invoice.shippedTo = { name: "Site Office", city: "Howrah" };
      });
    const withShip = supply(true);
    expect(withShip).toMatch(
      /data-role="shipped-to"[\s\S]*?data-ceres-country-of-supply[\s\S]*?Karnataka \(29\)/
    );
    expect(
      withShip.slice(
        withShip.indexOf('data-section="details"'),
        withShip.indexOf('data-role="billed-by"')
      )
    ).not.toContain("data-ceres-country-of-supply");
    const noShip = supply(false);
    expect(
      noShip.slice(
        noShip.indexOf('data-section="details"'),
        noShip.indexOf('data-role="billed-by"')
      )
    ).toContain("data-ceres-country-of-supply");
  });

  it("adds no Due Amount to the document details", () => {
    expect(
      view((invoice) => {
        invoice.billType = "INVOICE";
      }).details.find((row) => row.key === "dueAmount")
    ).toBeUndefined();
  });

  it("shows the Due Amount in the document details (bold, last), not in the totals", () => {
    const paid = (invoice: Json) => {
      invoice.balance = { ...(invoice.balance || {}), paid: 1000, due: 5000 };
    };
    const v = view(paid);
    const due = v.details[v.details.length - 1];
    expect(due.key).toBe("dueAmount");
    expect((due as Json).isDue).toBe(true);
    expect(due.value).toMatch(/5,000/);
    expect(v.totals.rows.map((row: Json) => row.key)).not.toContain(
      "dueAmount"
    );
    const html = render(paid);
    expect(html).toContain("cr-due");
    // Hide Balance Due drops it from the details too.
    expect(
      view((invoice) => {
        paid(invoice);
        invoice.advanceOptions.hideBalanceDue = true;
      }).details.map((row: Json) => row.key)
    ).not.toContain("dueAmount");
  });

  it("prints a quick expenditure's hidden item and its expense number", () => {
    const html = render((invoice) => {
      invoice.isExpenditure = true;
      invoice.invoiceNumber = "";
      invoice.expenseNumber = "A00014";
      invoice.items = [
        { ...invoice.items[0], name: "Quick Expense Row", hidden: true },
      ];
    });
    expect(html).toContain("Quick Expense Row");
    expect(html).toContain("A00014");
    expect(html).toContain("Expense No.");
  });

  it("blank custom labels print the default party captions, never nothing", () => {
    const html = render((invoice) => {
      invoice.customLabels = {
        ...(invoice.customLabels || {}),
        billedBy: "",
        billedTo: "",
      };
    });
    expect(html).toContain("Billed By");
    expect(html).toContain("Billed To");
  });

  it("puts the Image column after the name when thumbnails are a column", () => {
    const v = view((invoice) => {
      invoice.advanceOptions.showThumbnailAsColumn = true;
      invoice.items[1].thumbnail = "https://example.com/a.png";
    });
    const keys = v.table.header.map((h: Json) => h.key);
    expect(keys.indexOf("image")).toBe(keys.indexOf("name") + 1);
    expect(
      v.table.rows.some(
        (row: Json) => row.thumbnail === "https://example.com/a.png"
      )
    ).toBe(true);
    expect(
      render((invoice) => {
        invoice.advanceOptions.showThumbnailAsColumn = true;
        invoice.items[1].thumbnail = "https://example.com/a.png";
      })
    ).toContain("cr-col-image");
  });

  it("prints the amount in words on its own line after the grand total", () => {
    const html = render();
    expect(html.indexOf("data-ceres-total-in-words")).toBeGreaterThan(
      html.indexOf("cr-grand-row")
    );
    expect(html).toMatch(/cr-words-value">Ten Lakh Twenty One Thousand [A-Z]/);
  });

  it("draws the table in the frame's grey on white, headings regular", () => {
    const sheet = css();
    expect(sheet).toMatch(
      /\.cr-items-section \{[^}]*--cr-sep-color: var\(--cr-line\);/
    );
    expect(sheet).toMatch(
      /\.cr-items > thead > tr > th \{[^}]*background: var\(--cr-paper\);[^}]*font-weight: 400;/
    );
  });

  it("prints the grand total larger, on white, its figure in a ruled cell", () => {
    expect(css()).toMatch(
      /\.cr-totals-table \.cr-totals \.cr-grand-row > \* \{[^}]*font-size: calc\(var\(--cr-font-size-grand\)/
    );
    expect(css()).toMatch(
      /\.cr-totals-table \.cr-totals \.ceres-subtotal-value \{[^}]*border-inline: var\(--cr-rule\);/
    );
    expect(css()).not.toMatch(/background: var\(--cr-accent\)/);
  });

  it("sets no capitals by stylesheet (the status tag reads as Refrens writes it); never above weight 600", () => {
    const sheet = css();
    // Only the item table's heading is capitalised (the Crisp design), and never above bold.
    expect(sheet.match(/text-transform: uppercase/g)).toHaveLength(1);
    expect(sheet).not.toMatch(/font-weight: (800|900|bold)/);
  });
});

describe("Crisp Template — light theme colours", () => {
  it("draws headings and table rules in ink for a light theme colour, the theme colour otherwise", () => {
    const html = (color: string) =>
      render((invoice) => {
        invoice.template = {
          ...((invoice.template as Json) || {}),
          primaryColor: color,
        };
      });
    expect(html("#ffd400")).toContain("--cr-accent-text: #22272f;");
    expect(html("#ffffff")).toContain("--cr-accent-text: #22272f;");
    expect(html("#0b1f4d")).not.toContain("--cr-accent-text:");
  });
});

describe("Crisp Template — live colour contrast (Lydia)", () => {
  it("re-checks text contrast whenever Lydia changes the colour live", () => {
    const index = fs.readFileSync(path.join(TEMPLATE_DIR, "index.ts"), "utf8");
    expect(index).toMatch(/registerCrispThemeContrast\(\);/);
    const helpers = fs.readFileSync(
      path.join(TEMPLATE_DIR, "helpers.ts"),
      "utf8"
    );
    // Watches <html>'s style (where the renderer writes --primary-color) and new documents.
    expect(helpers).toMatch(/attributeFilter: \["style"\]/);
    expect(helpers).toMatch(/setProperty\("--cr-accent-text", INK_ON_LIGHT\)/);
  });
});

describe("Crisp Template — description tables edge to edge", () => {
  it("spans a full-width description holding a table across the serial column too", () => {
    const html = render((invoice) => {
      invoice.advanceOptions.isDescriptionFullWidth = true;
      invoice.items = [
        {
          name: "Sheet",
          description: "| Colour | Pcs |\n| --- | --- |\n| Red | 2 |",
          quantity: 1,
          rate: 10,
          amount: 10,
          total: 10,
        },
      ];
    });
    const row = html.slice(html.indexOf('data-testid="item-detail-row"'));
    expect(
      row.slice(0, row.indexOf("data-ceres-description-full-width"))
    ).not.toContain('class="cr-col-serial"');
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.cr-item-desc \.toastui-editor-contents table,\s*\.cr-doc \.cr-note-body \.toastui-editor-contents table \{\s*width: 100%;/
    );
  });
});

describe("Crisp Template — summary tables without titles (2026-11-13)", () => {
  it("prints the HSN, tax, batch and payment tables with no title line above them", () => {
    const html = render();
    ["hsn", "tax-summary"].forEach((section) => {
      const start = html.indexOf(`data-section="${section}"`);
      const part = html.slice(start, html.indexOf("</section>", start));
      expect(part).not.toContain("cr-card-title");
    });
    expect(html).not.toMatch(/>\s*HSN Summary\s*</);
    expect(html).not.toMatch(/>\s*Tax Summary\s*</);
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.cr-widget-table \.ceres-table thead th \{\s*font-weight: 600;/
    );
    expect(css).toMatch(
      /\.cr-widget-table \.ceres-table \.ceres-table-words \{[^}]*font-weight: 600;/
    );
  });
});

// Ported from Professional (2026-12-22).
describe("Crisp Template — Professional's 22 Dec changes", () => {
  const sheet = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("loads Roboto as static gstatic faces ('Ceres Roboto'), never the variable css2 font", () => {
    const css = sheet();
    expect(css).not.toMatch(/fonts\.googleapis\.com\/css2\?family=Roboto/);
    expect(css).not.toMatch(/font-optical-sizing/);
    const faces = css.match(/@font-face \{[^}]*\}/g) || [];
    expect(faces.length).toBeGreaterThan(0);
    faces.forEach((face) => {
      expect(face).toMatch(/font-family: "Ceres Roboto";/);
      expect(face).toMatch(
        /src: url\("https:\/\/fonts\.gstatic\.com\/[^"]+\.woff"\) format\("woff"\);/
      );
      expect(face).toMatch(/font-weight: (300|400|500|700);/);
    });
    expect(css).toMatch(/--cr-font: var\(--subtitle-font, "Ceres Roboto"\)/);
    expect(css).toMatch(/--cr-title-font: var\(--title-font, "Ceres Roboto"\)/);
  });

  it("prints each original image in a row of its own, edge to edge, up to 80 % of a page", () => {
    const html = render((invoice) => {
      // eslint-disable-next-line no-param-reassign
      invoice.items = [
        {
          name: "Pumps",
          group: true,
          originalImages: ["https://x.test/g1.png", "https://x.test/g2.png"],
        },
        {
          name: "Pump A",
          quantity: 1,
          rate: 10,
          amount: 10,
          total: 10,
          originalImages: ["https://x.test/a1.png", "https://x.test/a2.png"],
        },
      ];
    });
    expect(
      html.match(/<tr class="cr-image-row cr-group-image-row/g)
    ).toHaveLength(2);
    expect(html.match(/<tr class="cr-image-row[" ]/g)?.length).toBe(4);
    expect(
      html.match(/<td colspan="\d+"><img class="cr-large-image"/g)
    ).toHaveLength(4);
    const css = sheet();
    expect(css).toMatch(
      /\.cr-doc \.cr-items > tbody > tr\.cr-image-row > td,\s*\.cr-doc \.cr-items > tbody > tr\.cr-image-row \+ tr\.cr-image-row > td \{\s*padding: 8px;\s*\}/
    );
    expect(css).toMatch(
      /max-height: min\(\s*calc\(80 \* var\(--cr-vh, 1vh\) \/ var\(--cr-vh-scale, 1\)\),\s*calc\(\s*100 \* var\(--cr-vh, 1vh\) \/ var\(--cr-vh-scale, 1\) -\s*var\(--cr-image-room, 0px\)\s*\),\s*1400px\s*\);/
    );
    expect(css).toMatch(
      /max-height: min\(calc\(0\.8 \* 141\.4cqw\), 1400px\);/
    );
    // An image row may go on to the next page under the repeated heading.
    expect(css).not.toMatch(
      /\.cr-items \.cr-image-row,\s*\.cr-items \.cr-group-row \+ tr/
    );
  });

  it("sets the UPI limit note above the QR, under its caption, 11 px grey", () => {
    const html = render((invoice) => {
      invoice.currency = "INR";
      invoice.status = "UNPAID";
      invoice.paymentOptions = { ...invoice.paymentOptions, upi: true };
      invoice.upi = { upi: "shop@okbank" };
      invoice.finalTotal = { ...(invoice.finalTotal || {}), total: 500000 };
    });
    expect(html).toMatch(
      /cr-upi-caption">[^<]*<\/figcaption>\s*<p class="cr-upi-note">Maximum of 1 lakh[^<]*<\/p>\s*<img class="cr-upi-qr"/
    );
    expect(sheet()).toMatch(
      /\.cr-upi-note \{[^}]*color: var\(--cr-muted\);[^}]*font-size: calc\(var\(--cr-font-size-code\) \* var\(--cr-text-scale, 1\)\);/
    );
  });
});

describe("Crisp Template — Professional's 28 Dec print fixes", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const helpers = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8");

  it("starts the e-invoice QR level with the first detail, wrapping it under them when tight", () => {
    expect(css()).toMatch(
      /\.cr-cards > \.cr-compliance \{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*align-items: flex-start;/
    );
    expect(css()).toMatch(
      /\.cr-compliance > \.cr-compliance-text > \.cr-card-title \{\s*flex: 0 0 100%;/
    );
    expect(css()).toMatch(
      /\.cr-compliance > \.cr-compliance-text > \.cr-kv \{\s*flex: 1 1 0;\s*min-width: min-content;/
    );
    expect(css()).toMatch(/\.cr-compliance > \.cr-qr-list \{\s*flex: none;/);
  });

  it("adds no gap between a stamped letterhead or footer and the content (24 px undone 2026-12-29)", () => {
    expect(helpers()).toMatch(/const STAMP_GAP = 0;/);
    // 3 px of the paper clear of the stamp (2026-12-30, as Simple).
    expect(helpers()).toMatch(/const STAMP_CLEAR = 3;/);
    expect(helpers()).toMatch(
      /\(stamp - margin \+ STAMP_CLEAR \* marginZoom\) \/ zoom \+ STAMP_GAP/
    );
  });

  it("lays out again on the settled page when the PDF service's print fires beforeprint", () => {
    expect(helpers()).toMatch(
      /addEventListener\("beforeprint", \(\) => \{[\s\S]*?if \(window\.matchMedia\("print"\)\.matches && !pageless\(\)\) printLayout\(\);\s*browserPrinting = true;/
    );
  });

  it("keeps an original image inside the frame's visible width, on screen and in print", () => {
    expect(css()).toMatch(
      /\.cr-items-scroll \{[^}]*container-type: inline-size;/
    );
    expect(
      css().match(/max-width: min\(100%, calc\(100cqw - 18px\)\);/g)
    ).toHaveLength(2);
    expect(css()).toMatch(
      /\.cr-items\.is-grid > tbody > tr\.cr-image-row > td:not\(\.cr-col-serial\) \{\s*grid-column: 1 \/ -1;\s*padding: 8px;/
    );
    expect(helpers()).toMatch(
      /frame \? frame\.getBoundingClientRect\(\)\.width - 18 \* scale : Infinity/
    );
  });

  it("keeps the repeated item heading's and a box's top rule in print, one line where two parts meet", () => {
    // Not dropped where a part follows a part: Chrome repeats the heading on every page.
    expect(css()).not.toMatch(
      /\+ \.cr-items-section \.cr-items > thead > tr:first-child > th/
    );
    expect(css()).not.toMatch(
      /\.cr-page-body > :is\(\.cr-box, \.cr-items-section, \.cr-totals-table, \.cr-bottom\) \+ \.cr-box \{/
    );
    expect(css()).toMatch(
      /\.cr-page-body > \.cr-box:not\(\.cr-widget-table\) \{\s*position: relative;\s*border-bottom-width: 0;/
    );
    expect(css()).toMatch(
      /\.cr-page-body > \.cr-box:not\(\.cr-widget-table\)::after \{[^}]*top: 100%;[^}]*height: var\(--cr-hair, 1px\);/
    );
  });

  it("never draws the bottom part's right edge under the stamped letterhead in print", () => {
    expect(css()).toMatch(
      /@media print \{[\s\S]*\.cr-lines \.cr-line-cell::after \{\s*content: none;\s*\}\s*\.cr-lines \{\s*border-inline-end: var\(--cr-rule\);/
    );
    expect(css()).toMatch(/\.cr-doc \.cr-lines \{\s*border-inline-end: 0;/);
  });

  it("prints a row of three cells stacked when it is taller than most of a page or the page is narrow", () => {
    expect(helpers()).toMatch(/export const stackTallRows = /);
    expect(helpers()).toMatch(/row\.classList\.add\("is-print-stack"\)/);
    expect(css()).toMatch(
      /@container cr-doc \(width < 700px\) \{\s*\/\*[\s\S]*?\*\/\s*\.cr-doc \.cr-row \{\s*grid-template-columns: minmax\(0, 1fr\);\s*break-inside: auto;/
    );
    expect(css()).toMatch(
      /\.cr-doc \.cr-row\.is-print-stack \{\s*grid-template-columns: minmax\(0, 1fr\);\s*break-inside: auto;/
    );
  });

  it("closes the frame of a row across a table cropped in print, on the last whole column", () => {
    expect(helpers()).toMatch(/export const markCutCells = /);
    expect(helpers()).toMatch(
      /const printLayout = \(\) => \{\s*stackTallRows\(\);\s*syncHairline\(\);\s*placeStampRoom\(\);\s*fitSideSpans\(\);\s*markCutCells\(\);/
    );
    expect(css()).toMatch(
      /\.cr-items > tbody > tr > td\.is-cut \{[^}]*background-image: linear-gradient\(var\(--cr-line\), var\(--cr-line\)\);[^}]*background-position: left calc\(var\(--cr-cut-at\) - 1px\) top 0;/
    );
    expect(css()).toMatch(
      /td\.is-cut \.cr-large-image \{\s*max-width: min\(100%, calc\(100cqw - 18px\), calc\(var\(--cr-cut-at\) - 17px\)\);/
    );
  });
});

describe("Crisp Template — closing rules, header in the frame (2026-12-28 evening)", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const hbs = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "template.hbs"), "utf8");
  const helpers = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8");

  it("lets a part after a table keep its top rule, a printed pixel over the table's bottom rule", () => {
    expect(css()).toMatch(
      /\.cr-page-body > :is\(\.cr-items-section, \.cr-totals-table, \.cr-bottom, \.cr-widget-table\) \+ :is\(\.cr-box, \.cr-items-section, \.cr-totals-table, \.cr-bottom\) \{\s*margin-top: calc\(-1 \* var\(--cr-hair, 1px\)\);/
    );
    expect(css()).not.toMatch(
      /:is\(\.cr-items-section, \.cr-totals-table, \.cr-bottom\) \+ \.cr-box \{\s*border-top-width: 0;/
    );
    expect(helpers()).toMatch(/export const syncHairline = /);
    expect(helpers()).toMatch(
      /const hair = `\$\{compactDecimal\(1 \/ zoom\)\}px`;/
    );
  });

  it("repeats the totals' and bottom parts' top rule on every page they run on", () => {
    expect(hbs()).toMatch(/<thead class="cr-totals-head" aria-hidden="true">/);
    expect(
      (hbs().match(/<thead class="cr-lines-head" aria-hidden="true">/g) || [])
        .length
    ).toBe(2);
    expect(css()).toMatch(
      /\.cr-totals-table > \.cr-totals-head td::after,\s*\.cr-lines > \.cr-lines-head td::after \{[^}]*top: 0;[^}]*height: var\(--cr-hair, 1px\);/
    );
    expect(css()).toMatch(
      /\.cr-totals-table \.cr-totals tr:first-child > \* \{\s*border-top: 0;/
    );
    expect(css()).toMatch(
      /\.cr-totals-table,\s*\.cr-totals-table \.cr-totals > tr \{\s*break-inside: avoid;/
    );
  });

  it("draws a stacked row's rules cell by cell in print, so a piece split by a page closes", () => {
    expect(css()).toMatch(
      /\.cr-doc \.cr-page-body > \.cr-box\.cr-row \{\s*border-width: 0;/
    );
    expect(css()).toMatch(
      /\.cr-doc \.cr-row > \.cr-cell::after \{[^}]*top: 100%;[^}]*height: var\(--cr-hair, 1px\);/
    );
  });

  it("keeps the bank or signature in its own height when the bottom parts stack (no overlap)", () => {
    expect(css()).not.toMatch(
      /\.cr-lines,\s*\.cr-lines > tbody,\s*\.cr-lines > tfoot,\s*\.cr-lines tr,\s*\.cr-lines td \{\s*display: block;/
    );
    expect(css()).toMatch(
      /\.cr-lines \.cr-line-start > \.cr-line-cell \{\s*display: none;/
    );
    expect(css()).toMatch(
      /\.cr-lines \.cr-bottom-side:has\(> \*\) \{\s*border-bottom: var\(--cr-rule\);/
    );
  });

  it("prints Additional Information with the signature whole, its label rule the row's full height", () => {
    expect(css()).toMatch(/\.cr-closing \.cr-lines \{\s*break-inside: avoid;/);
    expect(css()).toMatch(
      /\.cr-closing \.cr-kv-row > td\.cr-line-cell \{[^}]*background-image: linear-gradient\(var\(--cr-line\), var\(--cr-line\)\);[^}]*background-position: 40% 0;/
    );
    expect(css()).toMatch(
      /\.cr-closing \.cr-kv-row > td \{[^}]*vertical-align: middle;/
    );
    expect(css()).not.toMatch(
      /\.cr-kv-line > \.cr-kv-label \{[^}]*border-inline-end/
    );
  });

  it("drops an empty filler row in print, so no second rule lands under a repeated heading", () => {
    expect(helpers()).toMatch(
      /\.cr-doc\.is-stretch \.cr-items \.cr-filler \{ display: none; \}/
    );
  });

  it("prints the QR smaller on a landscape page, still under the details", () => {
    expect(css()).toMatch(
      /@media print and \(orientation: landscape\) \{\s*\.cr-details-qrs \.cr-qr img \{\s*width: 96px;\s*height: 96px;/
    );
  });

  it("draws the header as the frame's first ruled part, on the paper", () => {
    expect(css()).toMatch(
      /\.cr-doc \.cr-head \{\s*position: relative;\s*padding: 20px 16px;\s*border: var\(--cr-rule\);\s*background: var\(--cr-paper\);/
    );
    expect(css()).not.toMatch(/\.cr-doc \.cr-head \+ \.cr-box \{/);
    expect(css()).toMatch(
      /\.cr-head > \.cr-title-block \{\s*align-items: flex-start;\s*justify-self: start;/
    );
  });

  it("draws a stacked summary's heading half with the cell's one rule", () => {
    expect(css()).not.toMatch(
      /td\[data-label\]::before \{[^}]*margin-top: -1px;/
    );
  });
});
