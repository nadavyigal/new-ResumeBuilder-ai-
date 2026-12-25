import Script from "next/script";

const GA_ID = "G-QEC1MEVSCW";

/**
 * Loads Google Analytics on the live site only, so local dev, CI and preview
 * runs are not counted as visits.
 *
 * Keep this a server component: VERCEL_ENV is not exposed to the browser.
 * NODE_ENV is not enough, because Vercel previews and local `next start` also
 * run with NODE_ENV=production.
 */
export function GoogleAnalytics() {
  if (process.env.VERCEL_ENV !== "production") return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${GA_ID}');
          `}
      </Script>
    </>
  );
}
