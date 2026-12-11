// Counts game code: TypeScript under src/, without blank lines or comment lines.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

let total = 0;
for (const file of files('src').sort()) {
  const count = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => !/^\s*$|^\s*\/\/|^\s*\*|^\s*\/\*/.test(line)).length;
  total += count;
  console.log(String(count).padStart(6), file);
}
console.log(String(total).padStart(6), 'total');
