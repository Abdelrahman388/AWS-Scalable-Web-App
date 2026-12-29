import type { NextConfig } from "next";

const config: NextConfig = {
  // Produces a self-contained server that EC2 can run without npm install.
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  poweredByHeader: false,
};

export default config;
