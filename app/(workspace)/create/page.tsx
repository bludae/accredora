import type { Metadata } from 'next';
import { CreateReportPage } from '@/components/pages/CreateReportPage';

export const metadata: Metadata = { title: 'Create Report · ACCREDORA' };

export default function Page() {
  return <CreateReportPage />;
}
