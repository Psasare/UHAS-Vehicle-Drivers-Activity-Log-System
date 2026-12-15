import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { auth } from "@/lib/auth/server";
import { TAB_SESSION_STORAGE_KEY } from "@/lib/auth/session-tab";
import { PwaRegister } from "@/components/pwa-register";
import { SessionTabGuard } from "@/components/session-tab-guard";
import "./globals.css";

const montserrat = localFont({
  src: [
    {
      path: "./fonts/montserrat-latin-wght-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "./fonts/montserrat-latin-wght-italic.woff2",
      weight: "100 900",
      style: "italic",
    },
  ],
  variable: "--font-montserrat",
  display: "swap",
});

const inter = localFont({
  src: [
    {
      path: "./fonts/inter-latin-wght-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: [
    {
      path: "./fonts/jetbrains-mono-latin-wght-normal.woff2",
      weight: "100 800",
      style: "normal",
    },
  ],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UHAS Vehicle & Driver Activity Log System",
  description:
    "University of Health and Allied Sciences (UHAS), Ho: daily driver activity logs, assigned vehicle records, daily car expenses, servicing, and department reports.",
  icons: {
    icon: "/images/uhas-crest.png",
    apple: "/images/uhas-crest.png",
  },
  appleWebApp: {
    capable: true,
    title: "UHAS Fleet",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#023C14",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let serverAuthUserId: string | null = null;
  try {
    const { data: session } = await auth.getSession();
    serverAuthUserId = session?.user?.id ?? null;
  } catch {
    serverAuthUserId = null;
  }

  const prePaintTabLockScript = serverAuthUserId
    ? `(function(){try{if(window.sessionStorage.getItem(${JSON.stringify(TAB_SESSION_STORAGE_KEY)})!==${JSON.stringify(serverAuthUserId)}){document.documentElement.setAttribute("data-session-locking","1");}}catch(e){}})();`
    : null;

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${montserrat.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <style
          dangerouslySetInnerHTML={{
            __html:
              'html[data-session-locking="1"] body > *:not([data-session-lock-screen]){visibility:hidden!important;pointer-events:none!important;}',
          }}
        />
        {prePaintTabLockScript && (
          <script dangerouslySetInnerHTML={{ __html: prePaintTabLockScript }} />
        )}
      </head>
      <body>
        <PwaRegister />
        <SessionTabGuard serverAuthUserId={serverAuthUserId} />
        {children}
      </body>
    </html>
  );
}
