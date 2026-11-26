import type { Metadata } from "next";
import { Providers } from "@/components/Providers";
import { SiteFooter } from "@/components/SiteFooter";
import "./globals.css";

export const metadata: Metadata = {
  title: "Skill Circuit — Verified Skill, Sponsor Purses",
  description:
    "A no-deposit Solana devnet arcade where projects sponsor test prizes and verified gameplay builds your portable rank.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <div className="app-frame">
            {children}
            <SiteFooter />
          </div>
        </Providers>
      </body>
    </html>
  );
}
