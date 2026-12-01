import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 2026-12-01：口播工作台（/studio）和审稿页（/confirm）并进了 /admin。
  // 旧地址留着跳转：客户的收藏、已经发出去的邮件和 App 里的链接都不能坏。具体的排在通配的前面。
  async redirects() {
    return [
      { source: "/studio", destination: "/admin/scripts", permanent: false },
      { source: "/studio/showcase", destination: "/admin/preview", permanent: false },
      { source: "/studio/:path*", destination: "/admin/:path*", permanent: false },
      { source: "/confirm", destination: "/admin/review", permanent: false },
    ];
  },
};

export default nextConfig;
