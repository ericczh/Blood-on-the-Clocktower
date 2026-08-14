import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// dev: /api 代理到后端(5556);build: 产物输出到 backend/app/static_dist 供 FastAPI 托管
export default defineConfig({
    plugins: [react()],
    server: {
        port: 5173,
        proxy: {
            '/api': 'http://127.0.0.1:5556',
            '/grimoire': 'http://127.0.0.1:5556', // 官方魔典素材(角色图/图标/字体)
        },
    },
    build: {
        outDir: '../backend/app/static_dist',
        emptyOutDir: true,
    },
});
