import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';

export const metadata: Metadata = {
  title: 'AI Business Assistant | FMCG Distributor Platform',
  description:
    'Commercial-grade, multi-tenant AI Business Assistant SaaS engineered for Fast-Moving Consumer Goods (FMCG) wholesale distributors.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen flex flex-col font-sans">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
