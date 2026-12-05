import "./globals.css";
import React from "react";
import { Metadata, Viewport } from "next";

export const dynamic = "force-dynamic";

const FAHI_JSONLD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "Fahi-Videos AI Studio & MCP",
      alternateName: "FahiVids",
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Web, Cloud SaaS, MCP",
      url: "https://fahi-videos.auraajenticai.cloud/",
      description:
        "100% Free AI Video Ad Studio, Bangladeshi Bengali TTS (Charon Voiceover), Multi-Platform Reel Extractor, CapCut/Fahi-Cut Timeline Builder, HD Thumbnails, Studio SFX, and Official Model Context Protocol (MCP) Server by Aura Ajentic Technologies Ltd.",
      author: {
        "@type": "Organization",
        name: "Aura Ajentic Technologies Ltd.",
        url: "https://auraajenticai.cloud",
      },
      sameAs: [
        "https://www.stork.ai/mcp/io-github-khondokartowsif171-fahi-videos-mcp",
        "https://github.com/khondokartowsif171/Fahi-Videos-2.5V",
        "https://auraajenticai.cloud",
      ],
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        description: "Free in-browser AI video studio & 10-tool public MCP connector",
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "What can Fahi-Videos AI Studio & MCP generate?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Fahi-Videos generates 100% free natural Bangladeshi Bengali TTS voiceovers, viral UGC video ad storyboards, Bangla script adaptations, .SRT subtitles, Fahi-Cut timelines, HD thumbnails, studio WAV SFX, and extracts multi-platform social reels via browser UI or its 10-tool MCP server.",
          },
        },
        {
          "@type": "Question",
          name: "How do I connect Fahi-Videos MCP to Claude, Cursor, or AI Agents?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Point any MCP client to https://fahi-videos.auraajenticai.cloud/mcp or inspect the machine-readable discovery card at https://fahi-videos.auraajenticai.cloud/.well-known/mcp/server-card.json.",
          },
        },
      ],
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://fahi-videos.auraajenticai.cloud"),
  title: "Fahi-Videos AI Studio & MCP — Free Bengali TTS, UGC Video Ad & Reel Studio",
  description:
    "100% Free AI video studio & MCP server: natural Bangladeshi Bengali TTS voiceovers, viral UGC video ad storyboards, YT/FB/IG/TikTok reel extractor, Fahi-Cut timeline editor, .SRT subtitles & HD thumbnails. No watermarks.",
  keywords: [
    "Fahi-Videos MCP",
    "Free Bengali TTS",
    "Bangla AI Voiceover",
    "UGC Video Ad Generator Bangladesh",
    "AI Video Studio",
    "Model Context Protocol Video Server",
    "Aura Ajentic AI",
  ],
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },
  verification: {
    google: "vEK4vy89hAbckU9sUlqn7mZlMxLjNT--CvuLruocMfQ",
  },
  openGraph: {
    type: "website",
    url: "https://fahi-videos.auraajenticai.cloud/",
    siteName: "Fahi-Videos AI Studio",
    title: "Fahi-Videos AI Studio & MCP — Free Bengali TTS & AI Video Studio",
    description:
      "Generate natural Bengali voiceovers, viral UGC video ad storyboards, .SRT subtitles, HD thumbnails & multi-platform reels — free in your browser or via MCP.",
    images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Fahi-Videos AI Studio" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Fahi-Videos AI Studio & MCP — Free Bengali TTS & Video Studio",
    description:
      "100% free AI video studio: Bengali TTS, UGC storyboards, reel extractor, Fahi-Cut timelines & 10-tool MCP server.",
    images: ["/icon-512.png"],
  },
  manifest: process.env.FAHI_EMBEDDED === "1" ? undefined : "/manifest.json",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/favicon.ico", sizes: "64x64" },
    ],
    shortcut: "/app-icon.png",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "FahiVids",
  },
};

export const viewport: Viewport = {
  themeColor: "#00c8ff",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased overflow-x-hidden">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(FAHI_JSONLD) }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                function shouldIgnore(msg) {
                  if (!msg) return false;
                  var str = String(msg).toLowerCase();
                  return str.indexOf('metamask') !== -1 ||
                         str.indexOf('ethereum') !== -1 ||
                         str.indexOf('failed to connect') !== -1 ||
                         str.indexOf('user rejected') !== -1 ||
                         str.indexOf('wallet') !== -1;
                }
                window.addEventListener('unhandledrejection', function(e) {
                  if (shouldIgnore(e.reason && (e.reason.message || e.reason))) {
                    e.preventDefault();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                  }
                }, true);
                window.addEventListener('error', function(e) {
                  if (shouldIgnore(e.message || (e.error && e.error.message))) {
                    e.preventDefault();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                  }
                }, true);
                window.addEventListener('beforeinstallprompt', function(e) {
                  e.preventDefault();
                  window.__fahiDeferredPrompt = e;
                  window.dispatchEvent(new CustomEvent('fahi-pwa-ready'));
                });
                if ('${process.env.FAHI_EMBEDDED || '0'}' !== '1' && 'serviceWorker' in navigator) {
                  var registerSW = function() {
                    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function() {});
                  };
                  if (document.readyState === 'complete') {
                    registerSW();
                  } else {
                    window.addEventListener('load', registerSW);
                  }
                }
              })();
            `,
          }}
        />
        {children}
      </body>
    </html>
  );
}
