// Shared classes for text-like controls (UI_SPEC §3: inputs 40 px, radius --r-sm).
export const INPUT_BASE =
  "h-10 w-full rounded-sm border border-line bg-bg px-3 text-[14px] text-text " +
  "placeholder:text-muted transition-colors duration-150 ease-out hover:border-muted " +
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line " +
  "aria-[invalid=true]:border-loss " +
  // Phone: touch target, and 16 px text so the web view doesn't zoom in on focus.
  "max-md:h-12 max-md:text-[16px]";

/** Phone: a link or small button gets a touch target of at least 48 x 48 px (A1-04). */
export const TAP_TARGET = "max-md:inline-flex max-md:min-h-12 max-md:min-w-12 max-md:items-center";
