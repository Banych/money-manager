// Reads a connection string on stdin, as pasted at scripts/migrate-prod.sh's
// hidden prompt, and prints it cleaned on stdout, or says on stderr why it is
// refused and exits 1 (src/lib/migrate/connection-string.ts). Takes it on
// stdin so it never shows in a process list.
const path = require('node:path');
const { createJiti } = require('jiti');

const root = path.join(__dirname, '..');
const jiti = createJiti(__filename, { alias: { '@': path.join(root, 'src') } });

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const { checkConnectionString } = await jiti.import(
    '@/lib/migrate/connection-string'
  );
  const { NONPROD_FINGERPRINTS } = await jiti.import('@/lib/seed/guard');
  const result = checkConnectionString(input, NONPROD_FINGERPRINTS);
  if (!result.ok) {
    console.error(result.error);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(result.url);
}

main().catch((error) => {
  // The message of an unexpected error is not printed: it could hold the input.
  console.error(
    'Could not check the connection string:',
    error?.name ?? 'error'
  );
  process.exitCode = 1;
});
