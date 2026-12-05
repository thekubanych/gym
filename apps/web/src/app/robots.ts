import type { MetadataRoute } from 'next';

/** The portal is closed: nothing may be indexed. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', disallow: '/' } };
}
