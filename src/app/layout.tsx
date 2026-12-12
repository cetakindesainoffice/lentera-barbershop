import type { Metadata } from "next";
import { Playfair_Display, Inter } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lentera Barbershop — Klasik, Hangat & Rapi",
  description: "Reservasi online Lentera Barbershop. Jam buka 09:00–20:00 WIB (Selasa libur).",
  icons: {
    icon: "/logo-lentera.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${playfair.variable}${inter.variable}`}>
      <body className="min-h-screen flex flex-col bg-lentera-cream text-lentera-charcoal">
        {/* Header Utama (Sembunyikan saat cetak struk) */}
        <header className="no-print bg-lentera-charcoal text-lentera-cream border-b-2 border-lentera-brass">
          <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-11 h-11 text-lentera-brass transition-transform group-hover:scale-105">
                <svg viewBox="0 0 120 120" fill="none" className="w-full h-full">
                  <circle cx="60" cy="60" r="56" stroke="currentColor" strokeWidth="3" />
                  <circle cx="60" cy="60" r="50" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
                  <path d="M52 34H68L72 42H48L52 34Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
                  <rect x="49" y="42" width="22" height="26" rx="2" stroke="currentColor" strokeWidth="3" />
                  <path d="M60 48V62M55 55H65" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M47 68H73L69 74H51L47 68Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
                  <path d="M56 30C56 27.7909 57.7909 26 60 26C62.2091 26 64 27.7909 64 30" stroke="currentColor" strokeWidth="3" />
                </svg>
              </div>
              <div>
                <span className="block font-serif text-xl font-bold tracking-widest text-lentera-ivory">
                  LENTERA
                </span>
                <span className="block text-[10px] tracking-[0.25em] text-lentera-brass uppercase">
                  Barbershop
                </span>
              </div>
            </Link>
          </div>
          <div className="barber-pole-divider" />
        </header>

        {/* Konten Utama */}
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-6 sm:py-8">
          {children}
        </main>

        {/* Footer (Sembunyikan saat cetak struk) */}
        <footer className="no-print border-t border-lentera-brass/40 bg-lentera-ivory/60 py-5 text-center text-xs text-lentera-leather">
          <p className="font-serif font-semibold text-lentera-charcoal">Lentera Barbershop</p>
          <p className="mt-1">Komplek Departemen Keuangan, Jl. Ciremai Raya No. 10 • WA/Telp: 082130229780</p>
          <p className="mt-1">Buka Rabu – Senin (09:00 – 20:00 WIB) • Selasa & Tanggal Merah Tutup</p>
        </footer>
      </body>
    </html>
  );
}
