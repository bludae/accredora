import type { Metadata } from 'next';
import { MyReportsPage } from '@/components/pages/MyReportsPage';

export const metadata: Metadata = { title: 'My Reports · ACCREDORA' };

export default function Page() {
  return <MyReportsPage />;
}
