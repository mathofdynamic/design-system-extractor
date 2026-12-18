import { findChrome, launch } from './pw.mjs';
const exe = findChrome();
try { const b = await launch(); console.log('browser ok:', exe || 'playwright default', (await b.version())); await b.close(); }
catch (e) { console.error('browser failed:', e.message.split('\n')[0]); process.exit(1); }
