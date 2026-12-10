import React from "react";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "@/components/sodium/styles.css";
import "./globals.css";
import { ConvexClientProvider } from "./convex-context-provider";
import { ConvexAuthNextjsServerProvider } from "@convex-dev/auth/nextjs/server";
import { Toaster } from "@/components/sodium/ui/toast";
import { SodiumPortalProvider } from "@/lib/sodium/portal";
import { ThemeProvider } from "@/components/theme-provider";
import { EditorSettingsProvider } from "@/contexts/editor-settings-context";
import { ServiceWorker } from "@/components/service-worker";
import { SITE_DESCRIPTION, SITE_NAME, SITE_PROMISE, SODIUM, siteUrl } from "@/lib/site";

const defaultTitle = `${SITE_NAME}: ${SITE_PROMISE.replace(/\.$/, "")}`;

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  applicationName: SITE_NAME,
  title: { default: defaultTitle, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: defaultTitle,
    description: SITE_DESCRIPTION,
    url: "/",
    locale: "en",
  },
  twitter: { card: "summary_large_image", title: defaultTitle, description: SITE_DESCRIPTION },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The on-screen keyboard shrinks the page instead of covering it, so a bar stuck to the bottom of the screen (the
  // note's bar on a phone) sits on the keyboard. Chrome on Android follows it; Safari ignores it, and the bar follows
  // the visual viewport there (see useKeyboardInset).
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: SODIUM.light.page },
    { media: "(prefers-color-scheme: dark)", color: SODIUM.dark.page },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <ConvexAuthNextjsServerProvider>
      <html lang="en" suppressHydrationWarning>
        <body className="sodium">
          <ThemeProvider
            attribute={["class", "data-theme"]}
            defaultTheme="light"
            enableSystem={true}
            storageKey="monotes-theme"
            disableTransitionOnChange
            nonce={nonce}
          >
            <SodiumPortalProvider>
              <EditorSettingsProvider>
                <ConvexClientProvider>{children}</ConvexClientProvider>
              </EditorSettingsProvider>
              <Toaster />
              <ServiceWorker />
            </SodiumPortalProvider>
          </ThemeProvider>
        </body>
      </html>
    </ConvexAuthNextjsServerProvider>
  );
}
