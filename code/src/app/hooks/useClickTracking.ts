"use client";
import { useCallback } from 'react';
import { trackClick, EventCategory } from '../utils/analytics';

/**
 * Hook to create a trackable click handler
 */
export function useClickTracking() {
  const track = useCallback((
    elementName: string,
    category: EventCategory = EventCategory.USER_INTERACTION,
    additionalParams: Record<string, string | number | boolean | undefined> = {}
  ) => {
    trackClick(elementName, category, additionalParams);
  }, []);

  return track;
}
