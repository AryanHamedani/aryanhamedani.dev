export interface SocialLink {
  label: string;
  href: string;
  handle: string;
  external: boolean;
}

export interface TimelineEntry {
  organization: string;
  organizationUrl?: string;
  role: string;
  period: string;
  location: string;
  summary: string;
  highlights: string[];
  progression?: Array<{
    role: string;
    period: string;
  }>;
}

export interface SkillGroup {
  category: string;
  items: string[];
}

export interface NowItem {
  area: string;
  detail: string;
}

export interface Profile {
  name: string;
  role: string;
  headline: string;
  subheadline: string;
  location: string;
  timezone: string;
  availability: string;
  email: string;
  resumePath: string;
  siteUrl: string;
  bio: string[];
  personalNote: {
    title: string;
    paragraphs: string[];
  };
  social: SocialLink[];
  timeline: TimelineEntry[];
  education: {
    institution: string;
    program: string;
    period: string;
    note: string;
  };
  skills: SkillGroup[];
  now: {
    updatedAt: string;
    intro: string;
    items: NowItem[];
  };
}

export const profile: Profile = {
  name: 'Aryan Hamedani',
  // TODO: confirm with Aryan — canonical title: "Technical Manager & Backend Developer" (resume) vs "Associate Technical Manager & Backend Engineer" (previous portfolio)
  role: 'Backend Engineer & Technical Manager',
  headline: 'Backend systems that survive growth without stopping production.',
  subheadline:
    'Backend engineer and technical manager at Idekavan, leading Dobare — a multi-tenant customer-loyalty SaaS — and reliability work on the shared messaging infrastructure behind it.',
  location: 'Tehran, Iran',
  timezone: 'Asia/Tehran',
  availability: 'Open to remote roles while remaining in Iran.',
  email: 'aryn.hmd@gmail.com',
  resumePath: '/assets/Aryan-Hamedani-Resume.pdf',
  siteUrl: 'https://aryanhamedani.dev',
  bio: [
    'I build and operate backend systems that have to stay dependable while the product, data model, and engineering team change underneath them.',
    'At Idekavan, I lead the engineering team behind Dobare — a multi-tenant customer-loyalty platform for Iranian SMBs — and spend my time split between hands-on architecture, production reliability, mentoring, and working with product and executive stakeholders on technical priorities and unit economics.',
    'Most of my work sits in Python (Django, DRF, FastAPI, Celery), Go, PostgreSQL, Kafka, and Kubernetes. Outside product work, I build small, practical tools for Linux, networking, and developer workflows.',
  ],
  personalNote: {
    title: 'Tehran & Shadow',
    paragraphs: [
      'I work from Tehran, usually with a quiet terminal, a dark-mode editor calibrated for long sessions, and Shadow — my cat and resident supervisor — claiming whichever spot in the room catches the best light.',
      'Between production systems, I care about the small ergonomics that make daily computing calmer: honest system monitors, offline utilities, and color palettes that do not fight your eyes at 2 a.m.',
    ],
  },
  social: [
    {
      label: 'GitHub',
      href: 'https://github.com/AryanHamedani',
      handle: '@AryanHamedani',
      external: true,
    },
    {
      label: 'LinkedIn',
      href: 'https://linkedin.com/in/aryan-hamedani',
      handle: 'in/aryan-hamedani',
      external: true,
    },
    {
      label: 'Email',
      href: 'mailto:aryn.hmd@gmail.com',
      handle: 'aryn.hmd@gmail.com',
      external: false,
    },
    {
      label: 'RSS',
      href: '/rss.xml',
      handle: '/rss.xml',
      external: false,
    },
  ],
  timeline: [
    {
      organization: 'Idekavan Group (Dobare)',
      organizationUrl: 'https://idekavan.com',
      // TODO: confirm with Aryan — exact title & confirm Aug 2023 – Present (with Mar 2024 promotion) to close the Sep 2023–Feb 2024 gap in the resume header
      role: 'Technical Manager & Backend Engineer',
      period: 'Aug 2023 – Present',
      location: 'Tehran, Iran',
      summary:
        'Leading a four-person engineering team building Dobare, a multi-tenant customer-loyalty SaaS (automated SMS campaigns, segmentation, cashback/referral workflows, and POS/WordPress integrations), plus reliability work on shared messaging infrastructure.',
      progression: [
        { role: 'Technical Manager & Backend Engineer', period: 'Mar 2024 – Present' },
        { role: 'Backend Developer', period: 'Aug 2023 – Feb 2024' },
      ],
      highlights: [
        // TODO: confirm with Aryan — comfort publishing metrics not verifiable from git alone (99.9% availability, ~300 active merchant sites, 85–95% query load reduction, ~30% cluster resource reduction, and whether ~20× revenue growth stays resume-only)
        'Refactored a brownfield Django monolith in production into ~80 bounded-context apps with isolated Celery queues across ~45 Kubernetes pods, completing a live MongoDB → PostgreSQL cutover above 99.9% availability.',
        'Designed a single domain payment interface unifying nine Iranian payment gateways with verification registries and unique pending-intent constraints.',
        'Hardened the cross-product Go / Kafka messaging service with deferred webhook reconciliation, per-provider queue and transport isolation, and targeted caching (85–95% lower analytic-store query load).',
        'Built an internal Kubernetes cost-allocation tool reconciling Prometheus/Grafana pod metrics against infrastructure invoices, informing optimizations associated with ~30% lower cluster resource consumption.',
        'Shipped the public Dobare WordPress / WooCommerce plugin (PHP, Composer, Gutenberg block, REST controllers) connecting ~300 active merchant sites.',
        'Hired three engineers, established code-review and observability standards, and partner with leadership on roadmap trade-offs and product unit economics.',
      ],
    },
    {
      organization: 'Idekavan Group',
      organizationUrl: 'https://idekavan.com',
      role: 'Software Engineering Intern',
      // TODO: confirm with Aryan — internship start: May 2023 (HamGit onboarding May 29) vs June 2023 (resume)
      period: 'Jun 2023 – Aug 2023',
      location: 'Tehran, Iran',
      summary:
        'Joined under direct CTO mentorship to sharpen backend fundamentals — architecture, SDLC, query optimization, async patterns, and DevOps tooling — before moving full-time onto Dobare.',
      highlights: [
        'Worked through production-grade Django architecture, SQL performance analysis, async worker patterns, and CI/CD workflows.',
        'Transitioned into a full-time Backend Developer role on Dobare after three months.',
      ],
    },
    {
      organization: 'Ettesal Yekparcheh (Video Cake)',
      organizationUrl: 'https://videocake.ir',
      role: 'Backend Developer',
      period: 'Mar 2023 – May 2023',
      location: 'Tehran, Iran',
      summary:
        'Backend developer on a Django-based video conferencing platform deployed for large organizations and government bodies.',
      highlights: [
        'Built Single Sign-On (SSO) integration and microservice-style Django REST APIs.',
      ],
    },
    {
      organization: 'Maktab Sharif',
      organizationUrl: 'https://maktabsharif.ir',
      role: 'Teaching Assistant & Lecturer',
      period: 'Jan 2023 – Nov 2023',
      location: 'Tehran, Iran',
      summary:
        'Taught backend engineering fundamentals across three intensive project-based bootcamp cohorts (~120 students).',
      highlights: [
        'Delivered live lectures and one-on-one code reviews covering Python, Django, and FastAPI.',
        'Mentored students through production-style capstone projects and engineering interviews.',
      ],
    },
  ],
  education: {
    institution: 'Islamic Azad University',
    program: 'BE in Computer Engineering',
    period: '2019 – 2020',
    note: 'Incomplete — left mid-program to focus on software engineering. Military service completed.',
  },
  skills: [
    {
      category: 'Languages',
      items: ['Python', 'SQL', 'Go', 'Bash', 'TypeScript / JavaScript', 'PHP'],
    },
    {
      category: 'Backend & Async',
      items: ['Django', 'Django REST Framework', 'FastAPI', 'Celery', 'RabbitMQ', 'Kafka', 'gevent'],
    },
    {
      category: 'Data Stores',
      items: ['PostgreSQL', 'MongoDB', 'Redis', 'ClickHouse', 'Elasticsearch'],
    },
    {
      category: 'Infrastructure & Observability',
      items: ['Kubernetes', 'Docker', 'GitLab CI/CD', 'Nginx', 'Cloudflare Workers', 'Prometheus', 'Grafana', 'OpenTelemetry', 'Sentry'],
    },
    {
      category: 'Architecture & Leadership',
      items: ['Domain-Driven Design', 'Modular Monoliths', 'Zero-Downtime Migrations', 'Multi-Tenant SaaS', 'Hiring & Mentorship', 'SDLC Ownership'],
    },
  ],
  now: {
    updatedAt: '2026-11',
    intro:
      'A brief snapshot of what I am focused on right now — both at work and in my own time.',
    items: [
      {
        area: 'Dobare & Platform Reliability',
        detail:
          'Scaling multi-tenant backend workflows, tightening observability across async queues, and keeping operational complexity proportional to team size.',
      },
      {
        area: 'Open-Source Tooling',
        detail:
          'Maintaining django-signet, quarry, sidetunnel, and the 911 precision dark-theme suite for Linux and terminal workflows.',
      },
      {
        area: 'Writing',
        detail:
          'Documenting practical lessons from brownfield migrations, payment idempotency, and operating messaging pipelines under uneven third-party latency.',
      },
      {
        area: 'Away from the Keyboard',
        detail:
          'Quiet evenings in Tehran, refining my Linux desktop setup on Omarchy, and negotiating desk space with Shadow.',
      },
    ],
  },
};
