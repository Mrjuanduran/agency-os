import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: { default: 'Duran Capital', template: '%s · Duran Capital' }, description: 'Duran Capital: sub-estructura independiente de distribución de seguros' };

// Mismas tipografías que duran-capital.com (se cargan en el navegador, no en el build).
const FONTS = 'https://fonts.googleapis.com/css2?family=Inter+Tight:ital,wght@0,600;0,700;0,800;0,900;1,900&family=Inter:wght@400;500;600;700&display=swap';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
