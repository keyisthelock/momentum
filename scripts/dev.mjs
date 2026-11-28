// Starts the backend and frontend dev servers together (cross-platform, no extra dependencies).
import { spawn } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const procs = [
  ['backend', [npm, ['run', 'dev', '-w', 'backend']]],
  ['frontend', [npm, ['run', 'dev', '-w', 'frontend']]],
].map(([name, [cmd, args]]) => {
  const child = spawn(cmd, args, { stdio: ['inherit', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const prefix = name === 'backend' ? '\x1b[32m[api]\x1b[0m ' : '\x1b[35m[web]\x1b[0m ';
  const pipe = (stream, out) =>
    stream.on('data', (buf) => out.write(buf.toString().split('\n').filter(Boolean).map((l) => prefix + l).join('\n') + '\n'));
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix}exited with code ${code}`);
    procs.forEach((p) => p !== child && p.kill());
    process.exit(code ?? 0);
  });
  return child;
});

process.on('SIGINT', () => procs.forEach((p) => p.kill('SIGINT')));
