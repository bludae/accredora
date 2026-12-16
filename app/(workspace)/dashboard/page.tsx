import type { Metadata } from 'next';
import { DashboardPage } from '@/components/pages/DashboardPage';

export const metadata: Metadata = { title: 'Dashboard · ACCREDORA' };

export default function Page() {
  return <DashboardPage />;
}
