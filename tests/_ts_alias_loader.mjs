import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function resolveTsFileCandidate(absBase) {
  const candidates = [
    absBase,
    `${absBase}.ts`,
    `${absBase}.tsx`,
    `${absBase}.js`,
    path.join(absBase, 'index.ts'),
    path.join(absBase, 'index.tsx'),
    path.join(absBase, 'index.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return pathToFileURL(c).href;
    }
  }
  return null;
}

function mapAliasPath(specifier) {
  const sub = specifier.slice(2); // strip "@/"
  if (
    sub.startsWith('engine/') ||
    sub.startsWith('network/') ||
    sub.startsWith('store/') ||
    sub.startsWith('types/')
  ) {
    return path.join(repoRoot, 'src', sub);
  }
  return path.join(repoRoot, sub);
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/dynamic') {
      return nextResolve('next/dynamic.js', context);
    }
    const parentUrl = context.parentURL || '';
    const isWorkspaceParent =
      parentUrl.startsWith('file:') && !parentUrl.includes('/node_modules/');

    if (isWorkspaceParent && specifier.startsWith('@/')) {
      const target = resolveTsFileCandidate(mapAliasPath(specifier));
      if (target) return nextResolve(target, context);
    }
    if (isWorkspaceParent && (specifier.startsWith('./') || specifier.startsWith('../'))) {
      const parentDir = path.dirname(fileURLToPath(parentUrl));
      const target = resolveTsFileCandidate(path.resolve(parentDir, specifier));
      if (target) return nextResolve(target, context);
    }
    return nextResolve(specifier, context);
  },
});
