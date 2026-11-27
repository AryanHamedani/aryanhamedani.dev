import type { APIRoute } from 'astro';
import { getGitHubPulse } from '../../lib/server/pulse';
import { getEnv, internalErrorJson, json } from '../../lib/server/runtime';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  try {
    const env = await getEnv(locals);
    const pulse = await getGitHubPulse(env);

    const cacheControl =
      pulse.source === 'fallback'
        ? 'no-store'
        : 'public, max-age=300, stale-while-revalidate=600';

    return json({ ok: true, data: pulse }, { headers: { 'cache-control': cacheControl } });
  } catch (error) {
    return internalErrorJson('pulse:GET', error);
  }
};
