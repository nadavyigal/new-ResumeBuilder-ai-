"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/navigation";
import { Sparkles, ShieldCheck } from "@/lib/icons";
import { initPostHog, posthog } from "@/lib/posthog";
import { UploadForm } from "@/components/landing/UploadForm";
import { LoadingState } from "@/components/landing/LoadingState";
import { ATSScoreDisplay } from "@/components/landing/ATSScoreDisplay";
import { AppStoreCta } from "@/components/landing/AppStoreCta";
import { RateLimitMessage } from "@/components/landing/RateLimitMessage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { ATS_SESSION_STORAGE_KEY, convertAtsSession, savePendingAtsSession } from "@/lib/convert-ats-session";
import { ROUTES } from "@/lib/constants";
import type { SuggestionAction } from "@/lib/ats/types";


type CheckerStep = "upload" | "processing" | "results" | "rate-limited";

export interface ATSIssue {
  id: string;
  text: string;
  estimated_gain?: number;
  category?: string;
  quick_win?: boolean;
  explanation?: string;
  action?: SuggestionAction;
}

export interface ATSCheckerResponse {
  success: boolean;
  sessionId: string;
  score: {
    overall: number;
    timestamp: string;
  };
  preview: {
    topIssues: ATSIssue[];
    /** Every issue after the top three. Absent from responses before G1c-1. */
    moreIssues?: ATSIssue[];
    totalIssues: number;
    lockedCount: number;
  };
  quickWins?: Array<{
    id: string;
    original_text: string;
    optimized_text: string;
    improvement_type: string;
    estimated_impact: number;
    location: { section: string; subsection?: string };
    rationale: string;
    keywords_added: string[];
  }>;
  checksRemaining: number;
  fit?: {
    /** null when the job extraction was too thin to support a verdict. */
    verdict: "Strong" | "Stretch" | "Skip" | null;
    scoreNote: string;
    topGaps: string[];
    missingKeywords: string[];
  };
}

interface FreeATSCheckerProps {
  /** Overrides the hero H1 so pages that embed the checker do not share the homepage heading. */
  heading?: string;
}

