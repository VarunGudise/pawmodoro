// Decides what to do with a page. Pure functions: no Chrome calls, so they are easy to test.

import { NEVER_CHECK } from "./config.js";

/** The site name of a normal web page, or null for chrome:// pages, files and so on. */
export function domainOf(url) {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "http:" && protocol !== "https:") return null;
    return hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/** True for the site itself and its subdomains, but not lookalikes such as notreddit.com. */
export function matchesAny(domain, sites) {
  return sites.some((site) => domain === site || domain.endsWith(`.${site}`));
}

/** Turns what someone typed or pasted into a site name, or null if it is not one. */
export function cleanSite(text) {
  const typed = text.trim().toLowerCase();
  if (!typed) return null;
  const domain = domainOf(/^https?:\/\//.test(typed) ? typed : `https://${typed}`);
  return domain && domain.includes(".") ? domain : null;
}

/** Removes counters like "(3) " so the same page keeps the same title. */
export function cleanTitle(title) {
  return (title ?? "").replace(/^\(\d+\+?\)\s*/, "").trim().slice(0, 300);
}

/**
 * Returns { action, why }.
 *   allow: leave the page alone
 *   block: show the block page
 *   check: ask the server whether the page fits the goal
 */
export function decide({ url, title, settings, session }) {
  const domain = domainOf(url);
  if (!session || session.status !== "focusing" || !domain) return { action: "allow", why: "idle" };

  const overridden = session.overrides.some(
    (item) => item.domain === domain && (item.title === null || item.title === cleanTitle(title)),
  );
  if (overridden) return { action: "allow", why: "override" };
  if (matchesAny(domain, settings.allow)) return { action: "allow", why: "allow-list" };
  if (matchesAny(domain, settings.block)) return { action: "block", why: "block-list" };
  if (!settings.smartChecks) return withoutSmartCheck(domain, settings);
  if (matchesAny(domain, NEVER_CHECK)) return { action: "allow", why: "private" };
  return { action: "check", why: "smart" };
}

/** Used when smart checks are off, and as the fallback when the server cannot answer. */
export function withoutSmartCheck(domain, settings) {
  return matchesAny(domain, settings.depends)
    ? { action: "block", why: "depends-list" }
    : { action: "allow", why: "unlisted" };
}
