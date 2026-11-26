import { defineConfig } from 'vite';

// Preload the two fonts the first screen needs (Hebrew display + body) straight from <head>,
// so they don't wait for the CSS to be parsed before downloading.
const CRITICAL_FONTS = [/karantina-hebrew-700-normal.*\.woff2$/, /rubik-hebrew-400-normal.*\.woff2$/];
function preloadFonts() {
  return {
    name: 'preload-critical-fonts',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const files = Object.keys(ctx.bundle).filter((f) => CRITICAL_FONTS.some((re) => re.test(f)));
        const tags = files.map((f) => `<link rel="preload" href="./${f}" as="font" type="font/woff2" crossorigin>`).join('\n  ');
        return html.replace('</title>', `</title>\n  ${tags}`);
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preloadFonts()],
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