export function FreeATSChecker({ heading }: FreeATSCheckerProps = {}) {
  const [step, setStep] = useState<CheckerStep>("upload");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [scoreData, setScoreData] = useState<ATSCheckerResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rateLimitResetAt, setRateLimitResetAt] = useState<Date | null>(null);
  const router = useRouter();
  const { user } = useAuth();
  const carryingRef = useRef(false);
  const [carrying, setCarrying] = useState(false);
  const t = useTranslations("landing.atsChecker");
  const locale = useLocale();

  useEffect(() => {
    const stored = localStorage.getItem(ATS_SESSION_STORAGE_KEY);
    if (stored) {
      setSessionId(stored);
      return;
    }

    const freshId = crypto.randomUUID();
    localStorage.setItem(ATS_SESSION_STORAGE_KEY, freshId);
    setSessionId(freshId);
  }, []);

  useEffect(() => {
    // Child effects run before the provider's, so PostHog may not be started yet
    // and would drop this event. initPostHog does nothing when it already is.
    initPostHog();
    posthog.capture("ats_checker_view");
  }, []);

  useEffect(() => {
    if (!scoreData) return;

    posthog.capture("ats_checker_score_displayed", {
      score: scoreData.score.overall,
      totalIssues: scoreData.preview.totalIssues,
      sessionId: scoreData.sessionId,
    });
  }, [scoreData]);

  const checksRemainingLabel = useMemo(() => {
    if (!scoreData) return null;
    return t("checksRemaining", { count: scoreData.checksRemaining });
  }, [scoreData, t]);

  const handleFileSelected = (file: File) => {
    posthog.capture("ats_checker_file_uploaded", {
      fileSize: file.size,
      fileType: file.type || "unknown",
    });
  };

  const handleHeroCtaClick = () => {
    posthog.capture("ats_checker_hero_cta_clicked");
    const uploadCard = document.getElementById("ats-upload");
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    uploadCard?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
    const fileInput = document.getElementById("resume") as HTMLInputElement | null;
    fileInput?.focus();
  };

  const handleSecondaryCtaClick = () => {
    posthog.capture("ats_checker_secondary_cta_clicked");
    const howItWorks = document.getElementById("how-it-works");
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    howItWorks?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
  };

  const handleSubmit = async (
    file: File,
    input: { inputMode: "text" | "url"; jobDescription: string; jobDescriptionUrl: string }
  ) => {
    setErrorMessage(null);
    setStep("processing");

    const { inputMode, jobDescription, jobDescriptionUrl } = input;

    const activeSessionId = sessionId ?? crypto.randomUUID();
    if (!sessionId) {
      setSessionId(activeSessionId);
      localStorage.setItem(ATS_SESSION_STORAGE_KEY, activeSessionId);
    }

    let normalizedUrl = jobDescriptionUrl.trim();
    if (inputMode === "url" && normalizedUrl && !normalizedUrl.match(/^https?:\/\//i)) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    posthog.capture("ats_checker_submitted", {
      sessionId: activeSessionId,
      input_mode: inputMode,
      jobDescriptionLength: inputMode === "text" ? jobDescription.length : 0,
      jobDescriptionUrlLength: inputMode === "url" ? normalizedUrl.length : 0,
    });

    const formData = new FormData();
    formData.append("resume", file);
    if (inputMode === "url") {
      formData.append("jobDescriptionUrl", normalizedUrl);
    } else {
      formData.append("jobDescription", jobDescription);
    }

    try {
      const response = await fetch("/api/public/ats-check", {
        method: "POST",
        headers: {
          "x-session-id": activeSessionId,
        },
        body: formData,
      });

      const payload = await response.json();

      if (response.status === 429) {
        posthog.capture("ats_checker_rate_limited", {
          checksUsed: 5,
          sessionId: activeSessionId,
        });
        setRateLimitResetAt(payload.resetAt ? new Date(payload.resetAt) : null);
        setStep("rate-limited");
        return;
      }

      if (!response.ok) {
        setErrorMessage(
          payload?.code === "JOB_URL_UNREADABLE"
            ? t("errors.jobUrlUnreadable")
            : payload?.error || t("errors.generic")
        );
        setStep("upload");
        return;
      }

      const data = payload as ATSCheckerResponse;
      setScoreData(data);
      setSessionId(data.sessionId);
      localStorage.setItem(ATS_SESSION_STORAGE_KEY, data.sessionId);
      setStep("results");
    } catch (error) {
      console.error("ATS check failed:", error);
      setErrorMessage(t("errors.connection"));
      setStep("upload");
    }
  };

  const authQuery = (activeSessionId: string | null) => {
    const params = new URLSearchParams({ next: ROUTES.dashboard });
    if (activeSessionId) params.set("session_id", activeSessionId);
    return params.toString();
  };

  const signInHref = scoreData ? `/auth/signin?${authQuery(scoreData.sessionId)}` : "/auth/signin";

  const handleSignup = async (source: "tailor" | "save" | "rate_limit") => {
    // Only a check seen on this visit: the stored id may be an earlier visitor's.
    const activeSessionId = scoreData?.sessionId ?? null;

    // The sign-up page sends a signed-in user straight to the dashboard, without
    // the check. Carry it over here instead.
    if (user && activeSessionId) {
      if (carryingRef.current) return;
      carryingRef.current = true;
      setCarrying(true);
      if ((await convertAtsSession(activeSessionId)) === "failed") {
        savePendingAtsSession(user.id, activeSessionId);
      }
      router.push(ROUTES.dashboard);
      return;
    }

    if (scoreData) {
      posthog.capture("ats_checker_signup_clicked", {
        score: scoreData.score.overall,
        sessionId: scoreData.sessionId,
        source,
      });
    }

    router.push(`/auth/signup?${authQuery(activeSessionId)}`);
  };

  const handleBackToChecker = () => {
    setErrorMessage(null);
    setRateLimitResetAt(null);
    setStep("upload");
  };

  return (
    <section
      data-testid="free-ats-checker"
      className="relative max-w-full overflow-x-hidden bg-background pt-12 pb-16 md:pt-24 md:pb-32"
    >
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute top-0 left-1/4 h-64 w-64 max-w-[70vw] rounded-full bg-mobile-cta/10 blur-3xl animate-pulse md:h-96 md:w-96" />
        <div className="absolute bottom-0 right-1/4 h-64 w-64 max-w-[70vw] rounded-full bg-secondary/20 blur-3xl animate-pulse md:h-96 md:w-96" />
      </div>

      <div className="container mx-auto max-w-full px-4">
        <div className="max-w-6xl mx-auto">
          <div className="grid min-w-0 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start">
            <div className="space-y-6">
              <div
                data-testid="ats-checker-badge"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-mobile-cta/20 to-secondary/20 border-2 border-mobile-cta/30 backdrop-blur-sm"
              >
                <Sparkles className="w-4 h-4 text-mobile-cta" />
                <span className="text-sm font-semibold text-foreground">
                  {t("badge")}
                </span>
              </div>

              <div className="space-y-4">
                <h1
                  data-testid="ats-checker-heading"
                  className="text-4xl md:text-5xl font-bold text-foreground leading-tight"
                >
                  {heading ?? t("title")}
                </h1>
                {/* Hebrew only: there is no approved English slogan. */}
                {locale === "he" && (
                  <p data-testid="ats-checker-slogan" className="text-xl font-semibold text-foreground">
                    {t("slogan")}
                  </p>
                )}
                <p className="text-lg text-foreground/80 leading-relaxed">
                  {t("description")}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 lg:hidden">
                <Button
                  type="button"
                  data-testid="ats-checker-hero-cta"
                  onClick={handleHeroCtaClick}
                  className="w-full border-0 bg-[hsl(142_76%_24%)] text-white hover:bg-[hsl(142_76%_20%)]"
                >
                  {t("heroCta")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="ats-checker-secondary-cta"
                  onClick={handleSecondaryCtaClick}
                  className="w-full border-2"
                >
                  {t("heroCtaSecondary")}
                </Button>
              </div>

              <div className="hidden lg:flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="outline"
                  data-testid="ats-checker-secondary-cta-desktop"
                  onClick={handleSecondaryCtaClick}
                  className="border-2"
                >
                  {t("heroCtaSecondary")}
                </Button>
              </div>

              <div className="flex flex-wrap gap-3">
                <Badge variant="secondary" className="gap-2">
                  <ShieldCheck className="w-4 h-4" />
                  {t("badges.atsSafe")}
                </Badge>
                <Badge variant="secondary">{t("badges.topFixes")}</Badge>
                <Badge variant="secondary">{t("badges.weeklyChecks")}</Badge>
              </div>

              <div className="space-y-3 text-sm text-foreground/70">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-500" />
                  {t("bullets.v2Engine")}
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-500" />
                  {t("bullets.hashPrivacy")}
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-500" />
                  {t("bullets.unlockFixes")}
                </div>
              </div>

              {/* Campaign-aware: carries the arriving campaign as the store `ct` token. */}
              <AppStoreCta
                label={t("appStoreLink")}
                locale={locale}
                className="inline-flex text-sm font-semibold text-foreground underline underline-offset-4 decoration-foreground/30 hover:decoration-foreground"
              />

              <div className="hidden pt-4 border-t border-border/50 lg:block">
                <p className="text-sm text-foreground/60">
                  {t("existingAccount")}{" "}
                  <Link
                    href={signInHref}
                    className="text-mobile-cta hover:underline font-semibold"
                  >
                    {t("loginLink")}
                  </Link>
                </p>
              </div>
            </div>

            <div
              id="ats-upload"
              className="min-w-0 rounded-3xl border-2 border-border bg-card/95 p-6 shadow-xl shadow-mobile-cta/10 md:p-8"
            >
              {(step === "upload" || step === "processing" || step === "rate-limited") && (
                <div className="space-y-6">
                  {step === "processing" && <LoadingState />}
                  <div className={step !== "upload" ? "hidden" : undefined}>
                    <UploadForm
                      onSubmit={handleSubmit}
                      onFileSelected={handleFileSelected}
                      errorMessage={errorMessage}
                    />
                  </div>
                  {step === "rate-limited" && rateLimitResetAt && (
                    <RateLimitMessage
                      resetAt={rateLimitResetAt}
                      onSignup={() => handleSignup("rate_limit")}
                      onBackToChecker={handleBackToChecker}
                    />
                  )}
                </div>
              )}
              {step === "results" && scoreData && (
                <div aria-busy={carrying} className={carrying ? "pointer-events-none opacity-60" : undefined}>
                  <ATSScoreDisplay
                    data={scoreData}
                    onSignup={handleSignup}
                    onCheckAnother={handleBackToChecker}
                    checksRemainingLabel={checksRemainingLabel}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 mt-2 border-t border-border/50 text-center lg:hidden">
            <p className="text-sm text-foreground/60">
              {t("existingAccount")}{" "}
              <Link
                href={signInHref}
                className="text-mobile-cta hover:underline font-semibold"
              >
                {t("loginLink")}
              </Link>
            </p>
          </div>
        </div>
      </div>

    </section>
  );
}