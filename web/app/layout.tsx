import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/lib/fonts";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Allotwise — IPO allotment and listing gains",
  description:
    "Check IPO allotment across KFintech, MUFG Intime, Bigshare and Maashitla, and see subscription and expected listing gains for current issues.",
  // Rows are full of date-like text ("Closes in 4d", "Listed 4 Sept") and PANs
  // that look number-ish. Without this, iOS Safari's data detectors rewrite
  // that text into links before React hydrates, which is a genuine hydration
  // mismatch — not a bug in this app's render output.
  formatDetection: { telephone: false, date: false, email: false, address: false },
  // Added to an iPhone home screen, it opens full-screen under its own name
  // rather than as a Safari tab.
  appleWebApp: { capable: true, title: "Allotwise", statusBarStyle: "default" },
  // Next writes only the standard mobile-web-app-capable; iPhones before iOS
  // 16.4 read Apple's own name for it, and without it open a Safari tab.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// The browser's own bar takes the page colour, in either theme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F5F3" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0E11" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning is required by next-themes, which sets the
    // class on <html> before React hydrates.
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Starts the IPO list request while the page's JavaScript is still
            downloading, rather than after it has run — on a phone that is most
            of the time a skeleton would otherwise be on screen. hooks/use-ipos
            picks the response up. Only on pages that show the list. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{var p=location.pathname;if(p==="/"||p==="/app"||p==="/gmp"||p==="/my-ipos"||p==="/today"){window.__awIpos=fetch("/api/ipos",{cache:"no-store"})}}catch(e){}',
          }}
        />
        {/* Chrome's "can install" event fires once per page load, often before
            the app's own code has run. Kept here for components/pwa.tsx, which
            shows its own Install button instead of Chrome's bar. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__awInstall=e;window.dispatchEvent(new Event("aw-installable"))});',
          }}
        />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
