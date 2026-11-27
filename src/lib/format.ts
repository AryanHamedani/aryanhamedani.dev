export function formatIsoDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function estimateReadingTime(body: string | undefined | null, lang: 'en' | 'fa' = 'en'): string {
  const text = (body ?? '').replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>\-\[\]()]/g, ' ');
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wpm = lang === 'fa' ? 190 : 220;
  const minutes = Math.max(1, Math.round(words / wpm));
  return lang === 'fa' ? `${minutes} دقیقه مطالعه` : `${minutes} min read`;
}

export const PROJECT_CATEGORY_LABELS: Record<string, string> = {
  backend: 'Backend & Systems',
  infra: 'Infrastructure & Operations',
  desktop: 'Desktop & Linux',
  tooling: 'Developer Tooling',
  theme: 'Visual Craft & Themes',
};

export const PROJECT_CATEGORY_ORDER = ['backend', 'infra', 'tooling', 'desktop', 'theme'] as const;
