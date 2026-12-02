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
  title: 'ACCREDORA — Institutional Accreditation Evidence Management',
  description:
    'Enterprise institutional accreditation evidence management, AI classification, completeness tracking, document generation, RBAC, and real-time audit logging platform.',
  openGraph: {
    title: 'ACCREDORA — Institutional Accreditation Evidence Management',
    description:
      'Enterprise institutional accreditation evidence management, AI classification, completeness tracking, document generation, RBAC, and real-time audit logging platform.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ACCREDORA — Institutional Accreditation Evidence Management',
    description:
      'Enterprise institutional accreditation evidence management, AI classification, completeness tracking, document generation, RBAC, and real-time audit logging platform.',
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
