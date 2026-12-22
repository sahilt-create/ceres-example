import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/commercial-invoice.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/commercial-invoice/template.hbs";
import {
  buildCommercialInvoiceView,
  registerCommercialInvoiceHelpers,
} from "../src/templates/commercial-invoice/helpers";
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
  "../src/templates/commercial-invoice"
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
  buildCommercialInvoiceView(state(edit));

beforeAll(() => {
  registerCommercialInvoiceHelpers(HandlebarsRuntime);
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

describe("Commercial Invoice — export header boxes", () => {
  it("fills each box from Refrens' own fields and the custom header fields by label", () => {
    const ex = view().export;
    expect(ex.exporter?.title).toBe("Exporter");
    expect((ex.exporter as Json).name).toBe("Northwind Exports Pte. Ltd.");
    expect(ex.document).toMatchObject({
      label: "Invoice No. & Date",
      number: "EXP/26-27/014",
    });
    expect(ex.exporterRef).toBe("9900112233");
    expect(ex.contract).toBe("26-27/BUYER/P001 DATED 17.06.2026");
    expect(ex.customInvoice).toBe("");
    expect(ex.consignee?.title).toBe("Consignee");
    expect(ex.consignee?.name).toBe("TO ORDER");
    expect(ex.buyer?.title).toBe("Buyer (if other than consignee)");
    expect(ex.notifyParty).toBe("Sample Bank\nDakar Branch");
    expect(ex.billOfLading).toEqual({
      number: "PART BL/EX-01, BL/EX-02",
      date: "2026-09-17T00:00:00.000Z",
    });
    // Labels match whatever their case or punctuation ("PORT OF DISCHARGE:").
    expect(
      Object.fromEntries(ex.ports.map((box) => [box.key, box.value]))
    ).toEqual({
      vessel: "MV EXAMPLE STAR",
      portLoading: "KAKINADA, INDIA",
      portDischarge: "DAKAR, SENEGAL",
      finalDestination: "SENEGAL",
    });
    expect(ex.countries.map((box) => box.value)).toEqual(["INDIA", "SENEGAL"]);
    expect(ex.terms).toEqual([
      "CIF DAKAR, SENEGAL",
      "AVALIZED DRAFT BY ACCEPTABLE BANK",
    ]);
  });

  it("prints a header field with any other label under the document details, never drops it", () => {
    const ex = view().export;
    expect(ex.details.map((row) => [row.label, row.value])).toEqual([
      ["Lot Code", "LOT-7"],
    ]);
    expect(render()).toContain("Lot Code");
  });

  it("falls back to custom fields for Bill of Lading and Vessel without transport details", () => {
    const ex = view((invoice) => {
      delete invoice.transportDetails;
      invoice.customHeaders.push(
        { label: "Bill of Lading No. & Date", value: "BL-9 DATED 01.10.2026" },
        { label: "Vessel/Voyage", value: "MV OTHER" }
      );
    }).export;
    expect(ex.billOfLading).toEqual({
      number: "BL-9 DATED 01.10.2026",
      date: "",
    });
    expect(ex.ports[0].value).toBe("MV OTHER");
  });

  it("keeps the business's own party labels", () => {
    const ex = view((invoice) => {
      invoice.customLabels.shippedTo = "Ship To Party";
      invoice.customLabels.billedTo = "Bill To";
    }).export;
    expect(ex.consignee?.title).toBe("Ship To Party");
    expect(ex.buyer?.title).toBe("Buyer (if other than consignee)");
  });

  it("drops a row whose halves are both empty, keeps a blank half beside a filled one", () => {
    const html = render((invoice) => {
      invoice.customHeaders = [];
      delete invoice.transportDetails;
    });
    expect(html).not.toContain('data-role="delivery-terms"');
    expect(html).toContain('data-role="notify-party"');
    expect(html).not.toContain(">Notify Party<");
  });
});

describe("Commercial Invoice — item table", () => {
  it("puts the business's own columns first, no serial or HSN column, units under the headings", () => {
    const { table } = view();
    expect(table.header.map((cell) => cell.key)).toEqual([
      "marks",
      "packages",
      "name",
      "quantity",
      "rate",
      "amount",
    ]);
    expect(
      Object.fromEntries(table.header.map((cell) => [cell.key, cell.sub]))
    ).toMatchObject({
      quantity: "MT · Net. Wt",
      rate: "EUR/MT",
      amount: "EUR",
    });
    const html = render();
    expect(html).not.toContain("ci-col-serial");
    expect(html).not.toContain('data-col="hsn"');
  });

  it("prints the bag marking caption, HS code, gross weight and each bag's weights in the item", () => {
    const rows = view().table.rows as Json[];
    const first = rows[0];
    expect(first.cells[0]).toMatchObject({
      value: "BRAND Y",
      caption: "Bag marking :",
    });
    // Figures without the symbol: the headings carry the currency.
    expect(first.cells.find((cell: Json) => cell.key === "amount").value).toBe(
      "380,000.00"
    );
    expect(first.hsCode).toBe("10063019");
    expect(
      first.cells.find((cell: Json) => cell.key === "quantity").extra
    ).toEqual({
      label: "Gr. Wt",
      value: "1,003.200",
    });
    expect(first.fieldLines).toEqual([
      { label: "Each Bag Net Weight", value: "50.000 KGS" },
      { label: "Each Bag Gross Weight", value: "50.160 KGS" },
    ]);
    expect(
      rows[1].cells.find((cell: Json) => cell.key === "quantity").extra.value
    ).toBe("502.000");
    const html = render();
    expect(html).toContain("HS Code :");
    expect(html.match(/data-testid="item-field-row"/g)).toHaveLength(4);
  });

  it("reads bag weights from custom columns filled from inventory (item.custom), shown or hidden", () => {
    const { table } = view((invoice) => {
      invoice.columns.push(
        { key: "k1net", label: "Each Bag Net Weight", dataType: "text" },
        {
          key: "k2gross",
          label: "Each Bag Gross Weight",
          dataType: "text",
          isHidden: true,
        }
      );
      invoice.items.forEach((item: Json) => {
        delete item.customFields;
      });
      invoice.items[0].custom = { k1net: "50", k2gross: "50.16" };
    });
    expect(table.header.map((cell) => cell.key)).not.toContain("k1net");
    const first = table.rows[0] as Json;
    expect(first.fieldLines).toEqual([
      { label: "Each Bag Net Weight", value: "50.000 KGS" },
      { label: "Each Bag Gross Weight", value: "50.160 KGS" },
    ]);
    expect(
      first.cells.find((cell: Json) => cell.key === "quantity").extra.value
    ).toBe("1,003.200");
  });

  it("leaves the gross weight out when a bag weight is missing", () => {
    const rows = view((invoice) => {
      invoice.items[0].customFields.pop();
    }).table.rows as Json[];
    expect(
      rows[0].cells.find((cell: Json) => cell.key === "quantity").extra
    ).toBeNull();
  });
});

describe("Commercial Invoice — totals and closing", () => {
  it("labels the grand total Payment in <currency> and the words Amount Chargeable", () => {
    const v = view();
    const grand = (v.totals.rows as Json[]).find((row) => row.isGrand);
    expect(grand?.label).toBe("Payment in EUR");
    expect(v.words?.label).toBe("Amount Chargeable (in words)");
  });

  it("closes with Declaration (the Additional Notes) beside the signature box", () => {
    const v = view();
    expect(v.notes?.title).toBe("Declaration");
    expect(v.closing).toEqual({
      show: true,
      signatory: "Northwind Exports Pte. Ltd.",
    });
    const html = render();
    const closing = html.slice(html.indexOf('data-section="closing"'));
    expect(closing).toContain("We declare that this invoice");
    expect(closing).toContain("ci-signatory");
    // A notes label the business set is kept; a blank one reads Declaration.
    expect(
      view((invoice) => {
        invoice.customLabels.notes = "Remarks";
      }).notes?.title
    ).toBe("Remarks");
    expect(
      view((invoice) => {
        invoice.customLabels.notes = "";
      }).notes?.title
    ).toBe("Declaration");
  });

  it("prints no signatory without a signature", () => {
    const html = render((invoice) => {
      delete invoice.signature;
    });
    expect(html).not.toContain("ci-signatory");
    expect(html).toContain('data-section="closing"');
  });
});

describe("Commercial Invoice — files", () => {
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
    ["Northwind", "Sample Buyer", "EXAMPLE STAR", "9900112233"].forEach(
      (sample) => expect(code).not.toContain(sample)
    );
  });
});
