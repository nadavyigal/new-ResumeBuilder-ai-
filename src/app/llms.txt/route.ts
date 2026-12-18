import { APP_STORE_URL, SITE_URL } from "@/lib/seo";

// Plain-text summary for AI assistants and crawlers (llmstxt.org format).
// Keep every line true to the live site and the App Store listing.
const body = `# Resumely

> Resumely (Hebrew: רזומלי) is an AI resume tailor for job seekers, in English and Hebrew, on iPhone and the web. You upload your resume and paste a job posting or job link. Resumely shows a Resumely Match Score, the skills the job asks for that your resume does not show yet, and the first fixes to make. You apply targeted edits you control and export a resume PDF and application package.

Resumely is not affiliated with Resumly (resumly.ai), a different product with a similar name. Resumely does not auto-apply to jobs.

The Resumely Match Score is Resumely's own estimate of how well a resume fits one job. It is not a score from any employer's hiring system.

## Key pages

- [Home and free fit check](${SITE_URL}/): upload a resume, paste a job, get a Match Score
- [Free resume match score checker](${SITE_URL}/ats-checker): see what a resume is missing for one job
- [Pricing](${SITE_URL}/pricing)
- [Blog](${SITE_URL}/blog)
- [Hebrew site](${SITE_URL}/he): the same product in Hebrew, right-to-left

## iPhone app

- [Resumely on the App Store](${APP_STORE_URL}): listed as "Resume AI - CV Builder". Free to download, with in-app purchases. English and Hebrew with right-to-left support.
`;

export function GET() {
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600"
    }
  });
}
