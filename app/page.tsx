import type { Metadata } from 'next';
import { LandingPage } from '@/components/landing/LandingPage';

export const metadata: Metadata = {
  title: 'ACCREDORA — NAAC event reports, written and verified | Don Bosco College, Mampetta',
  description:
    'ACCREDORA turns event posters, circulars and photos into finished reports on the college letterhead, checks them, and routes them to the IQAC for review and NAAC criterion mapping.',
};

export default function HomePage() {
  return <LandingPage />;
}
