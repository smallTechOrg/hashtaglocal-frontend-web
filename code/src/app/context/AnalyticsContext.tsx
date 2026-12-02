"use client";
import { createContext, useContext, useEffect, ReactNode, Suspense } from 'react';
import { userJourney, trackPageView } from '../utils/analytics';
import { usePathname, useSearchParams } from 'next/navigation';

interface AnalyticsContextValue {
  trackJourneyStep: (step: string, data?: Record<string, string | number | boolean | undefined>) => void;
}

const trackJourneyStep = (step: string, data?: Record<string, string | number | boolean | undefined>) => {
  userJourney.addStep(step, data);
};

const AnalyticsContext = createContext<AnalyticsContextValue>({
  trackJourneyStep: () => {},
});

export function useAnalytics() {
  return useContext(AnalyticsContext);
}

// Tracks page views. It reads useSearchParams, which needs a Suspense boundary in a static export,
// so it sits in its own boundary and renders nothing.
function PageViewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (pathname) {
      const url = pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : '');
      trackPageView(url);
      userJourney.addStep('page_view', { path: pathname, url });
    }
  }, [pathname, searchParams]);

  return null;
}

// The page (children) is rendered exactly once, outside any Suspense boundary of ours. It used to
// be rendered both as the fallback and inside the boundary, so while the boundary resolved the page
// could mount twice and run its effects twice (e.g. the OAuth callback exchanged the same one-time
// code twice and showed "Token exchange failed (500)").
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  // Track session end
  useEffect(() => {
    const handleBeforeUnload = () => {
      const duration = userJourney.getSessionDuration();
      if (duration > 1000) { // Only track if session > 1 second
        userJourney.addStep('session_end', {
          duration_ms: duration,
          duration_seconds: Math.floor(duration / 1000)
        });
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  return (
    <AnalyticsContext.Provider value={{ trackJourneyStep }}>
      <Suspense fallback={null}>
        <PageViewTracker />
      </Suspense>
      {children}
    </AnalyticsContext.Provider>
  );
}
