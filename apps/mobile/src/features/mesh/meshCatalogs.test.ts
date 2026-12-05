import { describe, expect, it } from "vite-plus/test";

import de from "./i18n/de.json";
import en from "./i18n/en.json";
import es from "./i18n/es.json";
import fr from "./i18n/fr.json";
import ja from "./i18n/ja.json";
import ko from "./i18n/ko.json";
import pl from "./i18n/pl.json";
import ptBR from "./i18n/pt-BR.json";
import ru from "./i18n/ru.json";
import sv from "./i18n/sv.json";
import zh from "./i18n/zh.json";
import { withMeshCatalog } from "./meshCatalogs";

const SOURCE: Record<string, unknown> = en;
const LOCALES: Record<string, Record<string, unknown>> = {
  es,
  zh,
  "pt-BR": ptBR,
  fr,
  de,
  ja,
  ko,
  pl,
  ru,
  sv,
};

// A catalog entry is a string or a tree: text, `[name]` for a value, `[name, "plural", branches]`,
// and `{ i, v }` for a JSX slot.
type Entry = string | readonly unknown[];

function variableNames(entry: unknown, names = new Set<string>()): Set<string> {
  if (!Array.isArray(entry)) return names;
  if (typeof entry[0] === "string" && entry.length >= 1 && entry.length <= 3 && isNode(entry)) {
    names.add(entry[0]);
    if (entry[1] === "plural") {
      for (const branch of Object.values(entry[2] as Record<string, unknown>)) {
        variableNames(branch, names);
      }
    }
    return names;
  }
  for (const item of entry) variableNames(item, names);
  return names;
}

const isNode = (entry: readonly unknown[]) =>
  entry.length === 1 || (entry.length === 3 && entry[1] === "plural");

function pluralBranches(entry: unknown, found: Array<Record<string, unknown>> = []) {
  if (!Array.isArray(entry)) return found;
  if (entry.length === 3 && entry[1] === "plural" && typeof entry[0] === "string") {
    const branches = entry[2] as Record<string, unknown>;
    found.push(branches);
    for (const branch of Object.values(branches)) pluralBranches(branch, found);
    return found;
  }
  for (const item of entry) pluralBranches(item, found);
  return found;
}

const jsxSlots = (entry: Entry) =>
  typeof entry === "string"
    ? []
    : entry
        .filter((item) => item !== null && typeof item === "object" && !Array.isArray(item))
        .map((item) => JSON.stringify(item));

describe("mesh catalogs", () => {
  it.each(Object.entries(LOCALES))("%s has exactly the source keys", (_locale, catalog) => {
    expect(Object.keys(catalog).toSorted()).toEqual(Object.keys(SOURCE).toSorted());
  });

  it.each(Object.entries(LOCALES))("%s keeps every variable and JSX slot", (_locale, catalog) => {
    for (const [key, source] of Object.entries(SOURCE)) {
      const target = catalog[key] as Entry;
      expect(typeof target === "string" || Array.isArray(target), key).toBe(true);
      expect([...variableNames(target)].toSorted(), key).toEqual(
        [...variableNames(source)].toSorted(),
      );
      expect(jsxSlots(target).toSorted(), key).toEqual(jsxSlots(source as Entry).toSorted());
    }
  });

  it.each(Object.entries(LOCALES))("%s covers every plural form", (locale, catalog) => {
    // Whole counts only: "many" in Spanish, French and Portuguese is for compact millions.
    const rules = new Intl.PluralRules(locale);
    const categories = new Set(Array.from({ length: 200 }, (_, count) => rules.select(count)));
    for (const key of Object.keys(SOURCE)) {
      for (const branches of pluralBranches(catalog[key])) {
        for (const category of categories)
          expect(branches, `${key} ${category}`).toHaveProperty(category);
      }
    }
  });

  it("adds the fork's keys to an upstream catalog", () => {
    const merged = withMeshCatalog("de", { upstream: "Upstream" }) as Record<string, unknown>;
    expect(merged.upstream).toBe("Upstream");
    expect(Object.keys(merged)).toHaveLength(Object.keys(SOURCE).length + 1);
    expect(withMeshCatalog("en", { upstream: "Upstream" })).toEqual({ upstream: "Upstream" });
  });
});
