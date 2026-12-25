import template from "./template.hbs";
import mapFitkingState from "./mapper";
import "./styles.css";

// Register widgets
import "../../widgets/date-time";
import "../../widgets/markdown-viewer";
import "../../widgets/subtotal";

import { isAppPreview, registerFitkingTemplateHelpers } from "./helpers";
import { qrSrc } from "./qrCode";

// Register custom helpers
declare const Handlebars: any;
registerFitkingTemplateHelpers(Handlebars);
Handlebars.registerHelper("qrSrc", (value: unknown) => qrSrc(value));

// The app's preview leaves the cover pages out on screen (styles.css); they still
// print from there.
if (isAppPreview(window.location.search, document.referrer)) {
  document.documentElement.setAttribute("data-fk-app-preview", "");
}

// Export template to global for main renderer to consume
window.CeresTemplateDataMapper = mapFitkingState as any;
window.CeresTemplate = template;
