import type { Metadata } from 'next';
import { HelpPage } from '@/components/pages/HelpPage';

export const metadata: Metadata = { title: 'Help · ACCREDORA' };

export default function Page() {
  return <HelpPage />;
}
