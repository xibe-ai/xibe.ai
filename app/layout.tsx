import type { Metadata } from "next";
import Script from "next/script";
import { JetBrains_Mono } from "next/font/google";
import "./site.css";
import { SiteNav } from "@/components/SiteNav";
import { CommandPaletteLazy } from "@/components/CommandPaletteLazy";
import { Shortcuts } from "@/components/Shortcuts";
import { Prefetch } from "@/components/Prefetch";
import { Warm } from "@/components/Warm";
import { StatusLine } from "@/components/StatusLine";
import { Scrollers } from "@/components/Scrollers";
import { site } from "@/lib/site";
import { seoDescription } from "@/lib/seo";
import { stats } from "@/lib/stats";
import { release } from "@/lib/release";

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
  adjustFontFallback: true,
});

export const viewport = {
  width: "device-width",
  initialScale: 1,
  // The mobile browser chrome matches the default (dark) theme.
  themeColor: "#100f0f",
};

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: "xibe — the agent harness for your terminal",
    template: "%s · xibe",
  },
  description: seoDescription(site.description),
  applicationName: "xibe",
  generator: "Next.js",
  referrer: "strict-origin-when-cross-origin",
  category: "technology",
  keywords: [
    "xibe",
    "claude code",
    "claude code alternative",
    "claude cli",
    "claude terminal",
    "agent harness",
    "AI agent harness",
    "terminal coding agent",
    "terminal AI agent",
    "AI coding agent",
    "AI pair programmer",
    "command line AI",
    "cli coding assistant",
    "anthropic claude cli",
    "C++26",
    "native coding agent",
    "static binary AI agent",
    "sandboxed coding agent",
    "ssh air-gap agent",
    "aider alternative",
    "open source claude code",
    "no node ai cli",
  ],
  authors: [{ name: "xibe contributors", url: site.github }],
  creator: "xibe contributors",
  publisher: "xibe",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: site.url,
    title: "xibe — the agent harness for your terminal",
    description: seoDescription(site.description),
    siteName: "xibe",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "xibe — the agent harness for your terminal",
    description: seoDescription(site.description),
    creator: "@xibe",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.svg",
  },
  manifest: "/manifest.webmanifest",
  verification: {
    google: "7TjyM5swytiizAv-slWHVDdAEvklDKYmLQMGNqHkCJw",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": `${site.url}/#software`,
      name: "xibe",
      alternateName: ["agent++", "xibe cli"],
      applicationCategory: "DeveloperApplication",
      applicationSubCategory: "AI Agent Harness",
      operatingSystem: "Linux, macOS, Windows",
      description: seoDescription(site.description),
      url: site.url,
      downloadUrl: site.releasesLatest,
      // The PUBLISHED release, not whichever binary sits on the build host.
      // stats.version measures a local file: it read 0.9.16 while the
      // release was 0.9.17, so one page advertised two versions.
      softwareVersion: release.version,
      license: "https://opensource.org/licenses/MIT",
      programmingLanguage: "C++",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      keywords:
        "agent harness, AI agent harness, terminal coding agent, claude code alternative, claude cli, AI coding agent, C++26",
      author: { "@id": `${site.url}/#org` },
    },
    {
      "@type": "WebSite",
      "@id": `${site.url}/#website`,
      url: site.url,
      name: "xibe",
      description: site.tagline,
      publisher: { "@id": `${site.url}/#org` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${site.url}/docs?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Organization",
      "@id": `${site.url}/#org`,
      name: "xibe",
      url: site.url,
      logo: `${site.url}/favicon.svg`,
      sameAs: [site.github],
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={jetbrainsMono.variable} suppressHydrationWarning>
      <head>
        {/* Set the theme before first paint to avoid a flash: the one you
            chose (localStorage), else the system's light or dark. A tiny
            blocking script so there's no FOUC; until a choice is made the
            page follows the system setting when it changes. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var d=document.documentElement,m=window.matchMedia&&matchMedia('(prefers-color-scheme: light)'),c=null;try{c=localStorage.getItem('theme');var s=localStorage.getItem('scheme-css');if(s){d.style.cssText=s;d.classList.add('has-scheme');}}catch(e){}d.setAttribute('data-theme',c==='light'||c==='dark'?c:m&&m.matches?'light':'dark');if(m&&m.addEventListener)m.addEventListener('change',function(e){try{if(localStorage.getItem('theme'))return;}catch(x){}d.setAttribute('data-theme',e.matches?'light':'dark');});})();`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {/* Self-hosted Umami analytics — first-party, privacy-friendly, no
            cookies, served from our own subdomain so ad-blockers that target
            third-party trackers leave it alone. */}
        <Script
          src="https://analytics.xibe.ai/script.js"
          data-website-id="4dc82793-234c-474c-837f-8bc736d6b954"
          strategy="afterInteractive"
          defer
        />
      </head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <SiteNav />
        <main id="main">{children}</main>
        <CommandPaletteLazy />
        <Shortcuts />
        <Prefetch />
        <Warm />
        <Scrollers />
        <StatusLine />
      </body>
    </html>
  );
}
