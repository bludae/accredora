import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LibraryPage } from '@/components/pages/LibraryPage';

export const metadata: Metadata = { title: 'Report Library · ACCREDORA' };

export default function Page() {
  return (
    <Suspense>
      <LibraryPage />
    </Suspense>
  );
}
