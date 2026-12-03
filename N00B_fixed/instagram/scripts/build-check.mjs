// Builds the website exactly as Cloudflare does (vite build), in memory only (nothing is written), and fails if the build fails.
// A broken stylesheet or an import that does not resolve passes the type check and every test, and then makes every deploy fail: this is the check that catches it BEFORE a push.
import { build } from 'vite';

try {
  await build({ logLevel: 'silent', build: { write: false, reportCompressedSize: false } });
  console.log('ok: the website builds.');
} catch (e) {
  console.error('FAIL the website does not build: ' + String((e && e.message) || e).split('\n').slice(0, 4).join(' | '));
  process.exit(1);
}
