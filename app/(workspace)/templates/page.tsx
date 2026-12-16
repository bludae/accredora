import type { Metadata } from 'next';
import { TemplatesPage } from '@/components/pages/AdminPages';

export const metadata: Metadata = { title: 'Report Templates · ACCREDORA' };

export default function Page() {
  return <TemplatesPage />;
}
