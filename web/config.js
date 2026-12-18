/**
 * TubeCapsule Web Configuration
 *
 * Set WORKER_URL to your deployed Cloudflare Worker URL, e.g.:
 *   WORKER_URL: 'https://tubecapsule-worker.<your-subdomain>.workers.dev'
 *
 * Leave WORKER_URL empty ('') to run in built-in Demo Mode with a curated
 * archive of classic YouTube videos (2005–present) so the UI can be previewed immediately.
 */
window.TUBECAPSULE_CONFIG = {
  WORKER_URL: 'https://tubecapsule.a225tunc.workers.dev',
  DEFAULT_START_YEAR: 2010,
  DEFAULT_END_YEAR: 2014,
  DEFAULT_SKIN: 'classic-2015-light',
  PAGE_SIZE: 12
};
