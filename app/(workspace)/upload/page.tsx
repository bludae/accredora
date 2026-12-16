import type { Metadata } from 'next';
import { UploadReportPage } from '@/components/pages/UploadReportPage';

export const metadata: Metadata = { title: 'Upload Report · ACCREDORA' };

export default function Page() {
  return <UploadReportPage />;
}
