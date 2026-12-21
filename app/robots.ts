import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin/", "/api/", "/customer/"],
    },
    sitemap: "https://shankuusalon.com/sitemap.xml",
    host: "https://shankuusalon.com",
  };
}
