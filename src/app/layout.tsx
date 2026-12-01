import type { Metadata } from 'next';
import './globals.css';
import { StudioLocaleProvider } from '@/lib/i18n';

export const metadata: Metadata = {
  title: 'OneSpec SDLC Studio | ISO/IEC/IEEE 29148 & 29119 Engineering Platform',
  description:
    'Deterministic Software Engineering, Business Analysis, Technical Writing, and QA Telemetry Studio.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="w-screen h-screen overflow-hidden bg-[#0B0D12] text-[#E8EAF0] font-sans text-[14px] antialiased selection:bg-[#4C7DFF]/40">
        <StudioLocaleProvider>{children}</StudioLocaleProvider>
      </body>
    </html>
  );
}
