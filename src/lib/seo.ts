import { defaultLocale } from "@/locales";
import { APP_STORE_BASE_URL } from "@/lib/campaign-context";

export const SITE_URL = "https://www.resumelybuilderai.com";

/** The iOS listing without campaign tokens, for schema and llms.txt. */
export const APP_STORE_URL = APP_STORE_BASE_URL;

/**
 * Canonical and hreflang links for a page that exists in every locale.
 * `path` is the English path, for example "/pricing". English has no prefix.
 */
export function localizedAlternates(path: string, locale: string) {
  const suffix = path === "/" ? "" : path;
  const en = `${SITE_URL}${suffix || "/"}`;
  const he = `${SITE_URL}/he${suffix}`;

  return {
    canonical: locale === defaultLocale ? en : `${SITE_URL}/${locale}${suffix}`,
    languages: {
      en,
      he,
      "x-default": en
    }
  };
}
