import type { AppEnv, GitHubPulseData, PulseEvent, PulseRepo } from './types';

const FRESH_TTL_SECONDS = 900; // 15 minutes
const STALE_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface GitHubRepoApiItem {
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  pushed_at: string;
  fork: boolean;
  archived?: boolean;
}

interface GitHubEventApiItem {
  id: string;
  type: string;
  repo?: { name?: string };
  created_at: string;
  payload?: {
    commits?: Array<{ message?: string }>;
    action?: string;
    ref_type?: string;
    ref?: string;
  };
}

function summarizeEvent(event: GitHubEventApiItem): string {
  const repo = event.repo?.name ?? 'repository';
  switch (event.type) {
    case 'PushEvent': {
      const count = event.payload?.commits?.length ?? 0;
      return count > 0 ? `Pushed ${count} commit${count === 1 ? '' : 's'} to ${repo}` : `Pushed to ${repo}`;
    }
    case 'PullRequestEvent':
      return `${event.payload?.action ?? 'Updated'} a pull request in ${repo}`;
    case 'IssuesEvent':
      return `${event.payload?.action ?? 'Updated'} an issue in ${repo}`;
    case 'CreateEvent':
      return `Created ${event.payload?.ref_type ?? 'ref'} in ${repo}`;
    case 'ReleaseEvent':
      return `Published a release in ${repo}`;
    default:
      return `${event.type.replace(/Event$/, '')} in ${repo}`;
  }
}

export async function getGitHubPulse(
  env: Pick<AppEnv, 'PULSE_CACHE' | 'GITHUB_USERNAME' | 'GITHUB_TOKEN'>,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubPulseData> {
  const username = (env.GITHUB_USERNAME || 'AryanHamedani').trim();
  const freshKey = `github:pulse:fresh:${username.toLowerCase()}`;
  const staleKey = `github:pulse:stale:${username.toLowerCase()}`;

  if (env.PULSE_CACHE) {
    try {
      const cached = await env.PULSE_CACHE.get<GitHubPulseData>(freshKey, 'json');
      if (cached) {
        return { ...cached, stale: false, source: 'cache' };
      }
    } catch {
      // Ignore KV read errors and proceed to live fetch
    }
  }

  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'aryanhamedani.dev',
  };
  if (env.GITHUB_TOKEN?.trim()) {
    headers.authorization = `Bearer ${env.GITHUB_TOKEN.trim()}`;
  }

  try {
    const [reposRes, eventsRes] = await Promise.all([
      fetchImpl(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=12&type=owner`,
        { headers },
      ),
      fetchImpl(
        `https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=10`,
        { headers },
      ),
    ]);

    if (!reposRes.ok || !eventsRes.ok) {
      throw new Error(`GitHub API error: repos=${reposRes.status} events=${eventsRes.status}`);
    }

    const rawRepos = (await reposRes.json()) as GitHubRepoApiItem[];
    const rawEvents = (await eventsRes.json()) as GitHubEventApiItem[];

    const repos: PulseRepo[] = (Array.isArray(rawRepos) ? rawRepos : [])
      .filter((r) => !r.fork && !r.archived)
      .slice(0, 8)
      .map((r) => ({
        name: r.name,
        fullName: r.full_name,
        description: r.description,
        url: r.html_url,
        language: r.language,
        stars: r.stargazers_count,
        forks: r.forks_count,
        pushedAt: r.pushed_at,
      }));

    const recentEvents: PulseEvent[] = (Array.isArray(rawEvents) ? rawEvents : [])
      .slice(0, 8)
      .map((e) => ({
        id: e.id,
        type: e.type,
        repo: e.repo?.name ?? '',
        createdAt: e.created_at,
        summary: summarizeEvent(e),
      }));

    const data: GitHubPulseData = {
      username,
      repos,
      recentEvents,
      fetchedAt: new Date().toISOString(),
      stale: false,
      source: 'live',
    };

    if (env.PULSE_CACHE) {
      await Promise.allSettled([
        env.PULSE_CACHE.put(freshKey, JSON.stringify(data), {
          expirationTtl: FRESH_TTL_SECONDS,
        }),
        env.PULSE_CACHE.put(staleKey, JSON.stringify(data), {
          expirationTtl: STALE_TTL_SECONDS,
        }),
      ]);
    }

    return data;
  } catch {
    if (env.PULSE_CACHE) {
      try {
        const stale = await env.PULSE_CACHE.get<GitHubPulseData>(staleKey, 'json');
        if (stale) {
          return { ...stale, stale: true, source: 'stale-cache' };
        }
      } catch {
        // Fall through to empty graceful fallback
      }
    }

    return {
      username,
      repos: [],
      recentEvents: [],
      fetchedAt: new Date().toISOString(),
      stale: true,
      source: 'fallback',
    };
  }
}
