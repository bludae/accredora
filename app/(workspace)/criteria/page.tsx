import type { Metadata } from 'next';
import { CriteriaPage } from '@/components/pages/AdminPages';

export const metadata: Metadata = { title: 'NAAC Criteria · ACCREDORA' };

export default function Page() {
  return <CriteriaPage />;
}
