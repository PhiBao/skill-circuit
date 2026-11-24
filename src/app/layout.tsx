import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Skill Circuit — Verified Skill, Real Prizes",
  description:
    "A no-deposit Solana arcade where projects sponsor the prizes and verified gameplay builds your portable rank.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
