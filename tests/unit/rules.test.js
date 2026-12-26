import assert from "node:assert/strict";
import test from "node:test";
import { cleanSite, cleanTitle, decide, domainOf, matchesAny } from "../../extension/lib/rules.js";

const settings = {
  allow: ["docs.google.com", "good.com"],
  block: ["google.com", "reddit.com", "good.com"],
  depends: ["youtube.com"],
  smartChecks: true,
};
const session = { status: "focusing", overrides: [] };
const actionFor = (url, changes = {}) =>
  decide({ url, title: "Title", settings, session, ...changes }).action;

test("only normal web pages have a domain", () => {
  assert.equal(domainOf("https://www.reddit.com/r/all"), "reddit.com");
  for (const url of ["chrome://settings", "file:///a", "javascript:alert(1)", "", undefined]) {
    assert.equal(domainOf(url), null);
  }
});

test("subdomains match but lookalikes don't", () => {
  assert.equal(matchesAny("old.reddit.com", ["reddit.com"]), true);
  assert.equal(matchesAny("notreddit.com", ["reddit.com"]), false);
  assert.equal(matchesAny("reddit.com.evil.net", ["reddit.com"]), false);
});

test("lists decide first, and allow beats block", () => {
  assert.equal(actionFor("https://reddit.com"), "block");
  assert.equal(actionFor("https://docs.google.com/x"), "allow");
  assert.equal(actionFor("https://good.com"), "allow");
  assert.equal(actionFor("https://youtube.com/watch"), "check");
});

test("without smart checks, depends sites are blocked and unknown sites are open", () => {
  const plain = { settings: { ...settings, smartChecks: false } };
  assert.equal(actionFor("https://youtube.com", plain), "block");
  assert.equal(actionFor("https://unknown.org", plain), "allow");
});

test("nothing is blocked without a session or on a break", () => {
  assert.equal(actionFor("https://reddit.com", { session: null }), "allow");
  assert.equal(
    actionFor("https://reddit.com", { session: { ...session, status: "break" } }),
    "allow",
  );
});

test("private sites are never sent for a check", () => {
  assert.equal(actionFor("https://mail.yahoo.com/inbox"), "allow");
  assert.equal(actionFor("https://secure.chase.com"), "allow");
});

test("an override covers one page or a whole site", () => {
  const page = { session: { ...session, overrides: [{ domain: "youtube.com", title: "Cells" }] } };
  assert.equal(actionFor("https://youtube.com", { ...page, title: "(2) Cells" }), "allow");
  assert.equal(actionFor("https://youtube.com", { ...page, title: "Games" }), "check");
  const site = { session: { ...session, overrides: [{ domain: "reddit.com", title: null }] } };
  assert.equal(actionFor("https://reddit.com/r/all", site), "allow");
});

test("typed sites and titles are cleaned", () => {
  assert.equal(cleanSite(" https://www.Reddit.com/r/all "), "reddit.com");
  assert.equal(cleanSite("not a site"), null);
  assert.equal(cleanSite("word"), null);
  assert.equal(cleanTitle("(12) Cells - YouTube"), "Cells - YouTube");
  assert.equal(cleanTitle(undefined), "");
});
