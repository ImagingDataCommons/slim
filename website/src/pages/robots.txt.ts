import type { APIContext } from 'astro'

/** Allows every crawler and points it at the sitemap of the deployed site */
export function GET(context: APIContext): Response {
  const lines = ['User-agent: *', 'Allow: /']
  if (context.site !== undefined) {
    lines.push(`Sitemap: ${new URL('sitemap-index.xml', context.site).href}`)
  }
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
