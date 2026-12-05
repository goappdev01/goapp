/* Local adapters use the same explicitly configured API as the mobile session. No historical fallback. */
function privateSpacesUrl(base = process.env.EXPO_PUBLIC_API_URL) {
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
    || !url.pathname.replace(/\/$/, '').endsWith('/api')) throw Error('AUTHORIZED_DEV_API_CONFIGURATION_REQUIRED');
  return url.href.replace(/\/$/, '') + '/supabase/admin/spaces/private-captures';
}
module.exports = { privateSpacesUrl };
