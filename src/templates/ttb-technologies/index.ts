import template from "./template.hbs";
import { normalizeInvoiceTemplateState } from "../../main/invoiceTemplateNormalization";
import {
  registerTtbTechnologiesHelpers,
  registerTtbTechnologiesImages,
  registerTtbTechnologiesThemeContrast,
  registerTtbTechnologiesPrint,
  registerTtbTechnologiesWords,
  setTtbTechnologiesStylesheetText,
  withGstColumnLabels,
  withMoneyDefaults,
  withRefrensDefaults,
  withTemplateSettings,
} from "./helpers";
// eslint-disable-next-line import/no-duplicates
import "./styles.css";
// The same CSS as text, for print measurements (helpers withReadableStylesheet).
// eslint-disable-next-line import/no-duplicates
import ttbTechnologiesCss from "./styles.css?raw";
// Register only the widgets template.hbs uses.
import "../../widgets/date-time";
import "../../widgets/markdown-viewer";
import "../../widgets/currency-format";
import "../../widgets/image";
import "../../widgets/subtotal";
import "../../widgets/tax-summary";
import "../../widgets/hsn-summary";
import "../../widgets/payment-table";
import "../../widgets/invoice-status";
import "../../widgets/phone-number";
import "../../widgets/refrens-branding";
import "../../widgets/watermark";

setTtbTechnologiesStylesheetText(ttbTechnologiesCss);
registerTtbTechnologiesHelpers(window.Handlebars);
registerTtbTechnologiesPrint();
registerTtbTechnologiesImages();
registerTtbTechnologiesThemeContrast();
registerTtbTechnologiesWords();

// Export template to global for main renderer to consume
// Host template settings onto the document, the shared normalizer, then the document's
// decimal places made explicit (helpers.ts).
window.CeresTemplateDataMapper = ((
  payload: Parameters<typeof normalizeInvoiceTemplateState>[0]
) =>
  withMoneyDefaults(
    normalizeInvoiceTemplateState(
      withGstColumnLabels(withRefrensDefaults(withTemplateSettings(payload)))
    )
  )) as any;
window.CeresTemplate = template;
