import type { NextConfig } from "next";

const config: NextConfig = {
  // These two load files from disk at run time, so they must not be bundled.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  // Vercel only uploads files it can see being imported. PDF.js finds its worker
  // and fonts by path, so we list them here.
  outputFileTracingIncludes: {
    "/api/checks/hidden-text": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/standard_fonts/**",
      "./samples/hidden-text.pdf",
    ],
  },
};

export default config;
