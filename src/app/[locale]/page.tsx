import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { FreeATSChecker } from "@/components/landing/FreeATSChecker";
import { FeaturesBento } from "@/components/landing/features-bento";
import { HowItWorks } from "@/components/landing/how-it-works";
import { FinalCta } from "@/components/landing/final-cta";
import { defaultLocale } from "@/locales";
import { APP_STORE_URL, SITE_URL, localizedAlternates } from "@/lib/seo";

const DESCRIPTION =
  "Resumely is an AI resume tailor for job seekers, in English and Hebrew, on iPhone and the web. Paste a job posting to see a Resumely Match Score, your top gaps and missing keywords, apply targeted edits you control, and export a resume PDF and application package.";
const DISAMBIGUATION =
  "Resumely (resumelybuilderai.com, Hebrew: רזומלי) is not affiliated with Resumly (resumly.ai).";

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta.home" });

  return {
    title: t("title"),
    description: t("description"),
    alternates: localizedAlternates("/", locale)
  };
}

export default async function Home({ params }: HomePageProps) {
  const { locale } = await params;
  // Without this, server components below (Footer) render in the default locale on /he.
  setRequestLocale(locale);
  const localePath = locale === defaultLocale ? "" : `/${locale}`;
  const pageUrl = `${SITE_URL}${localePath}`;
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Resumely",
    alternateName: "רזומלי",
    url: SITE_URL,
    logo: `${SITE_URL}/opengraph-image`,
    description: DESCRIPTION,
    disambiguatingDescription: DISAMBIGUATION,
    sameAs: [APP_STORE_URL]
  };
  const appSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Resumely",
    alternateName: ["רזומלי", "Resume AI - CV Builder"],
    description: DESCRIPTION,
    disambiguatingDescription: DISAMBIGUATION,
    applicationCategory: "BusinessApplication",
    operatingSystem: "iOS, Web",
    inLanguage: ["en", "he"],
    url: SITE_URL,
    downloadUrl: APP_STORE_URL,
    sameAs: [APP_STORE_URL],
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@type": "Organization", name: "Resumely", url: SITE_URL }
  };
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Resumely",
    url: pageUrl,
    inLanguage: locale === "he" ? "he-IL" : "en-US",
    potentialAction: {
      "@type": "SearchAction",
      target: `${pageUrl}/blog?query={search_term_string}`,
      "query-input": "required name=search_term_string"
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1">
        <FreeATSChecker />
        <FeaturesBento />
        <HowItWorks />
        <FinalCta />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(appSchema) }}
        />
      </main>
      <Footer />
    </div>
  );
}
