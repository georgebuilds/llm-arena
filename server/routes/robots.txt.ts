export default defineEventHandler((event) => {
  const config = useRuntimeConfig();
  const rawSite = String(config.public?.siteUrl || "https://llm-arena.app").replace(/\/+$/, "");
  const basePath = String(config.app?.baseURL || "/").replace(/\/+$/, "");
  const base = basePath && !rawSite.endsWith(basePath) ? `${rawSite}${basePath}` : rawSite;
  setResponseHeader(event, "content-type", "text/plain; charset=utf-8");
  return `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
});
