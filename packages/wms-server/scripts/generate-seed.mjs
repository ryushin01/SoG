// 데모 시드 파일(seed/demo-seed.json)을 다시 만듭니다: pnpm --filter @sog/wms-server seed
// 생성기(src/seed-generator.ts, Faker 고정 seed)를 esbuild로 묶어 Node에서 돌립니다.
// 브라우저 안 데모 서버가 정적 파일로 받도록 두 앱의 public/에도 같은 파일을 씁니다(앱 JS 묶음에 넣지 않음).
import { build } from 'esbuild';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = await mkdtemp(join(tmpdir(), 'sog-seed-'));
try {
  const outfile = join(dir, 'generate.mjs');
  await build({
    entryPoints: [join(pkg, 'src/seed-generator.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'warning',
  });
  const { generateSeed, serializeSeed } = await import(pathToFileURL(outfile).href);
  const generated = generateSeed();
  const text = serializeSeed(generated);
  const targets = [
    'packages/wms-server/seed/demo-seed.json',
    'apps/backoffice/public/demo-seed.json',
    'apps/count/public/demo-seed.json',
  ];
  for (const target of targets) await writeFile(join(pkg, '../..', target), text);
  const counts = Object.entries(generated.stores)
    .map(([store, rows]) => `${store} ${rows.length}`)
    .join(', ');
  console.log(`${targets.join(', ')} (seed ${generated.seed}): ${counts}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
