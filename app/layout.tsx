import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Public_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const publicSans = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ACCREDORA — Don Bosco College, Mampetta NAAC Evidence Management',
  description:
    'NAAC institutional accreditation evidence preparation and organisation platform for Don Bosco College, Mampetta, Kozhikode.',
  openGraph: {
    title: 'ACCREDORA — Don Bosco College, Mampetta NAAC Evidence Management',
    description:
      'NAAC institutional accreditation evidence preparation and organisation platform for Don Bosco College, Mampetta, Kozhikode.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ACCREDORA — Don Bosco College, Mampetta NAAC Evidence Management',
    description:
      'NAAC institutional accreditation evidence preparation and organisation platform for Don Bosco College, Mampetta, Kozhikode.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${publicSans.variable} ${jetBrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans antialiased bg-slate-50 text-slate-900 selection:bg-blue-100 selection:text-slate-900"
      >
        {children}
      </body>
    </html>
  );
}
