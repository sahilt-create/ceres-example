import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/commercial-invoice.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/commercial-invoice/template.hbs";
import {
  buildCommercialInvoiceView,
  registerCommercialInvoiceHelpers,
  foreignAmountInWords,
  longNotes,
  captionLines,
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
    // Each box is titled with the business's own field label.
    expect(ex.exporterRef).toEqual({
      title: "Exporter's Ref",
      value: "9900112233",
    });
    expect(ex.contract).toEqual({
      title: "Contract No. & Date",
      value: "26-27/BUYER/P001 DATED 17.06.2026",
    });
    expect(ex.customInvoice.value).toBe("");
    expect(ex.consignee?.title).toBe("Consignee");
    expect(ex.consignee?.name).toBe("TO ORDER");
    expect(ex.buyer?.title).toBe("Buyer (if other than consignee)");
    expect(ex.notifyParty.value).toBe("Sample Bank\nDakar Branch");
    expect(ex.billOfLading).toEqual({
      title: "Bill of Lading No. & Date",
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
    // "PORT OF DISCHARGE:" keeps its own wording, less the colon.
    expect(ex.ports.map((box) => box.title)).toEqual([
      "Vessel / Voyage",
      "Port of Loading",
      "PORT OF DISCHARGE",
      "Final Destination",
    ]);
    expect(ex.countries.map((box) => [box.title, box.value])).toEqual([
      ["Country of Origin", "INDIA"],
      ["Country of Final Destination", "SENEGAL"],
    ]);
    expect(ex.terms).toEqual([
      { title: "Terms of Delivery", value: "CIF DAKAR, SENEGAL" },
      { title: "Terms of Payment", value: "AVALIZED DRAFT BY ACCEPTABLE BANK" },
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
      title: "Bill of Lading No. & Date",
      number: "BL-9 DATED 01.10.2026",
      date: "",
    });
    expect(ex.ports[0]).toMatchObject({
      title: "Vessel/Voyage",
      value: "MV OTHER",
    });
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
  it("puts the first two of the business's own columns before the description, the rest in Refrens order", () => {
    const keys = view().table.header.map((cell) => cell.key);
    expect(keys.slice(0, 3)).toEqual(["marks", "packages", "name"]);
    expect(render()).not.toContain("ci-col-serial");
  });

  it("prints the net and gross weight inside the line item, as Refrens sends them", () => {
    const { table } = view();
    const keys = table.header.map((cell) => cell.key);
    // Not as columns: inside the item, under the description.
    expect(keys).not.toContain("w8net");
    expect(keys).not.toContain("w9gross");
    const rows = table.rows as Json[];
    expect(rows[0].weights).toEqual([
      { label: "Each Bag Net Weight", value: "50" },
      { label: "Each Bag Gross Weight", value: "50.16" },
    ]);
    expect(rows[1].weights).toEqual([
      { label: "Each Bag Net Weight", value: "25" },
      { label: "Each Bag Gross Weight", value: "25.1" },
    ]);
    const html = render();
    expect(html.match(/data-testid="item-weights"/g)).toHaveLength(2);
    const first = html.slice(
      html.indexOf('data-testid="item-weights"'),
      html.indexOf("</div>", html.indexOf('data-testid="item-weights"'))
    );
    expect(first).toContain("Each Bag Net Weight");
    expect(first).toContain(">50<");
    expect(first).toContain(">50.16<");
  });

  it("keeps a weight column the business hides hidden, and reads an item custom field", () => {
    const rows = view((invoice) => {
      invoice.columns.forEach((column: Json) => {
        if (column.key === "w9gross") column.isHidden = true;
      });
      delete invoice.items[0].custom;
      invoice.items[0].customFields = [
        { label: "Each Bag Net Weight", value: "50" },
        { label: "Each Bag Gross Weight", value: "50.16" },
      ];
    }).table.rows as Json[];
    expect(rows[0].weights).toEqual([
      { label: "Each Bag Net Weight", value: "50" },
    ]);
    expect(rows[1].weights.map((line: Json) => line.value)).toEqual(["25"]);
  });

  it("prints the HS code under the business's label on an invoice without GST", () => {
    const v = view((invoice) => {
      invoice.taxType = "GLOBAL";
      const hsn = invoice.columns.find((column: Json) => column.key === "hsn");
      hsn.label = "HS Code";
      hsn.isHidden = false;
      invoice.items.forEach((item: Json) => {
        item.hsn = "10063019";
      });
    });
    const header = v.table.header.map((cell) => cell.key);
    expect(header).toContain("hsn");
    expect(header.indexOf("hsn")).toBe(header.indexOf("quantity") - 1);
    expect(
      JSON.stringify(
        (v.table.header.find((cell) => cell.key === "hsn") as Json).labelParts
      )
    ).toContain("HS Code");
    const hidden = view((invoice) => {
      invoice.taxType = "GLOBAL";
      invoice.columns.find((column: Json) => column.key === "hsn").isHidden =
        true;
      invoice.items.forEach((item: Json) => {
        item.hsn = "10063019";
      });
    });
    expect(hidden.table.header.map((cell) => cell.key)).not.toContain("hsn");
  });

  it("takes the sample's short weight labels (Net. Wt, Gr. Wt) into the line item too", () => {
    const v = view((invoice) => {
      invoice.columns.push(
        { key: "c7netwt", label: "Net. Wt", isHidden: false },
        { key: "c8grwt", label: "Gr. Wt", isHidden: false }
      );
      invoice.items[0].custom = {
        ...invoice.items[0].custom,
        c7netwt: "1000.000",
        c8grwt: "1003.200",
      };
    });
    const keys = v.table.header.map((cell) => cell.key);
    expect(keys).not.toContain("c7netwt");
    expect(keys).not.toContain("c8grwt");
    const row = v.table.rows[0] as Json;
    // The line's weights sit in the Quantity cell, the bag weights stay under the description.
    expect(row.weights.map((line: Json) => line.label)).toEqual([
      "Each Bag Net Weight",
      "Each Bag Gross Weight",
    ]);
    expect(
      row.cells.find((cell: Json) => cell.key === "quantity").weights
    ).toEqual([
      { label: "Net. Wt", value: "1000.000" },
      { label: "Gr. Wt", value: "1003.200" },
    ]);
  });

  it("prints Gr. Wt under the quantity, and under the description when Quantity is hidden", () => {
    const add = (invoice: Json) => {
      invoice.columns.push({ key: "c8grwt", label: "Gr. Wt", isHidden: false });
      invoice.items[0].custom = {
        ...invoice.items[0].custom,
        c8grwt: "1003.200",
      };
    };
    const html = render(add);
    const at = html.indexOf('data-testid="line-weights"');
    expect(at).toBeGreaterThan(-1);
    const cell = html.slice(
      html.lastIndexOf("<td", at),
      html.indexOf("</td>", at)
    );
    expect(cell).toContain('data-label="Quantity"');
    expect(cell).toMatch(/Gr\. Wt[\s\S]*1003\.200/);
    const hidden = view((invoice) => {
      add(invoice);
      invoice.columns.forEach((column: Json) => {
        if (column.key === "quantity") column.isHidden = true;
      });
    }).table.rows[0] as Json;
    expect(hidden.weights.map((line: Json) => line.label)).toContain("Gr. Wt");
  });

  it("prints every heading, value and figure exactly as Refrens sends it", () => {
    const rows = view().table.rows as Json[];
    const cell = (row: Json, key: string) =>
      row.cells.find((item: Json) => item.key === key).value;
    expect(cell(rows[0], "marks")).toBe("BRAND Y");
    expect(cell(rows[0], "amount")).toContain("€");
    // No text or figure of the template's own in the table.
    const html = render();
    const items = html.slice(
      html.indexOf('data-section="items"'),
      html.indexOf("ceres-subtotal-row")
    );
    expect(items).toContain("BRAND Y");
    expect(items).toContain("Each Bag Gross Weight");
    [
      "Bag marking",
      "Gr. Wt",
      "Net. Wt",
      "HS Code :",
      "KGS",
      "1,003.200",
    ].forEach((made) => expect(items).not.toContain(made));
  });
});

describe("Commercial Invoice — Refrens' HSN and unit settings", () => {
  // An Indian GST tax invoice: Refrens shows HSN only there.
  const indian = (invoice: Json) => {
    invoice.owner = { ...(invoice.owner || {}), country: "IN" };
    invoice.billedBy = { ...(invoice.billedBy || {}), country: "IN" };
    invoice.taxType = "INDIA";
    invoice.invoiceType = "INVOICE";
  };
  const withOptions = (options: Json) => (invoice: Json) => {
    indian(invoice);
    invoice.advanceOptions = { ...(invoice.advanceOptions || {}), ...options };
  };
  const keys = (options: Json) =>
    view(withOptions(options)).table.header.map((cell) => cell.key);
  const itemsHtml = (options: Json) => {
    const html = render(withOptions(options));
    return html.slice(
      html.indexOf('data-section="items"'),
      html.indexOf("ceres-subtotal-row")
    );
  };

  it("HSN column view Split: HSN in its own column", () => {
    expect(keys({ hsnView: "SPLIT" })).toContain("hsn");
  });

  it("HSN column view Merge: HSN under the item name, no column", () => {
    expect(keys({ hsnView: "MERGE" })).not.toContain("hsn");
    expect(itemsHtml({ hsnView: "MERGE" })).toContain("10063019");
  });

  it("Show Unit Separate column: a Unit column", () => {
    expect(keys({ unitColumn: "SEPARATE_COLUMN" })).toContain("unit");
  });

  it("Show Unit Merge with quantity: the unit beside the quantity, no column", () => {
    const options = { unitColumn: "MERGE_WITH_QUANTITY" };
    expect(keys(options)).not.toContain("unit");
    const rows = view(withOptions(options)).table.rows as Json[];
    expect(
      rows[0].cells.find((cell: Json) => cell.key === "quantity").value
    ).toMatch(/1,000\s*\(MT\)/);
  });

  it("Show Unit Merge with name: the unit with the item name, no column", () => {
    const options = { unitColumn: "MERGE_WITH_NAME" };
    expect(keys(options)).not.toContain("unit");
    expect(itemsHtml(options)).toMatch(/MT/);
  });

  it("the weights stay inside the line item under every setting", () => {
    ["SEPARATE_COLUMN", "MERGE_WITH_QUANTITY", "MERGE_WITH_NAME"].forEach(
      (unitColumn) =>
        ["DEFAULT", "MERGE", "SPLIT"].forEach((hsnView) => {
          const v = view(withOptions({ unitColumn, hsnView }));
          expect((v.table.rows[0] as Json).weights).toHaveLength(2);
          expect(v.table.header.map((cell) => cell.key).slice(0, 3)).toEqual([
            "marks",
            "packages",
            "name",
          ]);
        })
    );
  });
});

describe("Commercial Invoice — totals and closing", () => {
  it("keeps Refrens' own labels for the grand total, the words and the notes", () => {
    const plain = view();
    const grand = (v: ReturnType<typeof view>) =>
      (v.totals.rows as Json[]).find((row) => row.isGrand)?.label;
    expect(grand(plain)).not.toBe("Payment in EUR");
    expect(plain.words?.label).not.toBe("Amount Chargeable (in words)");
    const named = view((invoice) => {
      invoice.customLabels.total = "Payment in EUR";
      invoice.customLabels.totalInWords = "Amount Chargeable (in words)";
      invoice.customLabels.notes = "Declaration";
    });
    expect(grand(named)).toBe("Payment in EUR");
    expect(named.words?.label).toBe("Amount Chargeable (in words)");
    expect(named.notes?.title).toBe("Declaration");
  });

  it("closes with the Additional Notes (the declaration) beside the signature box", () => {
    const v = view();
    expect(v.closing).toEqual({
      show: true,
      longNotes: false,
      signatory: "Northwind Exports Pte. Ltd.",
    });
    const html = render();
    const closing = html.slice(html.indexOf('data-section="closing"'));
    expect(closing).toContain("We declare that this invoice");
    expect(closing).toContain("ci-signatory");
  });

  it("spells the amount to the document's decimal places and never drops the fraction", () => {
    expect(foreignAmountInWords(572500, "EUR", 2)).toBe(
      "Five Hundred Seventy Two Thousand Five Hundred Euros Only"
    );
    expect(foreignAmountInWords(1.01, "GBP", 2)).toBe(
      "One Pound And One Penny Only"
    );
    expect(foreignAmountInWords(1500.25, "KWD", 3)).toBe(
      "One Thousand Five Hundred Dinars And Two Hundred Fifty Fils Only"
    );
    expect(foreignAmountInWords(1.25, "OMR", 3)).toBe(
      "One Rial And Two Hundred Fifty Baisa Only"
    );
    expect(foreignAmountInWords(99.99, "MXN", 2)).toBe(
      "Ninety Nine MXN And 99/100 Only"
    );
    expect(foreignAmountInWords(1500, "JPY", 0)).toBe(
      "One Thousand Five Hundred Yen Only"
    );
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

  it("prints a long declaration as running text, a short one beside the signature", () => {
    expect(
      longNotes("We declare that this Invoice shows the actual price.")
    ).toBe(false);
    expect(
      longNotes(
        Array.from({ length: 12 }, (_, i) => `${i + 1}. Clause`).join("\n")
      )
    ).toBe(true);
    expect(longNotes("x".repeat(701))).toBe(true);
    const css = fs.readFileSync(
      path.join(__dirname, "../src/templates/commercial-invoice/styles.css"),
      "utf8"
    );
    // One text size, black text, labels bold, no variable Google font (Type 3 in a PDF).
    expect(css).not.toContain("fonts.googleapis.com/css2");
    expect(css).toMatch(/--ci-font-size-title: 13px/);
    expect(css).toMatch(/--ci-ink: #000/);
  });

  it("underlines a custom column's caption ending in a colon, as in the sample", () => {
    expect(captionLines("BAG MARKING : BRAND Y")).toEqual([
      { caption: "BAG MARKING :", rest: " BRAND Y" },
    ]);
    expect(captionLines("BAG MARKING :\nBRAND X")).toEqual([
      { caption: "BAG MARKING :", rest: "" },
      { caption: "", rest: "BRAND X" },
    ]);
    expect(captionLines("LOADED AT 10:30")).toBeNull();
    expect(captionLines("https://example.com")).toBeNull();
    const html = render((invoice) => {
      const marks = (invoice.columns as Json[]).find(
        (column) => column.key === "marks"
      ) as Json;
      marks.type = "TEXT";
      const items = invoice.items as Json[];
      items[0].marks = "BAG MARKING :\nBRAND Y";
    });
    expect(html).toMatch(
      /<span class="ci-col-caption" data-testid="col-caption">BAG MARKING :<\/span><br \/>BRAND Y/
    );
    // Standard columns never get one.
    expect(html.match(/data-testid="col-caption"/g)).toHaveLength(1);
  });
});
