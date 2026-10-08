import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite"
import path from "path";
import runableAnalyticsPlugin from "./vite/__plugins/runable-analytics-plugin";
import honoDevPlugin from "./vite/__plugins/hono-dev-plugin";
import { securityHeaders } from "./src/api/lib/headers";
import assetOptimizerPlugin from "./vite/__plugins/asset-optimizer-plugin";

const root = path.resolve(__dirname, "../..");

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, root, '');
	Object.assign(process.env, env);

	return {
		// All env files live at the repo root — keep Vite's own env loading there too,
		// so packages/web/.env* files can never shadow the root .env.
		envDir: root,
		plugins: [honoDevPlugin(), react(), runableAnalyticsPlugin(), tailwind(), assetOptimizerPlugin()],
		resolve: {
			alias: {
				"@": path.resolve(__dirname, "./src/web"),
			},
		},
		build: {
			rollupOptions: {
				output: {
					// Separa as bibliotecas grandes do código do site: quem só abre o site
					// público não baixa o pacote de login, e o navegador guarda o React em
					// cache entre atualizações.
					manualChunks(id: string) {
						if (!id.includes("node_modules")) return;
						if (
							id.includes("node_modules/better-auth") ||
							id.includes("node_modules/@better-fetch") ||
							id.includes("node_modules/nanostores") ||
							id.includes("node_modules/@nanostores")
						)
							return "auth";
						if (
							id.includes("node_modules/react-dom") ||
							id.includes("node_modules/react/") ||
							id.includes("node_modules/scheduler")
						)
							return "react";
						if (id.includes("node_modules/zod")) return "zod";
					},
				},
			},
		},
		server: {
			// Usa a mesma porta do servidor publicado; não muda para outra ao reiniciar.
			port: Number(env.PORT),
			strictPort: true,
			allowedHosts: true,
            headers: securityHeaders(true),
			hmr: { overlay: false, },
			cors: false
		}
	};
});
