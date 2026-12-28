import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // cho máy khác trong mạng truy cập
    port: 5173,
    // Cho phép tên miền tạm của cloudflared / ngrok
    allowedHosts: [".trycloudflare.com", ".ngrok-free.app", ".ngrok-free.dev", ".ngrok.app", ".ngrok.io", process.env.PUBLIC_HOST].filter(Boolean),
    // Web và API chung một địa chỉ: /api được chuyển tiếp sang Gateway
    proxy: { "/api": process.env.API_PROXY_TARGET || "http://localhost:8081" }
  }
});
