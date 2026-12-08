import type { MetadataRoute } from 'next';

/** Lets the site install as an app (Safari: File → Add to Dock; Chrome/Edge: Install). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'G Matrix',
    short_name: 'G Matrix',
    description: 'Deal modelling, pipeline and annuity management for G Matrix.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f5f5f7',
    theme_color: '#f5f5f7',
    icons: [
      { src: '/brand/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
