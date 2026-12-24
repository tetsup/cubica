import "./style.css";

// The HTML shell intentionally does not import @cubica/engine yet.
// Keep the viewport element as the future renderer mount point.
const viewport = document.querySelector<HTMLElement>(".viewport-frame");

if (!viewport) {
  throw new Error("The demo viewport element is missing.");
}

viewport.dataset.engine = "not-connected";
