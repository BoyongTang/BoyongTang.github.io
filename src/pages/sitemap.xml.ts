import type { APIRoute } from 'astro';
import { facets } from '../data/facets';

export const GET: APIRoute = ({ site }) => {
  const origin = (site?.toString() ?? 'https://boyongtang.github.io').replace(/\/$/, '');
  const urls = ['/', ...facets.map((f) => `/sky/${f.id}/`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${origin}${u}</loc></url>`).join('\n')}
</urlset>
`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
