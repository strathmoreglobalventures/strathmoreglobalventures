import { useEffect } from 'react';

interface SeoProps {
  title: string;
  description?: string;
  path?: string;
  image?: string;
  noindex?: boolean;
}

const DEFAULT_SITE_NAME = 'Strathmore Global Ventures';
const DEFAULT_IMAGE = '/favicon-192.png';

const ensureMetaTag = (selector: string, attributes: Record<string, string>, content: string) => {
  let tag = document.head.querySelector(selector) as HTMLMetaElement | null;

  if (!tag) {
    tag = document.createElement('meta');
    Object.entries(attributes).forEach(([key, value]) => tag?.setAttribute(key, value));
    document.head.appendChild(tag);
  }

  tag.setAttribute('content', content);
};

const ensureLinkTag = (selector: string, attributes: Record<string, string>) => {
  let tag = document.head.querySelector(selector) as HTMLLinkElement | null;

  if (!tag) {
    tag = document.createElement('link');
    document.head.appendChild(tag);
  }

  Object.entries(attributes).forEach(([key, value]) => tag?.setAttribute(key, value));
};

const Seo = ({ title, description, path = '/', image = DEFAULT_IMAGE, noindex = false }: SeoProps) => {
  useEffect(() => {
    const origin = window.location.origin;
    const canonicalUrl = new URL(path, origin).toString();
    const imageUrl = new URL(image, origin).toString();
    const robotsContent = noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

    document.title = title;

    ensureMetaTag('meta[name="description"]', { name: 'description' }, description);
    ensureMetaTag('meta[name="robots"]', { name: 'robots' }, robotsContent);
    ensureMetaTag('meta[property="og:title"]', { property: 'og:title' }, title);
    ensureMetaTag('meta[property="og:description"]', { property: 'og:description' }, description);
    ensureMetaTag('meta[property="og:image"]', { property: 'og:image' }, imageUrl);
    ensureMetaTag('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl);
    ensureMetaTag('meta[property="og:type"]', { property: 'og:type' }, 'website');
    ensureMetaTag('meta[property="og:site_name"]', { property: 'og:site_name' }, DEFAULT_SITE_NAME);
    ensureMetaTag('meta[name="twitter:card"]', { name: 'twitter:card' }, 'summary_large_image');
    ensureMetaTag('meta[name="twitter:title"]', { name: 'twitter:title' }, title);
    ensureMetaTag('meta[name="twitter:description"]', { name: 'twitter:description' }, description);
    ensureMetaTag('meta[name="twitter:image"]', { name: 'twitter:image' }, imageUrl);

    ensureLinkTag('link[rel="canonical"]', { rel: 'canonical', href: canonicalUrl });
    ensureLinkTag('link[rel="icon"][sizes="16x16"]', { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' });
    ensureLinkTag('link[rel="icon"][sizes="32x32"]', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' });
    ensureLinkTag('link[rel="icon"][sizes="192x192"]', { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/favicon-192.png' });
    ensureLinkTag('link[rel="apple-touch-icon"]', { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' });
  }, [description, image, noindex, path, title]);

  return null;
};

export default Seo;
