import { localizedAlternates, SITE_URL } from "@/lib/seo";

describe("localizedAlternates", () => {
  it("gives English pages an unprefixed canonical", () => {
    expect(localizedAlternates("/pricing", "en")).toEqual({
      canonical: `${SITE_URL}/pricing`,
      languages: {
        en: `${SITE_URL}/pricing`,
        he: `${SITE_URL}/he/pricing`,
        "x-default": `${SITE_URL}/pricing`
      }
    });
  });

  it("gives Hebrew pages a /he canonical", () => {
    expect(localizedAlternates("/blog", "he").canonical).toBe(`${SITE_URL}/he/blog`);
  });

  it("handles the home page without a trailing path", () => {
    expect(localizedAlternates("/", "en").canonical).toBe(`${SITE_URL}/`);
    expect(localizedAlternates("/", "he").canonical).toBe(`${SITE_URL}/he`);
    expect(localizedAlternates("/", "he").languages.he).toBe(`${SITE_URL}/he`);
  });
});
