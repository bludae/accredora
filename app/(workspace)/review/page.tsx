import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ReviewPage } from '@/components/pages/ReviewPage';

export const metadata: Metadata = { title: 'Review & Verify · ACCREDORA' };

export default function Page() {
  return (
    <Suspense>
      <ReviewPage />
    </Suspense>
  );
}
