import { bootstrap } from '../bootstrap.js';
import { seedDemo } from './seedDemo.js';

const ctx = await bootstrap({ migrate: true });
if (ctx.config.isProduction && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
  console.error('Refusing to seed demo data in production. Set ALLOW_PRODUCTION_SEED=true to override.');
  process.exit(1);
}
const result = await seedDemo(ctx, { timeZone: process.env.DEMO_TIME_ZONE });
console.log(`Demo account ready → ${result.email} / ${result.password} (or use "Explore the demo" on the login page)`);
await ctx.db.close();
