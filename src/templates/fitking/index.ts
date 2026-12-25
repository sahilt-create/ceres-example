import template from "./template.hbs";
import mapFitkingState from "./mapper";
import "./styles.css";

// Register widgets
import "../../widgets/date-time";
import "../../widgets/markdown-viewer";
import "../../widgets/subtotal";

import {
  isAppEditMessage,
  isAppPreview,
  registerFitkingTemplateHelpers,
} from "./helpers";
import { qrSrc } from "./qrCode";

// Register custom helpers
declare const Handlebars: any;
registerFitkingTemplateHelpers(Handlebars);
Handlebars.registerHelper("qrSrc", (value: unknown) => qrSrc(value));

// The app's preview leaves the cover pages out on screen (styles.css); they still
// print from there. The frame gets its width, and any live edit, after this runs.
let sentEdit = false;
const markAppPreview = () =>
  document.documentElement.toggleAttribute(
    "data-fk-app-preview",
    isAppPreview({
      search: window.location.search,
      referrer: document.referrer,
      frameWidth: window.innerWidth,
      sentEdit,
    })
  );
markAppPreview();
window.addEventListener("resize", markAppPreview);
window.addEventListener("message", (event) => {
  if (event.source !== window.parent || !isAppEditMessage(event.data)) return;
  sentEdit = true;
  markAppPreview();
});

// Export template to global for main renderer to consume
window.CeresTemplateDataMapper = mapFitkingState as any;
window.CeresTemplate = template;
