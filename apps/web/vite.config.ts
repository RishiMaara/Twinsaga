import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
      "/mcp": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("react-dom") || id.includes("node_modules/react/") || id.includes("scheduler")) {
              return "vendor-react";
            }
            if (id.includes("lucide-react")) {
              return "vendor-icons";
            }
          }
          if (id.includes("components/ExplorePage")) return "page-explore";
          if (id.includes("components/GroupOrderView")) return "page-group";
          if (id.includes("components/ArchitecturePage")) return "page-architecture";
          if (id.includes("components/SupportPage")) return "page-support";
          if (id.includes("components/OrdersPage")) return "page-orders";
          if (id.includes("components/ProfilePage")) return "page-profile";
        },
      },
    },
  },
});
