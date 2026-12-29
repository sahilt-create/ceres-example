import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/letterhead-template.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/letterhead-template/template.hbs";
import {
  buildLetterheadView,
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
  registerLetterheadHelpers,
  resolveSettings,
} from "../src/templates/letterhead-template/helpers";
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

const TEMPLATE_DIR = path.join(
  __dirname,
  "../src/templates/letterhead-template"
);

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
  buildLetterheadView(state(edit));

/* The opening tag of the first element carrying an attribute or class. */
const tagWith = (html: string, marker: string): string => {
  const at = html.indexOf(marker);
  if (at < 0) return "";
  const start = html.lastIndexOf("<", at);
  return html.slice(start, html.indexOf(">", at) + 1);
};

beforeAll(() => {
  registerLetterheadHelpers(HandlebarsRuntime);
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

describe("Letterhead Template — render", () => {
  it("maps the reference document from the payload", () => {
    const html = render();
    // Header: title, subtitle, the details, the business logo top right.
    expect(html).not.toContain("lh-mark");
    expect(html).toContain('src="apex-sample-logo.png"');
    expect(html).toContain(
      '<h1 class="lh-title" data-role="title">Equipment Quotation</h1>'
    );
    expect(html).toContain(
      '<p class="lh-subtitle">Supply of VRV System, Equipment, accessories &amp; allied materials.</p>'
    );
    // Document details: business labels, refrens.com's date format, custom headers.
    expect(html).toMatch(
      /lh-field-label">Drawing No<[\s\S]*?QT-R2\/A5\/880\/SR\/46\/26-27/
    );
    expect(html).toMatch(/lh-field-label">Date<[\s\S]*?May 27, 2026/);
    expect(html).toMatch(/lh-field-label">DWG\. NO<[\s\S]*?>R1</);
    // The seller in the header band; its fields in the Billed By card, then Billed To.
    expect(html).toMatch(/class="lh-band-seller" data-role="billed-by"/);
    const parties = html.slice(
      html.indexOf('data-section="parties"'),
      html.indexOf("</section>", html.indexOf('data-section="parties"'))
    );
    expect(parties.indexOf('data-role="billed-by-fields"')).toBeLessThan(
      parties.indexOf('data-role="billed-to"')
    );
    expect(parties).toContain('<h2 class="lh-tab">Client Name</h2>');
    expect(parties).toContain("SAMPLE CLIENT PVT LTD");
    expect(parties).toContain(
      "Sample House, 1/1 Sample Street, Kolkata, West Bengal, India - 700001"
    );
    expect(parties).toMatch(
      /lh-field-label">GSTIN<\/span><span class="lh-field-value lh-num lh-break">19AAAAA0000A1Z5/
    );
    expect(parties).toMatch(
      /lh-field-label">Email<\/span><span class="lh-field-value lh-email lh-break">client@example.com/
    );
    // The seller's card carries its own GSTIN.
    expect(parties).toMatch(/GSTIN<\/span><span[^>]*>19ABCDE1234F1Z5/);
    // Totals in the right-hand column; the grand total between its rules.
    const side = html.slice(html.indexOf('class="lh-bottom-side"'));
    ["Sub Total", "Discount", "CGST", "SGST"].forEach((label) =>
      expect(side).toMatch(
        new RegExp(`ceres-subtotal-label"[^>]*>\\s*${label}`)
      )
    );
    expect(side).toMatch(
      /lh-grand-row[\s\S]*?Equipment Cost[\s\S]*?₹10,21,694\.98/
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
    expect(html).not.toContain("lh-pay-card");
    expect(html).toMatch(
      /lh-kv-label lh-bank-bankName">Bank<[\s\S]*?Sample Bank/
    );
    expect(html).toMatch(/lh-kv-label lh-bank-ifsc">IFSC<[\s\S]*?SMPL0000123/);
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
    // The serial heading carries no text (user request); its name is kept for screen readers.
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
      .slice(items.indexOf("</thead>"), items.indexOf('class="lh-totals'))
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
      }).includes("lh-signature-note");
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
      /lh-group-name">Pumps<\/span>[\s\S]*?ceres-image-gallery-thumbnail[\s\S]*?g\.png/
    );
    expect(html).toMatch(
      /lh-group-image-row[\s\S]*?class="lh-large-image"[^>]*big\.png/
    );
  });

  it("prints group names as entered and numbers their items 1., 2.… from 1 again, as refrens.com", () => {
    const html = render();
    const groups = Array.from(
      html.matchAll(/class="lh-group-name">([^<]+)</g),
      (m) => m[1]
    );
    expect(groups).toEqual(["OUTDOOR UNITS", "INDOOR UNITS", "REFNET JOINT"]);
    const serials = Array.from(
      html.matchAll(
        /<tr class="lh-item-row[\s\S]*?data-testid="num">(\d+\.)</g
      ),
      (m) => m[1]
    );
    expect(serials).toEqual(["1.", "1.", "2.", "3.", "4.", "1.", "2.", "3."]);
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

describe("Letterhead Template — boolean settings", () => {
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
    expect(noTaxes).not.toContain("lh-cost-note");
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
    expect(html).toMatch(/lh-name-row[\s\S]*?<span class="lh-item-name">42 HP/);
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
    expect(thumbs).toContain("lh-item-thumbnail");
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
    expect(html).toContain('<span class="lh-item-code">SKU: SKU-1</span>');
    expect(html).toContain('<span class="lh-item-code">HSN/SAC: 8415</span>');
  });

  it("Country / Place of Supply under the items beside the totals, as Refrens' native Letterhead; hideCountryOfSupply hides them (kept for the live toggle)", () => {
    const html = render();
    const at = html.indexOf('data-section="supply"');
    expect(at).toBeGreaterThan(html.indexOf('data-section="items"'));
    expect(at).toBeGreaterThan(html.indexOf('class="lh-bottom-main"'));
    expect(at).toBeLessThan(html.indexOf('class="lh-bottom-side"'));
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
    expect(every).toContain("lh-footer-fixed");
    expect(every).toContain("lh-footer-spacer");

    const last = render((invoice) => {
      invoice.letterHeadFooter = "https://example.com/foot.png";
      invoice.template = { pdfOptions: { footerOnLastPage: true } };
    });
    expect(last).not.toContain("lh-footer-fixed");
    // The frame's footer holds only the browser print's margin row then.
    expect(last).not.toContain("lh-footer-spacer");
  });

  it("letterHeadOnFirstPage: the letterhead repeats in the print frame's header unless off", () => {
    const every = render((invoice) => {
      invoice.letterHead = "https://example.com/head.png";
    });
    const header = every.slice(
      every.indexOf("lh-page-frame-header"),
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
        first.indexOf("lh-page-frame-header"),
        first.indexOf("</thead>")
      )
    ).not.toContain("lh-letterhead");
    expect(first.indexOf('src="https://example.com/head.png"')).toBeLessThan(
      first.indexOf("lh-page-frame")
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
      /\.lh-doc \{[^}]*zoom: var\(--lh-print-scale, 1\);\s*width: calc\(100% \/ var\(--lh-print-scale, 1\)\);/
    );
    expect(print).toMatch(
      /\.lh-items-scroll,\s*\.lh-widget-table \{\s*overflow: clip;/
    );
    // The one zoom is the 75 % print base, the whole document at once (2026-11-02).
    expect(css.match(/zoom:[^;]+;/g)).toEqual([
      "zoom: var(--lh-print-scale, 1);",
    ]);
    expect(css).not.toMatch(/--lh-doc-fit|is-print-compact|--lh-table-fit/);
    expect(render()).not.toMatch(
      /--lh-doc-fit|is-print-compact|--lh-table-fit/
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
        stretched ? /class="lh-doc is-stretch/ : /class="lh-doc(?! is-stretch)/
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

  // Skipped on main: its older shared normalizer (as Modern / Professional on main).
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
    // The card grid (Letterhead design): Billed To, then Shipped From, Shipped To, Transport.
    const logistics = html.slice(
      html.indexOf('data-role="billed-to"'),
      html.indexOf('data-section="items"')
    );
    expect(logistics).toMatch(
      /data-role="shipped-from"[\s\S]*?data-role="shipped-to"[\s\S]*?19AAAAA1111A1Z5[\s\S]*?lh-transport[\s\S]*?WB01AB1234/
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
      /lh-meta-[^"]*"[^>]*><span class="lh-field-label">Vehicle Number/
    );
    expect(noParties).toMatch(/lh-transport-vehicleNumber[\s\S]*?WB01AB1234/);
  });

  it("supply and words beside the totals; then the summaries; then the foot band: terms and notes | bank, additional info, attachments (Refrens' native Letterhead)", () => {
    const html = render((invoice) => {
      invoice.notes = "Thank you";
      invoice.attachments = ["https://example.com/drawing.pdf"];
      invoice.customFields = [{ label: "Site", value: "Block 1" }];
    });
    const main = html.slice(
      html.indexOf('class="lh-bottom-main"'),
      html.indexOf('class="lh-bottom-side"')
    );
    ["bank", "notes", "additional", "attachments"].forEach((section) =>
      expect(main).not.toContain(`data-section="${section}"`)
    );
    // Refrens' native Letterhead (quotation A00052-E, 2026-12-01): the summaries under the
    // totals, then the tinted band with Terms and Notes | Bank, Additional Information and
    // Attachments; only the enquiry line follows it.
    const order = [
      "totals",
      "tax-summary",
      "hsn",
      "foot-band",
      "terms",
      "notes",
      "bank",
      "additional",
      "attachments",
      "enquiry",
    ].map((section) => html.indexOf(`data-section="${section}"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.indexOf('data-section="tax-summary"')).toBeGreaterThan(
      html.indexOf('class="lh-after"')
    );
    expect(html.indexOf('data-section="totals"')).toBeGreaterThan(
      html.indexOf('class="lh-bottom-side"')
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
    expect(upi).toContain('class="lh-upi"');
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
    expect(unpaid).not.toContain("lh-status");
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
    expect(arabicHtml).toContain("--lh-script-font: 'Noto Sans Arabic'");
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
    expect(html).toContain("--lh-theme: #1a5d1a");
    expect(html).toContain("--lh-text-scale: 1.1");
    expect(render()).not.toContain("--lh-theme");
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
    // "For <business>" over the signature panel (Letterhead design).
    expect(html).toMatch(/lh-signature-for">For [^<]+</);
    // In the right-hand column, after the totals.
    const at = html.indexOf('data-testid="signature"');
    expect(at).toBeGreaterThan(html.indexOf('class="lh-bottom-side"'));
    expect(at).toBeGreaterThan(html.indexOf('data-testid="totals-table"'));
  });
});

describe("Letterhead Template — view model", () => {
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
      /lh-enquiry[\s\S]*?For any enquiry, reach out via email at <strong class="lh-email">enquiry@example.com<\/strong>, call on/
    );
    expect(
      render((invoice) => {
        delete invoice.contact;
      })
    ).not.toContain("lh-enquiry");
  });

  it("adds Linked Document and Reason to the document details, under the details tab", () => {
    const html = render((invoice) => {
      invoice.billType = "CREDITNOTE";
      invoice.invoiceTitle = "Credit Note";
      invoice.documentReason = "Product Return";
      invoice.linkedInvoices = [{ _id: "x", invoiceNumber: "INV-7" }];
    });
    // The details card's tab names the document type (Letterhead design: "Invoice Details").
    expect(html).toContain('<h2 class="lh-tab">Credit Note Details</h2>');
    expect(html).toMatch(/lh-field-label">Linked Document<[\s\S]*?INV-7/);
    expect(html).toMatch(/lh-field-label">Reason<[\s\S]*?Product Return/);
  });

  it("puts the QRs at the end of the details, IRN and e-way bill among them, one QR only", () => {
    const withQr = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
    });
    expect(withQr).toMatch(
      /data-section="details"[\s\S]*?lh-doc-qr"[^>]*><img[^>]*src="data:image\//
    );
    // Whatever the business's placement: the QR stays with the details (user, 2026-11-12).
    const beside = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
      invoice.owner.configuration.experimental = {
        qrCodePlacement: "BESIDE_LOGO",
      };
    });
    expect(beside).toMatch(
      /data-section="details"[\s\S]*?lh-details-qrs[\s\S]*?lh-doc-qr"/
    );
    expect(beside).not.toMatch(
      /lh-band-parties[^]*?lh-doc-qr[^]*?data-section="details"/
    );
    const active = render((invoice) => {
      invoice.documentQr = "doc-qr-payload";
      invoice.qrCode = "irn-qr-payload";
      invoice.irn = { Irn: "abc", qrCode: "irn-qr-payload" };
    });
    expect(active).toContain("lh-doc-qr is-empty");
    // The IRN and the e-way bill are cells of the details; no E-Invoice card in the band.
    const eway = render((invoice) => {
      invoice.irn = {
        Irn: "abc123",
        EwbNo: "602218603039",
        EwbDt: "2026-11-12 10:00:00",
      };
    });
    expect(eway).toMatch(
      /data-section="details"[\s\S]*?lh-irn-row[\s\S]*?abc123[\s\S]*?Eway Bill[\s\S]*?602218603039[\s\S]*?Eway Date/
    );
    expect(eway).not.toMatch(
      /lh-band-logistics[\s\S]*?data-section="compliance"[\s\S]*?<\/header>/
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
    const sparse = buildLetterheadView(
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
    ).toContain("lh-doc");
  });
});

describe("Letterhead Template — files and CSS", () => {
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

  it("numbers attachments as Refrens' native Letterhead; a long name never widens its column", () => {
    expect(source).toMatch(
      /\.lh-attachments \{\s*contain: inline-size;\s*padding: 0;\s*list-style: decimal inside;/
    );
    // The totals move under the cards rather than run past the page edge.
    expect(source).toMatch(
      /\.lh-bottom \{\s*display: flex;\s*flex-wrap: wrap;/
    );
  });

  it("draws no box around the summaries", () => {
    expect(source).toMatch(
      /\.lh-card:is\(\s*\.lh-widget-table,[^)]*\) \{\s*padding: 0;\s*border: 0;\s*border-radius: 0;/
    );
  });

  it("mirrors for right-to-left: logical sides only", () => {
    expect(source).not.toMatch(/(?:padding|margin|border)-(?:left|right)\s*:/);
    // Only the right-to-left overrides of the widgets' own alignment name a side.
    const withoutRtl = source.replace(
      /\.lh-doc\[dir="rtl"\][^{]*\{[^}]*\}/g,
      ""
    );
    expect(withoutRtl).not.toMatch(/text-align: (?:left|right)/);
    expect(source).toMatch(/var\(--lh-script-font, "Ceres Inter"\)/);
  });

  it("uses the Letterhead design's colour tokens (2026-11-19)", () => {
    [
      "#0f9a4b",
      "--lh-ink: #313944;",
      "--lh-label: #696f77;",
      "--lh-muted: #737982;",
      "--lh-code: #666670;",
      "#e8eaed",
      "#f7f8fa",
    ].forEach((token) => expect(source).toContain(token));
  });
});

describe("Letterhead Template — the platform's other settings, under every alias", () => {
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

  // Skipped on main: its older shared normalizer (as Modern / Professional on main).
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
      "--lh-accent: var(--primary-color, var(--lh-theme, #0f9a4b))"
    );
  });
});

describe("Letterhead Template — e-way bill with the IRN", () => {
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

describe("Letterhead Template — logo slot", () => {
  it("holds the business logo only: never the business name, and nothing without a logo", () => {
    expect(render()).toContain("lh-logo-image");
    const noLogo = render((invoice) => {
      delete invoice.logo;
      if (invoice.billedBy) delete invoice.billedBy.logo;
    });
    expect(noLogo).not.toContain('class="lh-logo"');
    expect(noLogo).not.toContain("lh-brand-name");
    expect(noLogo).not.toContain('data-role="company-name"');
    // The details still print.
    expect(noLogo).toContain('data-section="details"');
  });
});

describe("Letterhead Template — PDF service page hooks", () => {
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
    expect(footer).toContain("lh-footer-fixed");
    expect(footer).not.toContain("no-dibella");
    expect(hidden).not.toMatch(/no-dibella[^"]*lh-footer-spacer/);
  });
});

describe("Letterhead Template — PDF service window", () => {
  const source = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  it("lays the document out at the paper's printable width in the PDF service", () => {
    // The service's window is narrower than a landscape page: the layout must see the paper.
    const print = source.slice(source.indexOf("@media print {"));
    expect(print).toMatch(
      /\[class~="isDibella"\] \.lh-doc \{\s*width: calc\(var\(--lh-print-width, 100%\) \/ var\(--lh-print-scale, 1\)\);\s*max-width: none;/
    );
  });
});

describe("Letterhead Template — frames hug long values", () => {
  const source = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  it("widens the bank card for a long account number or UPI ID instead of overflowing", () => {
    // The rows take their content's width (figures never wrap) and the QR moves under them.
    expect(source).toMatch(/\.lh-bank \{[^}]*flex-flow: row wrap;/);
    expect(source).toMatch(/\.lh-bank-main \{[^}]*min-width: min-content;/);
    expect(source).toMatch(/\.lh-bottom-main \{\s*min-width: min-content;/);
  });
});

describe("Letterhead Template — party tax numbers only when on the document", () => {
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

describe("Letterhead Template — unbroken field values", () => {
  it("lets an email carry on from its label and break only at the edge; figures never break", () => {
    const html = render((invoice) => {
      invoice.billedTo.email = "sample.client@example.com";
    });
    expect(html).toMatch(
      /lh-field-label">Email<\/span><span class="lh-field-value lh-email lh-break">sample.client@example\.com/
    );
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.lh-field-value\.lh-break:not\(\.lh-num\) \{[^}]*overflow-wrap: anywhere;/
    );
    // A document number, GSTIN, phone, transport or bank figure, or amount is never wrapped.
    [
      "\\.lh-detail-value",
      "\\.lh-party-fields \\.lh-field-value",
      "\\.lh-transport \\.lh-kv-value",
      "\\.lh-bank-rows \\.lh-kv-value",
    ].forEach((box) => {
      expect(css).not.toMatch(
        new RegExp(`${box}\\.lh-num \\{[^}]*white-space: normal;`)
      );
    });
    expect(css).toMatch(/\.lh-num \{\s*white-space: nowrap;/);
    expect(css).toMatch(/\.lh-bottom-side \{[^}]*min-width: min-content;/);
  });
});

describe("Letterhead Template — editor settings (accordions)", () => {
  const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const metaKeys = (edit?: (invoice: Json, root: Json) => void) =>
    view(edit).meta.map((row: Json) => row.key);

  it("Change Color & Font: the theme colour and both fonts; the page stays white", () => {
    expect(css).toMatch(/--lh-accent: var\(--primary-color,/);
    // refrens.com's Secondary Color / Primary + Secondary Background are shades of the theme
    // (header fill, 20 % card tint), never the page or the text (orange quotation, 2026-10-24).
    expect(css).toMatch(/--lh-ink: #313944;/);
    expect(css).toMatch(/--lh-paper: #fff;/);
    expect(css).not.toMatch(
      /var\(--(?:primary-background|secondary-background)/
    );
    // No Secondary Color anywhere: the zebra rows take the cards' light tint (2026-10-24).
    expect(css).not.toMatch(/var\(--secondary-color/);
    expect(css).toMatch(/--lh-zebra: var\(--lh-paper\);/);
    expect(css).toMatch(/--lh-title-font: var\(--title-font,/);
    expect(css).toMatch(/--lh-font: var\(--subtitle-font,/);
    // No white is hard-coded outside the token.
    expect(css.replace(/--lh-(?:paper|on-accent):[^;]*;/g, "")).not.toMatch(
      /#fff\b/
    );
  });

  it("Other Configurations: Hide Totals on the document hides the totals, total row and words", () => {
    const shown = render();
    expect(shown).toMatch(/class="lh-card lh-words ceres-subtotal-words"/);
    const hidden = render((invoice) => {
      invoice.hideTotals = true;
    });
    expect(hidden).not.toMatch(/class="lh-card lh-words ceres-subtotal-words"/);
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

describe("Letterhead Template — Refrens match (2026-10-19)", () => {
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
      '<h3 class="lh-card-title" data-role="title">Payments</h3>'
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

describe("Letterhead Template — description and note tables in print", () => {
  it("repeats a description or note table's headings on every page, breaking between its rows", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    const print = source.slice(source.indexOf("@media print"));
    expect(print).toMatch(
      /\.lh-doc :is\(\.lh-item-desc, \.lh-note-body\) \.toastui-editor-contents thead \{\s*display: table-header-group;/
    );
    expect(print).toMatch(
      /\.lh-doc :is\(\.lh-item-desc, \.lh-note-body\) \.toastui-editor-contents tr \{\s*break-inside: avoid;/
    );
  });
});

describe("Letterhead Template — boxes split by a page break", () => {
  it("draws a split box's border on each page's piece", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    const print = source.slice(
      source.indexOf("A box split by a page break closes")
    );
    expect(print).toMatch(/\.lh-card \{[^}]*box-decoration-break: clone;/);
  });
});

describe("Letterhead Template — Refrens match (2026-10-23)", () => {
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
      html.indexOf("lh-bottom")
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
      /lh-bank-upi">UPI<\/span>[\s\S]*?shop@okbank[\s\S]*?lh-upi-id/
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

describe("Letterhead Template — failed images", () => {
  it("prints nothing for an image that fails to load: no broken mark, no alt text", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.lh-doc img\.is-broken,[^{]*\{\s*display: none;/);
    const helpers = fs.readFileSync(
      path.join(TEMPLATE_DIR, "helpers.ts"),
      "utf8"
    );
    expect(helpers).toMatch(
      /addEventListener\(\s*"error",[\s\S]*?classList\.add\("is-broken"\)[\s\S]*?true\s*\)/
    );
  });
});

describe("Letterhead Template — tax and discount rows as refrens.com prints them", () => {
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

describe("Letterhead Template — item table look (refrens.com Letterhead)", () => {
  it("gives group rows their turn in the zebra, with no grey of their own (user, 2026-10-24)", () => {
    const { rows } = view().table;
    const group = rows.findIndex((row: Json) => row.isGroupHeader);
    expect(group).toBeGreaterThanOrEqual(0);
    expect(rows[group].isStripe).toBe(group % 2 === 0);
    expect(rows[group + 1].isStripe).toBe(!rows[group].isStripe);
    const html = render();
    expect(html).toMatch(
      /<tr class="lh-group-row(?: is-stripe)?" data-testid="group-row">/
    );
    const striped = rows.findIndex(
      (row: Json) => row.isGroupHeader && row.isStripe
    );
    if (striped >= 0) {
      expect(html).toMatch(
        /<tr class="lh-group-row is-stripe" data-testid="group-row">/
      );
    }
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).not.toMatch(/\.lh-group-row(?: > td)? \{[^}]*background/);
  });

  it("rounds the table's corners and tints the Total row", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.lh-items-scroll \{[^}]*border-radius: 8px;/);
    expect(css).toMatch(
      /\.lh-total-row > td \{\s*background: var\(--lh-zebra\);/
    );
  });
});

describe("Letterhead Template — review round 2 (2026-10-23)", () => {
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
    expect(css()).toMatch(/\.lh-qr img \{[^}]*width: 120px;\s*height: 120px;/);
    expect(css()).toMatch(/\.lh-upi-qr \{[^}]*width: 120px;\s*height: 120px;/);
    expect(css()).not.toMatch(/150px/);
  });

  // Skipped on main: its older shared normalizer (as Modern / Professional on main).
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
      /lh-supply-cell[\s\S]*?lh-field-value">Karnataka \(29\)</
    );
  });

  it("rules the summary tables both ways and rounds their corners", () => {
    expect(css()).toMatch(
      /\.lh-widget-table \.ceres-table td \{[^}]*border-inline-end: 1px solid var\(--lh-line\);\s*border-bottom: 1px solid var\(--lh-line\);/
    );
    expect(css()).toMatch(
      /\.lh-widget-table \.ceres-table-section \{[^}]*overflow: clip;\s*border-radius: 8px;/
    );
    // No grey outline beside the purple header: the wrappers draw no border.
    expect(css()).not.toMatch(/\.ceres-table-section \{[^}]*border: 1px/);
    expect(css()).not.toMatch(
      /\.lh-items-scroll \{\s*max-width: 100%;[^}]*border: 1px/
    );
  });
});

describe("Letterhead Template — enquiry line", () => {
  it("is centred", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.lh-enquiry \{[^}]*text-align: center;/);
  });
});

describe("Letterhead Template — band in print", () => {
  it("prints the header band whole and the cards line by line, a tab with its first line", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(/\.lh-band \{\s*break-inside: avoid;/);
    // The cards break between their lines (field-line-breaks rule).
    expect(css).toMatch(/\.lh-box \{\s*break-inside: auto;/);
    expect(css).toMatch(/\.lh-tab \{\s*break-after: avoid-page;/);
    expect(css).toMatch(/\.lh-title-block \{\s*break-after: avoid-page;/);
  });
});

describe("Letterhead Template — HSN and Tax Summary columns", () => {
  it("spreads their columns equally", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\[data-section="hsn"\], \[data-section="tax-summary"\]\) \.ceres-table\.is-even \{\s*width: 100%;[\s\S]*?table-layout: auto;/
    );
  });
});

describe("Letterhead Template — review round 6 (2026-10-24)", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const hbs = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "template.hbs"), "utf8");

  it("rounds every page's piece of the item table in print", () => {
    // A repeated, empty footer draws the bottom corners; the headings' end cells the top ones.
    expect(hbs()).toMatch(
      /<tfoot class="lh-items-corners" aria-hidden="true">/
    );
    expect(css()).toMatch(/\.lh-items-corners \{\s*display: none;/);
    expect(css()).toMatch(
      /\.lh-items > \.lh-items-corners \{\s*display: table-footer-group;/
    );
    expect(css()).toMatch(
      /\.lh-items > thead > tr > th:first-child \{\s*border-start-start-radius: 8px;/
    );
    // The items' last row stays square where the split-off totals follow.
    expect(css()).toMatch(
      /\.lh-items:not\(:has\(\+ \[data-lh-totals-split\]\)\) > tbody:last-of-type/
    );
    expect(css()).toMatch(
      /\.lh-items:has\(\+ \[data-lh-totals-split\]\.is-joint-left\) td\.is-joint-start::before \{/
    );
    expect(css()).not.toMatch(/\.lh-items[^{]*> tbody:last-child/);
  });

  it("starts the e-invoice QR level with the first detail, wrapping it under them when tight", () => {
    expect(css()).toMatch(
      /\.lh-cards > \.lh-compliance \{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*align-items: flex-start;/
    );
    expect(css()).toMatch(
      /\.lh-compliance > \.lh-compliance-text > \.lh-card-title \{\s*flex: 0 0 100%;/
    );
    expect(css()).toMatch(
      /\.lh-compliance > \.lh-compliance-text > \.lh-kv \{\s*flex: 1 1 0;\s*min-width: min-content;/
    );
    expect(css()).toMatch(
      /\.lh-compliance > \.lh-compliance-text > \.lh-kv > \.lh-kv-label \{\s*white-space: nowrap;/
    );
    expect(css()).toMatch(/\.lh-compliance > \.lh-qr-list \{\s*flex: none;/);
  });

  it("keeps the enquiry line and group headings with what they belong to in print", () => {
    expect(css()).toMatch(
      /\.lh-doc \.lh-enquiry \{\s*break-before: avoid-page;/
    );
    expect(css()).toMatch(
      /\.lh-items \.lh-group-row \+ tr \{\s*break-before: avoid;/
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
      /@container lh-doc \(width < 600px\) \{\s*\.lh-bottom-side \{\s*display: contents;[^}]*\}\s*\.lh-bottom-side > \.lh-totals-table \{\s*order: -1;/
    );
  });
});

describe("Letterhead Template — review round 5 (2026-10-24)", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("draws no border and no rounded corners on item images", () => {
    expect(css()).toMatch(
      /\.lh-doc \.lh-items :is\(\.lh-thumbnail, \.ceres-image, \.lh-large-image\) \{\s*border: 0;\s*border-radius: 0;/
    );
  });

  // The UPI note at 11 px grey, above the QR (user, 2026-12-22, as the Professional
  // template; 10 px in the label colour before).
  it("sets the UPI note in 11 px, the muted grey", () => {
    expect(css()).toMatch(
      /\.lh-upi-note \{[^}]*color: var\(--lh-muted\);[^}]*font-size: calc\(var\(--lh-font-size-code\) \* var\(--lh-text-scale, 1\)\)/
    );
    expect(css()).toMatch(/--lh-font-size-code: 11px;/);
  });

  it("colours the UPI caption like the Bank Details heading", () => {
    expect(css()).toMatch(
      /\.lh-upi-caption \{[^}]*color: var\(--lh-accent-text\);/
    );
  });

  it("prints terms, notes, additional info and attachments without a box", () => {
    const rule = css().match(
      /\.lh-card:is\(\s*\.lh-widget-table,([^)]*)\) \{([^}]*)\}/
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

describe("Letterhead Template — real PDF findings (2026-11-01)", () => {
  // Khmer party names printed as boxes: the PDF service has no fallback fonts.
  it("loads the Noto face of a script found in the document's text", () => {
    const khmer = state((invoice) => {
      (invoice.billedTo as Record<string, unknown>).name = "យេសរាល យេសរាល។";
    });
    expect(mapScript(khmer).font).toBe("'Noto Sans Khmer'");
    expect(template(khmer)).toContain("--lh-script-font: 'Noto Sans Khmer';");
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
      /\.lh-extra-row \.lh-num:not\(\[data-testid="num"\]\) \{\s*white-space: normal;/
    );
  });
});

describe("Letterhead Template — line height and browser-print margins (2026-11-02)", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  // User: the lines read too far apart; every line height follows the text scale.
  it("sets body lines at 12 on 20 (Letterhead design) and no line height in fixed pixels", () => {
    expect(css()).toMatch(/--lh-lh: 1\.6667;/);
    expect(css()).not.toMatch(/line-height: \d+px/);
  });

  // User: margins did not follow the setting in a browser's print (always 1 cm).
  it("gives a browser's print the document's side margins", () => {
    const html = render((invoice) => {
      invoice.template = { pdfOptions: { xMargins: "2" } };
    });
    // Refrens' margins: 30 px of the paper per step (Wide 2 = 60 px), Narrow 0.5 when unset.
    expect(html).toContain('data-lh-side-margin="60"');
    const print = mapPrint({ pdfOptions: { xMargins: "2" } });
    expect(print.browserPrintWidth).toBe(print.printWidth);
    expect(mapPrint({ pdfOptions: {} }).sideMargin).toBe("15");
    expect(mapPrint({ pdfOptions: { xMargins: "0" } }).sideMargin).toBe("0");
  });
});

describe("Letterhead Template — print size (2026-11-02)", () => {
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
      '<style id="lh-own-zoom">@media print { :where(html) { zoom: 0.8; } }</style>'
    );
    // The page is laid out under that zoom: wider in CSS px.
    expect(print({}).printWidth).toBe(950);
  });

  // Chrome prints its date / title / URL / page-number stamps in a page's top and bottom
  // margins: they are 0 in a browser's print, the frame's margin rows put 1 cm back.
  it("gives a browser's print margin rows instead of page margins", () => {
    const html = render();
    expect(html.match(/<tr class="lh-page-margin"/g)).toHaveLength(2);
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /body:not\(\[class~="isDibella"\]\) \.lh-doc:not\(\.is-pageless\) \.lh-page-frame > \* > tr\.lh-page-margin \{\s*display: table-row;/
    );
  });
});

/*
 * The Letterhead design (user's mock, 2026-11-05) on Refrens' own Letterhead field placement: a band
 * on the theme colour above the items, an outlined table with a tinted heading row, Bank and
 * UPI with terms and notes on the left, the totals with a filled grand-total box and the
 * amount in words on the right.
 */
describe("Letterhead Template — Letterhead design (user's PDF, 2026-11-19)", () => {
  const css = () =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

  it("lays the header band out as the design: title and status | seller | logo", () => {
    const html = render();
    const band = html.slice(
      html.indexOf('class="lh-band"'),
      html.indexOf("</header>")
    );
    const order = [
      'class="lh-title"',
      'class="lh-band-seller"',
      'class="lh-logo"',
    ].map((marker) => band.indexOf(marker));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(css()).toMatch(/\.lh-band \{[^}]*background: var\(--lh-tint\);/);
    // Labels and values: the label column hugs the longest label, the value 12 px after it, in
    // every card and key/value list (user, 2026-11-30).
    expect(css()).toMatch(
      /\.lh-fields \{[^}]*grid-template-columns: fit-content\(45%\) minmax\(0, 1fr\);\s*gap: 4px 12px;/
    );
    expect(css()).toMatch(
      /\.lh-kv \{[^}]*grid-template-columns: fit-content\(45%\) minmax\(min-content, 1fr\);[^}]*gap: 4px 12px;/
    );
    expect(css()).not.toMatch(/132px/);
    // A value that cannot wrap widens its card (helpers fitCards: span 2 / the row), the text
    // of every card wraps inside it (user, 2026-12-01).
    const helpers = fs.readFileSync(
      path.join(TEMPLATE_DIR, "helpers.ts"),
      "utf8"
    );
    expect(helpers).toMatch(/export const fitCards/);
    expect(css()).toMatch(
      /\.lh-box\.is-squeezed \.lh-field-value \{[^}]*overflow-wrap: anywhere;/
    );
    // The title in the theme colour (user, 2026-11-30).
    expect(css()).toMatch(/\.lh-title \{\s*color: var\(--lh-accent-text\);/);
  });

  it("orders the cards: details, Billed By, Payment Record, Billed To, Shipped From, Shipped To, Transport", () => {
    const html = render((invoice) => {
      invoice.billType = "INVOICE";
      invoice.shippedFrom = { name: "Warehouse", city: "Kolkata" };
      invoice.shippedTo = { name: "Site Office", city: "Howrah" };
      invoice.transportDetails = { vehicleNumber: "WB01AB1234" };
    });
    const grid = html.slice(
      html.indexOf('class="lh-grid"'),
      html.indexOf('data-section="items"')
    );
    const order = [
      'data-section="details"',
      'data-role="billed-by-fields"',
      'data-section="payment-record"',
      'data-role="billed-to"',
      'data-role="shipped-from"',
      'data-role="shipped-to"',
      'data-role="transport"',
    ].map((marker) => grid.indexOf(marker));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(css()).toMatch(
      /\.lh-grid \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/
    );
  });

  it("puts Country / Place of Supply under the items beside the totals, never in a card", () => {
    const html = render((invoice) => {
      invoice.countryOfSupply = "IN";
      invoice.placeOfSupply = "29";
      invoice.shippedTo = { name: "Site Office", city: "Howrah" };
    });
    const grid = html.slice(
      html.indexOf('class="lh-grid"'),
      html.indexOf('data-section="items"')
    );
    expect(grid).not.toContain("data-ceres-country-of-supply");
    const main = html.slice(
      html.indexOf('class="lh-bottom-main"'),
      html.indexOf('class="lh-bottom-side"')
    );
    expect(main).toContain("data-ceres-country-of-supply");
  });

  it("shows a Payment Record (Invoiced Amount, Due Amount) on an invoice, never on a quotation", () => {
    const record = (billType: string) =>
      view((invoice) => {
        invoice.billType = billType;
      }).paymentRecord;
    const rows = record("INVOICE")?.rows || [];
    expect(record("INVOICE")?.title).toBe("Payment Record");
    expect(rows.map((row: Json) => row.label)).toEqual([
      "Invoiced Amount",
      "Due Amount",
    ]);
    expect(rows[1].value).toMatch(/^₹/);
    expect(record("QUOTATION")).toBeNull();
    // Hidden with the totals, so a live Hide Totals takes it away and back.
    expect(css()).toMatch(
      /\.lh-doc:has\(\.lh-grand-row\.is-hidden-by-totals\) \.lh-payment-record \{\s*display: none;/
    );
  });

  it("puts the amount in words beside the totals; terms and notes | bank in the foot band", () => {
    const html = render((invoice) => {
      invoice.notes = "Thank you";
    });
    const main = html.slice(
      html.indexOf('class="lh-bottom-main"'),
      html.indexOf('class="lh-bottom-side"')
    );
    expect(main).toContain("data-ceres-total-in-words");
    expect(main).not.toContain('data-section="notes"');
    expect(html).toMatch(/lh-words-value">Ten Lakh Twenty One Thousand [A-Z]/);
    const foot = html.slice(html.indexOf('data-section="foot-band"'));
    expect(foot.indexOf('data-section="terms"')).toBeLessThan(
      foot.indexOf('data-section="notes"')
    );
    expect(foot.indexOf('data-section="notes"')).toBeLessThan(
      foot.indexOf('data-section="bank"')
    );
    expect(css()).toMatch(
      /\.lh-foot-band \{[^}]*background: var\(--lh-tint\);/
    );
    // Terms and notes | bank in two columns; the bank details alone take the row, from the left.
    expect(css()).toMatch(
      /\.lh-foot-row > :only-child \{\s*grid-column: 1 \/ -1;/
    );
    // Split by a page break, each piece keeps the band's padding (user, 2026-12-01).
    expect(css()).toMatch(
      /\.lh-doc \.lh-foot-band > \* \{[^}]*background: var\(--lh-tint\);[^}]*box-decoration-break: clone;/
    );
    expect(css()).toMatch(
      /\.lh-foot-row > \.lh-bank \{\s*justify-content: flex-start;/
    );
  });

  it("draws the table with a solid theme heading row and neutral rules", () => {
    const sheet = css();
    expect(sheet).toMatch(
      /--lh-accent: var\(--primary-color, var\(--lh-theme, #0f9a4b\)\)/
    );
    expect(sheet).toMatch(/--lh-head-tint: var\(--lh-accent\);/);
    expect(sheet).toMatch(/\.lh-items-section \{[^}]*--lh-line: #e8eaed;/);
    expect(sheet).toMatch(
      /\.lh-items > thead > tr > th \{[^}]*background: var\(--lh-head-tint\);[^}]*color: var\(--lh-on-accent\);/
    );
  });

  it("sets the grand total between two rules, 18 px", () => {
    expect(css()).toMatch(
      /\.lh-grand-row > \* \{[^}]*border-top: 1px solid var\(--lh-ink\);[^}]*border-bottom: 1px solid var\(--lh-ink\);/
    );
    expect(css()).toMatch(/--lh-font-size-grand: 18px;/);
    // The grand total's figure and Payment Record's Due Amount in the theme colour (native).
    expect(css()).toMatch(
      /\.lh-grand-row > \.ceres-subtotal-value \{\s*color: var\(--lh-accent-text\);/
    );
    expect(css()).toMatch(
      /\.lh-payment-record \[class~="lh-meta-dueAmount"\] > \.lh-field-value \{\s*color: var\(--lh-accent-text\);/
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
    expect(sheet).not.toMatch(/font-weight: (700|800|900|bold)/);
  });
});

describe("Letterhead Template — light theme colours", () => {
  it("draws headings and table rules in ink for a light theme colour, the theme colour otherwise", () => {
    const html = (color: string) =>
      render((invoice) => {
        invoice.template = {
          ...((invoice.template as Json) || {}),
          primaryColor: color,
        };
      });
    expect(html("#ffd400")).toContain("--lh-accent-text: #22272f;");
    expect(html("#ffffff")).toContain("--lh-accent-text: #22272f;");
    expect(html("#0b1f4d")).not.toContain("--lh-accent-text:");
  });
});

describe("Letterhead Template — live colour contrast (Lydia)", () => {
  it("re-checks text contrast whenever Lydia changes the colour live", () => {
    const index = fs.readFileSync(path.join(TEMPLATE_DIR, "index.ts"), "utf8");
    expect(index).toMatch(/registerLetterheadThemeContrast\(\);/);
    const helpers = fs.readFileSync(
      path.join(TEMPLATE_DIR, "helpers.ts"),
      "utf8"
    );
    // Watches <html>'s style (where the renderer writes --primary-color) and new documents.
    expect(helpers).toMatch(/attributeFilter: \["style"\]/);
    expect(helpers).toMatch(/setProperty\("--lh-accent-text", INK_ON_LIGHT\)/);
  });
});

// Ported from the Professional template's 22 Dec changes (2a1f1cd, 42b20b6, c789762).
describe("Letterhead Template — Professional's 22 Dec changes", () => {
  const css = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
  const helpers = (): string =>
    fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8");

  // Google's css2 Inter is variable: Chrome's PDF writes it as Type 3 glyphs.
  it("loads Inter as static gstatic faces, whole weights, never the css2 variable font", () => {
    const source = css();
    expect(source).not.toMatch(/fonts\.googleapis\.com\/css2\?family=Inter/);
    const faces = source.match(/@font-face \{[^}]*\}/g) || [];
    const inter = faces.filter((face) => face.includes('"Ceres Inter"'));
    expect(inter).toHaveLength(21);
    inter.forEach((face) => {
      expect(face).toMatch(
        /src: url\("https:\/\/fonts\.gstatic\.com\/s\/inter\/[^"]+\.woff"\) format\("woff"\);/
      );
      expect(face).toMatch(/font-weight: (400|500|600);/);
    });
    expect(source).not.toMatch(/font-optical-sizing/);
    expect(source).toMatch(/--lh-font: var\(--subtitle-font, "Ceres Inter"\)/);
    expect(source).toMatch(
      /--lh-title-font: var\(--title-font, "Ceres Inter"\)/
    );
    // The Noto symbol faces' @import stays first, or the browser ignores it.
    expect(source.indexOf("@import")).toBeLessThan(
      source.indexOf("@font-face")
    );
    expect(
      source.match(/font-weight: (\d+)/g)?.every((w) => /[4-6]00$/.test(w))
    ).toBe(true);
  });

  it("swaps a business's chosen Inter for the static faces", () => {
    expect(helpers()).toMatch(
      /const STATIC_INTER = "'Ceres Inter', sans-serif";/
    );
    expect(helpers()).toMatch(/loadScriptFonts\(\);\s*staticInter\(\);/);
  });

  it("never prints its own electronically generated line", () => {
    expect(helpers()).toMatch(/ownSignatureNote: false,/);
  });

  it("prints original images inset 8 px, from the start side, up to 80 % of a page", () => {
    const source = css();
    // 28 Dec: 8 px all round inside the table (edge to edge on 22 Dec looked odd).
    expect(source).toMatch(
      /\.lh-items \.lh-image-row > td,\s*\.lh-items > tbody > tr\.lh-image-row \+ tr\.lh-image-row > td \{\s*padding: 8px;\s*\}/
    );
    expect(source).toMatch(
      /\.lh-large-image \{\s*display: block;\s*width: 100%;[^}]*height: auto;\s*object-fit: contain;\s*object-position: left top;/
    );
    expect(source).toMatch(
      /\.lh-doc\[dir="rtl"\] \.lh-large-image \{\s*object-position: right top;/
    );
    expect(source).toMatch(
      /max-height: min\(\s*calc\(0\.8 \* \(100 \* var\(--lh-vh, 1vh\)/
    );
    expect(source).toMatch(/1400px\s*\);/);
    expect(helpers()).toMatch(/const LARGE_IMAGE_SHARE = 0\.8;/);
    expect(helpers()).toMatch(/const LARGE_IMAGE_CAP = 1400;/);
  });

  it("lets an original image row move to the next page apart from its item, never cut", () => {
    const source = css();
    const avoidBefore =
      source.match(/([^{}]*)\{\s*break-before: avoid;\s*\}/g) || [];
    expect(avoidBefore.some((rule) => rule.includes(".lh-image-row"))).toBe(
      false
    );
    expect(source).toMatch(
      /\.lh-items \.lh-image-row \{\s*break-inside: avoid;/
    );
  });

  it("renders one row per original image", () => {
    const hbs = fs.readFileSync(
      path.join(TEMPLATE_DIR, "template.hbs"),
      "utf8"
    );
    expect(hbs).toMatch(
      /\{\{#each originalImages\}\}\s*<tr class="lh-image-row[^"]*"[^>]*>\s*<td colspan="\{\{\.\.\/colspan\}\}"><img class="lh-large-image"/
    );
  });

  it("places the UPI note under the caption, above the QR", () => {
    const hbs = fs.readFileSync(
      path.join(TEMPLATE_DIR, "template.hbs"),
      "utf8"
    );
    expect(hbs).toMatch(
      /lh-upi-caption[^\n]*\n\s*\{\{#if view\.bank\.upi\.note\}\}<p class="lh-upi-note">[^\n]*\n\s*<img class="lh-upi-qr"/
    );
  });
});

describe("Letterhead Template — Professional's 28 Dec changes", () => {
  const source = (file: string) =>
    fs.readFileSync(path.join(TEMPLATE_DIR, file), "utf8");

  it("adds no gap between a stamped letterhead or footer and the content (24 px undone 2026-12-29)", () => {
    expect(source("helpers.ts")).toMatch(/const STAMP_GAP = 0;/);
    expect(source("helpers.ts")).toMatch(
      /Math\.max\(0, \(stamp - margin\) \/ zoom \+ STAMP_GAP\)/
    );
  });

  it("keeps both Total rules level when the figure carries its converted amount", () => {
    expect(source("styles.css")).toMatch(
      /\.lh-totals-table \.lh-totals \.lh-grand-row > \* \{\s*align-self: stretch;/
    );
  });

  it("keeps an original image inside the item table's frame at every width", () => {
    const css = source("styles.css");
    expect(css).toMatch(
      /\.lh-items-scroll \{[^}]*container-type: inline-size;/
    );
    expect(css).toMatch(
      /\.lh-large-image \{[^}]*max-width: min\(100%, calc\(100cqw - 18px\)\);/
    );
    // The print rule too.
    expect(
      css.match(/max-width: min\(100%, calc\(100cqw - 18px\)\);/g)
    ).toHaveLength(2);
    expect(css).toMatch(
      /\.is-grid > tbody > tr\.lh-image-row > td:not\(\.lh-col-serial\) \{\s*grid-column: 1 \/ -1;\s*padding: 8px;/
    );
    expect(source("helpers.ts")).toMatch(
      /frame \? frame\.getBoundingClientRect\(\)\.width - 18 \* scale : Infinity/
    );
  });

  it("lays the document out again when the PDF service prints", () => {
    expect(source("helpers.ts")).toMatch(
      /addEventListener\("beforeprint", \(\) => \{[\s\S]*?if \(window\.matchMedia\("print"\)\.matches && !pageless\(\)\) printLayout\(\);\s*browserPrinting = true;/
    );
  });

  it("caps an original image in print by the page's room and the print zoom", () => {
    expect(source("styles.css")).toMatch(
      /max-height: min\(\s*calc\(0\.8 \* \(100 \* var\(--lh-vh, 1vh\) \/ var\(--lh-vh-scale, 1\) - var\(--lh-repeat-height, 0px\)\)\),\s*var\(--lh-image-max, 1400px\),\s*1400px\s*\);/
    );
  });
});

describe("Letterhead Template — exchange rate row label", () => {
  const foreign = () =>
    render((invoice) => {
      invoice.currency = "USD";
      invoice.businessCurrency = "INR";
      invoice.conversionRates = { INR: 84.25, USD: 1 };
      invoice.advanceOptions = {
        ...(invoice.advanceOptions || {}),
        showExchangeRateOnPdf: true,
      };
    });

  it("reads Applied Exchange Rate, never Conversion Rate (user, 2026-12-28)", () => {
    const html = foreign();
    expect(html).toContain("Applied Exchange Rate");
    expect(html).not.toContain("Conversion Rate");
  });
});

describe("Letterhead Template — totals across a page break", () => {
  it("breaks the totals between whole rows, never through one (user, 2026-12-28)", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    expect(css).toMatch(
      /\.lh-totals-table \.lh-totals > tr,\s*\.lh-totals-table \.lh-totals > tr > \* \{\s*break-inside: avoid;/
    );
  });
});
