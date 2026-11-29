import { existsSync } from 'node:fs';

if (!process.env.npm_config_user_agent?.startsWith('pnpm/')) {
  console.error('Use pnpm instead.');
  process.exit(1);
}

const otherLocks = ['package-lock.json', 'yarn.lock'].filter(existsSync);
if (otherLocks.length) {
  console.error(`Remove conflicting lockfiles before installing: ${otherLocks.join(', ')}`);
  process.exit(1);
}
