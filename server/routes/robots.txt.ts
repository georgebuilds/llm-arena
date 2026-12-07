export default defineEventHandler((event) => {
  const { public: { siteUrl } } = useRuntimeConfig();
  const base = String(siteUrl || "https://llm-arena.app").replace(/\/+$/, "");
  setResponseHeader(event, "content-type", "text/plain; charset=utf-8");
  return `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
});
