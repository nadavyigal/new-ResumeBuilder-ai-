"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "@/lib/icons";

const STEP_KEYS = ["parsing", "keywords", "scoring", "improvements"] as const;

function formatElapsed(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * The check is a single request with no progress events, so this screen shows
 * only what is true: what the check does and how long it has been running.
 * Do not add a percentage or step ticks here without real progress behind them.
 */
export function LoadingState() {
  const t = useTranslations("landing.loadingState");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [announced, setAnnounced] = useState(false);

  useEffect(() => {
    // Screen readers announce changes to a live region, not text it mounts with,
    // so the region starts empty and is filled a moment later.
    const timeout = setTimeout(() => setAnnounced(true), 150);

    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    // Measured from the start time: browsers slow timers down in background tabs.
    const startedAt = Date.now();
    const interval = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-col items-center text-center space-y-6 py-6">
      <div className="w-16 h-16 rounded-full border-4 border-foreground/10 border-t-foreground flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
      <div className="space-y-2">
        <p role="status" className="sr-only">
          {announced ? `${t("title")}. ${t("subtitle")}` : ""}
        </p>
        <h3 className="text-xl font-semibold text-foreground">{t("title")}</h3>
        <p className="text-sm text-foreground/60">{t("subtitle")}</p>
        <p className="text-xs text-foreground/60">
          {t("elapsed")}{" "}
          <bdi dir="ltr" data-testid="loading-elapsed" className="tabular-nums">
            {formatElapsed(elapsedSeconds)}
          </bdi>
        </p>
      </div>
      <ul className="grid gap-2 text-start text-sm text-foreground/70 w-full">
        {STEP_KEYS.map((key) => (
          <li key={key} className="flex items-center gap-2">
            <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-full bg-foreground/30" />
            <span>{t(`steps.${key}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
