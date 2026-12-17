import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "tz.co.shankuu.salon",
  appName: "Shankuu Salon",
  webDir: "mobile-web",
  server: {
    // The existing Next.js app is server-rendered and uses Supabase APIs.
    // Keep it hosted rather than trying to export it as a static site.
    url: "https://shankuu-salon-git-main-shankuu-salon.vercel.app",
    cleartext: false,
    allowNavigation: ["shankuu-salon-git-main-shankuu-salon.vercel.app"],
  },
};

export default config;
