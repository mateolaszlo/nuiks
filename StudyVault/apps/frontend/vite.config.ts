import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function parseAllowedHosts(): string[] {
  const allowedHosts = new Set(["localhost", "127.0.0.1"]);
  const publicBaseUrl = process.env.STUDYVAULT_PUBLIC_BASE_URL?.trim();
  const extraHosts = process.env.STUDYVAULT_FRONTEND_ALLOWED_HOSTS ?? "";

  if (publicBaseUrl) {
    try {
      const hostname = new URL(publicBaseUrl).hostname;
      if (hostname) {
        allowedHosts.add(hostname);
      }
    } catch {
      // Ignore invalid URLs and fall back to explicit host overrides.
    }
  }

  for (const host of extraHosts.split(",")) {
    const normalizedHost = host.trim();
    if (normalizedHost) {
      allowedHosts.add(normalizedHost);
    }
  }

  return [...allowedHosts];
}

const allowedHosts = parseAllowedHosts();

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    allowedHosts,
  },
});
