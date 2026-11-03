// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// https://astro.build/config
export default defineConfig({
	integrations: [
		starlight({
			title: 'local-db-branching-env',
			description:
				'Instant, isolated, copy-on-write PostgreSQL branches on your local machine — the Neon developer experience, no cloud.',
			social: [
				{ icon: 'github', label: 'GitHub', href: 'https://github.com/' },
			],
			sidebar: [
				{ label: 'Overview', slug: 'index' },
				{ label: 'Architecture', slug: 'architecture' },
				{ label: 'Getting Started', slug: 'getting-started' },
				{
					label: 'Guides',
					items: [
						{ label: 'Guides Overview', slug: 'guides' },
						{ label: 'Seeding a Project', slug: 'guides/seeding' },
						{ label: 'Git Worktree Pairing', slug: 'guides/worktrees' },
						{ label: 'Stop / Start Branches', slug: 'guides/stop-start' },
					],
				},
				{ label: 'CLI Reference', slug: 'cli-reference' },
				{ label: 'Configuration', slug: 'configuration' },
				{ label: 'LLM Skill', slug: 'llm-skill' },
				{ label: 'Troubleshooting', slug: 'troubleshooting' },
			],
		}),
	],
});
