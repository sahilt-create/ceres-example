import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/ttb-technologies.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/ttb-technologies/template.hbs";
import {
  buildTtbTechnologiesView,
  registerTtbTechnologiesHelpers,
  numberLabel,
  isPurchaseSide,
} from "../src/templates/ttb-technologies/helpers";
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

const TEMPLATE_DIR = path.join(__dirname, "../src/templates/ttb-technologies");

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
  buildTtbTechnologiesView(state(edit));

beforeAll(() => {
  registerTtbTechnologiesHelpers(HandlebarsRuntime);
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

const row = (rows: Json[], label: string) =>
  rows.find((entry) => entry.label.toLowerCase() === label.toLowerCase());

describe("ttb-technologies files", () => {
  it("holds only the files a template may have", () => {
    expect(fs.readdirSync(TEMPLATE_DIR).sort()).toEqual([
      "helpers.ts",
      "index.ts",
      "samples.json",
      "styles.css",
      "template.hbs",
      "version.json",
    ]);
  });
});

describe("ttb-technologies quotation", () => {
  it("prints no title, the number and the date in the first row", () => {
    const result = view();
    expect(result.title).toBe("");
    expect(result.number).toEqual({
      label: "Quotation Number",
      value: "TTB/26-27/0001",
    });
    expect(result.date?.label).toBe("Date");
  });

  it("prints the title of a renamed quotation", () => {
    expect(
      view((invoice) => {
        invoice.invoiceTitle = "Estimate";
      }).title
    ).toBe("Estimate");
  });

  it("closes the items on one TOTAL row when nothing else makes up the total", () => {
    expect(view().totals.inTable).toBe(true);
  });

  it("prints the totals in full when a discount would be lost", () => {
    const result = view((invoice) => {
      invoice.finalTotal = {
        ...invoice.finalTotal,
        discount: 50000,
        amount: 1875000,
        igst: 337500,
        total: 2212500,
      };
    });
    expect(result.totals.inTable).toBe(false);
  });

  it("states the contract price in figures and in words", () => {
    const html = render();
    expect(html).toContain("Rs. 22,71,500/-");
    expect(html).toContain("We agree to supply the above goods");
  });

  it("drops the sentence and its price when the totals are hidden", () => {
    const html = render((invoice) => {
      invoice.advanceOptions.hideTotals = true;
    });
    expect(html).not.toContain("22,71,500/-");
  });

  it("keeps an own notes heading", () => {
    expect(
      view((invoice) => {
        invoice.customLabels.notes = "Freight";
      }).statement?.title
    ).toBe("Freight");
  });
});

describe("ttb-technologies other documents", () => {
  const purchaseOrder = (invoice: Json) => {
    invoice.billType = "PURCHASEORDER";
    invoice.invoiceTitle = "Purchase Order";
    invoice.invoiceNumber = "PO-12";
    invoice.customLabels = {};
    [invoice.billedBy, invoice.billedTo] = [invoice.billedTo, invoice.billedBy];
  };

  it("keeps the own business in the letterhead of a purchase order", () => {
    const own = view().letterhead?.name;
    const result = view(purchaseOrder);
    expect(own).toBeTruthy();
    expect(result.letterhead?.name).toBe(own);
    expect(result.number?.label).toBe("Purchase Order Number");
    expect(result.totals.inTable).toBe(false);
    expect(render(purchaseOrder)).not.toContain("We agree to supply");
  });

  it("numbers an expenditure by its expense number, the vendor's bill below", () => {
    const result = view((invoice) => {
      invoice.isExpenditure = true;
      invoice.billType = "INVOICE";
      invoice.expenseNumber = "EXP-0031";
      invoice.invoiceNumber = "V-7";
      invoice.customLabels = {};
    });
    expect(result.number).toEqual({
      label: "Expense Number",
      value: "EXP-0031",
    });
    expect(result.rows.map((entry: Json) => entry.value)).toContain("V-7");
  });

  it("prints a custom field's label without its own colon", () => {
    const result = view((invoice) => {
      invoice.customHeaders = [{ label: "PORT OF LOADING:", value: "Kolkata" }];
    });
    expect(row(result.rows, "PORT OF LOADING")?.value).toBe("Kolkata");
  });

  it("moves a specification table under the item once the figures crowd it", () => {
    const table = "|DESCRIPTION||\n|---|---|\n|MODEL NUMBER|X-1|";
    const withTable = (invoice: Json) => {
      invoice.items = [{ ...invoice.items[0], description: table }];
    };
    const inline = view(withTable).table.rows[0] as Json;
    expect(inline.detailInline).toBe(true);
    const wide = view((invoice) => {
      withTable(invoice);
      invoice.columns = invoice.columns.map((column: Json) => ({
        ...column,
        isHidden: false,
      }));
    }).table;
    expect(wide.header).toHaveLength(7);
    expect(wide.rows[0]).toMatchObject({
      detailInline: false,
      detailRow: true,
      detailSpansAll: true,
    });
  });
});

describe("ttb-technologies terms and labels", () => {
  it("ticks a term's own points under it", () => {
    const result = view((invoice) => {
      invoice.terms = [
        {
          label: "Terms",
          terms: ["Pay first", "WARRANTY :", "\u2713 one\n\u2713 two"],
        },
      ];
    });
    const { items } = result.terms[0];
    expect(items).toHaveLength(2);
    expect(items[1].points).toEqual(["one", "two"]);
  });

  it("spells the number out", () => {
    expect(numberLabel("Quotation No")).toBe("Quotation Number");
    expect(numberLabel("Invoice No.")).toBe("Invoice Number");
    expect(numberLabel("Ref")).toBe("Ref");
  });

  it("knows which side the own business is on", () => {
    expect(isPurchaseSide({ billType: "QUOTATION" })).toBe(false);
    expect(isPurchaseSide({ billType: "PURCHASEORDER" })).toBe(true);
    expect(isPurchaseSide({ isExpenditure: true })).toBe(true);
  });

  it("prints no empty bank, terms or notes box", () => {
    const html = render((invoice) => {
      delete invoice.bankAccount;
      delete invoice.terms;
      delete invoice.signature;
      invoice.notes = "";
      invoice.billType = "INVOICE";
    });
    ["terms", "bank", "notes"].forEach((name) =>
      expect(html).not.toContain(`data-section="${name}"`)
    );
  });
});
