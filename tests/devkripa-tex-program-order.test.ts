import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/devkripa-tex-program-order.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/devkripa-tex-program-order/template.hbs";
import {
  buildDevKripaView,
  registerDevKripaHelpers,
} from "../src/templates/devkripa-tex-program-order/helpers";
import taxSummaryPartial from "../src/widgets/tax-summary/TaxSummaryTable.hbs";
import hsnSummaryPartial from "../src/widgets/hsn-summary/HsnSummaryTable.hbs";
import paymentTablePartial from "../src/widgets/payment-table/PaymentTable.hbs";
import invoiceStatusPartial from "../src/widgets/invoice-status/InvoiceStatus.hbs";
import { computeTaxSummary } from "../src/widgets/tax-summary/utils";
import { computeHsnSummary } from "../src/widgets/hsn-summary/utils";
import { computePaymentColumns } from "../src/widgets/payment-table/utils";
import brandingPartial from "../src/widgets/refrens-branding/RefrensBranding.hbs";
import ceresImagePartial from "../src/widgets/image/CeresImage.hbs";
import registerFormatCurrencyHelper from "../src/widgets/shared/registerFormatCurrencyHelper";
import registerTaxFlagHelpers from "../src/widgets/shared/registerTaxFlagHelpers";

type Json = Record<string, any>;

const TEMPLATE_DIR = path.join(
  __dirname,
  "../src/templates/devkripa-tex-program-order"
);

const state = (edit?: (invoice: Json) => void): Json => {
  const copy = JSON.parse(JSON.stringify(fixture));
  if (edit) edit(copy.invoice);
  return normalizeInvoiceTemplateState(copy as never) as unknown as Json;
};

const render = (edit?: (invoice: Json) => void): string =>
  template(state(edit));

const view = (edit?: (invoice: Json) => void) =>
  buildDevKripaView(state(edit)) as Json;

beforeAll(() => {
  registerDevKripaHelpers(HandlebarsRuntime);
  registerFormatCurrencyHelper(HandlebarsRuntime);
  registerTaxFlagHelpers(HandlebarsRuntime);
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

describe("devkripa-tex-program-order", () => {
  it("keeps only the allowed template files", () => {
    expect(fs.readdirSync(TEMPLATE_DIR).sort()).toEqual([
      "helpers.ts",
      "index.ts",
      "samples.json",
      "styles.css",
      "template.hbs",
      "version.json",
    ]);
  });

  it("prints the document title as typed", () => {
    expect(render()).toContain(">PROGRAM ORDER</h1>");
    expect(
      render((invoice) => {
        invoice.invoiceTitle = "Program Order";
      })
    ).toContain(">Program Order</h1>");
  });

  it("puts custom fields first and the number and date last, with the document's labels", () => {
    const labels = (
      view((invoice) => {
        invoice.customHeaders.push({ label: "Party Ref", value: "R-1" });
        invoice.dueDate = "2026-09-20";
      }).detailCells as Json[]
    ).map((cell) => cell.label);
    expect(labels.slice(0, 2)).toEqual(["MP", "Party Ref"]);
    expect(labels.slice(-2)).toEqual(["Program No", "Program Date"]);
    expect(labels).toContain("Due Date");
  });

  it("prints each item's columns as cards, quantity with its unit", () => {
    const cards = (view().programItems as Json[])[0].cards as Json[];
    expect(cards.map((card) => [card.label, card.value])).toEqual([
      ["MP Design No", "5364(FBS) 5347(DPT) 30 PANNA"],
      ["Design Category", "Kurti + Dupatta 30 Panna"],
      ["Panna Width", "30"],
      ["Base Fabric", "Giraffe"],
      ["Design Type", "Other"],
      ["Order Quantity", "60"],
    ]);
    expect(cards[5].unit).toBe("Piece");
    expect(render()).not.toContain(">Rate:");
  });

  it("shows only original images in the photo panel", () => {
    const items = view((invoice) => {
      invoice.items[0].originalImages = [];
    }).programItems as Json[];
    expect(items[0].photos).toEqual([]);
    expect(render()).toContain('class="dk-photo"');
  });

  it("prints the notes box with its label and a lone dash as text", () => {
    const html = render();
    expect(html).toContain('<span class="dk-card-label">Design Note:</span>');
    expect(view().notesPlain).toBe("-");
  });

  it("always prints the fixed note line", () => {
    expect(render((invoice) => delete invoice.notes)).toContain(
      "Please check your design number and other details against the photo once, let us know if any issue."
    );
  });

  it("maps the rest in the card style: parties, description, terms, signature, due date", () => {
    const html = render((invoice) => {
      invoice.dueDate = "2026-09-20";
      invoice.billedTo = { name: "Mill One", country: "IN", city: "Surat" };
      invoice.terms = [{ label: "Terms", terms: ["Shown term"] }];
      invoice.items[0].description = "Shown description";
      invoice.signature = "https://example.com/sign.png";
    });
    expect(html).toContain("Shown term");
    expect(html).toContain("Shown description");
    expect(html).toContain("example.com/sign.png");
    expect(html).toContain("dk-meta-dueDate");
    // Billed To is hidden for now (user, 2026-12-11).
    expect(html).not.toContain('data-role="billed-to"');
    expect(html).not.toContain("Mill One");
  });

  it("prints Billed By as the header: name, address, its fields", () => {
    const html = render();
    expect(html).toContain(
      '<p class="dk-brand-name" dir="auto">DevKripa Tex</p>'
    );
    expect(html).toContain("Shop 12, Textile Market, Ring Road");
    expect(html).toContain('<span class="dk-contact-label">Himanshu:</span>');
    expect(html).toContain('<span class="dk-contact-label">Accounts:</span>');
    // A phone number typed in a custom field never wraps.
    expect(html).toMatch(
      /<span class="dk-contact-label">Himanshu:<\/span> <span class="dk-contact-value dk-num">/
    );
  });

  it("prints totals only when the items carry a money column", () => {
    expect(render()).not.toContain('data-section="totals"');
    expect(
      render((invoice) => {
        invoice.columns.find((c: Json) => c.key === "amount").isHidden = false;
      })
    ).toContain('data-section="totals"');
  });

  it("prints one block per line item", () => {
    const html = render((invoice) => {
      invoice.items.push({ ...invoice.items[0], _id: "i2", name: "Second" });
    });
    expect(html.match(/data-section="items"/g)).toHaveLength(2);
    expect(
      html.match(/class="dk-section dk-details"|data-section="details"/g)
    ).toHaveLength(1);
  });

  it("prints the fixed note as the last thing on the document", () => {
    const html = render((invoice) => {
      invoice.signature = "https://example.com/sign.png";
    });
    const sections = [...html.matchAll(/data-section="([a-z-]+)"/g)].map(
      (match) => match[1]
    );
    expect(sections[sections.length - 1]).toBe("fixed-note");
  });

  it("orders the closing blocks: T&C, notes, attachments, additional info, signature, note", () => {
    const html = render((invoice) => {
      invoice.terms = [{ label: "Terms", terms: ["Shown term"] }];
      invoice.notes = "Use digital print.";
      invoice.attachments = ["https://example.com/order-sheet.pdf"];
      invoice.customFooters = [
        { label: "Transporter", value: "Shree Roadways" },
      ];
      invoice.signature = "https://example.com/sign.png";
    });
    const order = [
      'data-section="terms"',
      'data-section="notes"',
      'data-section="attachments"',
      'data-section="additional"',
      'data-testid="signature"',
      'data-section="fixed-note"',
    ].map((hook) => html.indexOf(hook));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
