import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "./providers";

const manrope = localFont({
  src: "./fonts/Manrope-Variable.ttf",
  display: "swap",
  weight: "200 800",
  variable: "--font-manrope",
});

export const metadata: Metadata = {
  title: "Mutabık",
  description: "Mutabık business management platform",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className={`${manrope.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
