import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://shankuusalon.com"),
  title: {
    default: "Shankuu Salon Dodoma | Online Booking for Braids & Beauty",
    template: "%s | Shankuu Salon Dodoma",
  },
  description:
    "Book your hairstyle and beauty appointment online at Shankuu Salon in Dodoma, Tanzania. Explore braids, locs, lashes and salon services, then request your appointment online.",
  applicationName: "Shankuu Salon",
  keywords: [
    "Shankuu Salon",
    "Shankuu Salon Dodoma",
    "Shankuu Salon online booking",
    "salon in Dodoma",
    "braids Dodoma",
    "hairstyles Dodoma",
    "online salon booking Tanzania",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "https://shankuusalon.com/",
    siteName: "Shankuu Salon",
    title: "Shankuu Salon Dodoma | Online Booking",
    description:
      "Book braids, locs, lashes and beauty appointments online at Shankuu Salon in Dodoma, Tanzania.",
    locale: "en_TZ",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
