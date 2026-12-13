'use client';

import { useEffect } from 'react';
import { answerOtherTabs } from '@/lib/tab-session';

// Lets a newly opened tab (e.g. Print docket) know that this tab is logged in. Renders nothing.
export default function TabSessionListener() {
  useEffect(() => answerOtherTabs(), []);
  return null;
}
