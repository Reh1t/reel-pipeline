// Kept apart from brand-kit.mjs: project.mjs needs it, and brand-kit.mjs loads project.mjs.
const STORE_HOSTS = new Set(["play.google.com", "apps.apple.com"]);

/** An app-store listing: its styles, fonts and logos are the store's, never the product's. */
export function isStorePage(url) {
  try {
    return STORE_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}
