import "./soft-ui.css";
import "./styles.css";
import "./vantage-scan/hubs.css";
// The tool strip, related-links strip and hub chips are used on standalone pages too
// (ToolStrip in /scouting, /inventory, /help …). Loaded only by hubs, those pages drew
// the chips as bare browser buttons (2px outset black). Every selector in it is scoped.
import "./product-hub.css";
// Last on purpose: vantage-chrome.css restyles the same selectors soft-ui.css
// defines (.soft-topbar, .soft-island, .soft-drawer) at equal specificity, so
// it has to come after them to win. Tokens live in vantage-fluid.css, loaded
// from the root layout so marketing routes get the easing curves too.
import "./vantage-chrome.css";
// Shared shell layout refinements and mobile shortcuts.
import "./app-rail.css";
// Final visual pass: calm spacing and soft depth, using the shared palette. Product half only —
// its marketing twin lives in marketing-styles.ts so neither sheet is in two chunk groups.
import "./apple-polish-product.css";
// Toast and disclosure entrances, on the shared motion tokens.
import "./product-motion.css";
// The complete product material system, including desktop navigation.
import "./macos-product.css";
// After macos-product.css on purpose: press feedback, the sliding segment and rows easing in.
import "./motion-polish.css";
// Last: the design and accessibility pass (field boundaries, contrast, touch targets, bottom bar).
import "./shell-clarity.css";
// After everything: the menus (four-place dock, workspace list, bottom toolbar).
import "./menu-polish.css";
// No row of cross-links under page titles (everything they linked is in tabs, the menu or search).
import "./header-strips.css";
// After the menus: the search palette, "Your apps" (menu, sidebar) and its editor.
import "./nav-pins-search.css";
// Shared navigation consolidation and the focused Ask AI workspace.
import "./interface-polish.css";
// Last of all: the button system (tiers, control tokens, the destructive tone).
import "./button-system.css";
// After the button system: the five places settle the shell (sidebar, bottom bar, search or ask).
import "./five-places.css";
// Last: iPhone and touch screens (the top bar, section control, search Cancel).
import "./iphone.css";
// iOS-drawn controls: sliders, and the glass phone top bar.
import "./apple-controls.css";
// Every button as iOS draws them: filled, gray, plain, red; capsules; instant taps.
import "./apple-buttons.css";

/** Side-effect module: product shells import this so marketing routes do not. */
export {};
