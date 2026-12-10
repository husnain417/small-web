import type { Metadata } from "next";
import { IBM_Plex_Mono, Newsreader, Source_Sans_3 } from "next/font/google";
import { Toolbar } from "@/components/frame/Toolbar";
import { ReturnGate } from "@/components/page-view/ReturnGate";
import { getPeople, type Person } from "@/lib/api";
import { PersonProvider } from "@/lib/person";
import { ToastProvider } from "@/lib/toast";
import "./globals.css";

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

const sourceSans = Source_Sans_3({
  variable: "--font-source-sans",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: { default: "The Small Web", template: "%s · The Small Web" },
  description: "A browser for a tiny web of one-page sites.",
};

/** The browser still opens when the API is down: nobody is browsing and nothing is recorded. */
async function loadPeople(): Promise<Person[]> {
  try {
    return await getPeople();
  } catch {
    return [];
  }
}

/**
 * The browser frame. The toolbar is here, so it is the same on every route.
 * Each page renders `Screen`, which adds the strip, the content area and the
 * trail panel under it. `ReturnGate` draws a page gone back to from its kept
 * copy. Toasts are drawn here too, once, above everything.
 */
export default async function RootLayout({ children }: LayoutProps<"/">) {
  const people = await loadPeople();
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${sourceSans.variable} ${plexMono.variable}`}
    >
      <body className="flex h-dvh flex-col overflow-hidden antialiased">
        <ToastProvider>
          <PersonProvider people={people}>
            <Toolbar />
            <ReturnGate>{children}</ReturnGate>
          </PersonProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
