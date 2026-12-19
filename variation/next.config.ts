import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    root: __dirname,
  },
  devIndicators: {
    position: "top-left",
  },
};

export default nextConfig;
