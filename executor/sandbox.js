'use strict';

const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');

const MAX_OUTPUT = 64 * 1024;
const image = process.env.EXECUTOR_SANDBOX_IMAGE || 'jobway-sandbox:local';
if (!/^[a-z0-9][a-zA-Z0-9./:@_-]{0,199}$/.test(image)) {
  throw new Error('Invalid executor sandbox image');
}

class SandboxUnavailable extends Error {}

let cleanupFailed = false;

function docker(args, timeout, input) {
  return new Promise(resolve => {
    const child = execFile('docker', args, { timeout, maxBuffer: MAX_OUTPUT, encoding: 'utf8', killSignal: 'SIGKILL' },
      (error, stdout, stderr) => resolve({ error, stdout, stderr }));
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

async function checkSandbox() {
  if (cleanupFailed) return false;
  const runtime = await docker(['info', '--format', '{{json .}}'], 2000);
  if (runtime.error) return false;
  try {
    const info = JSON.parse(runtime.stdout);
    if (!info.Runtimes?.runsc || !info.MemoryLimit || !info.SwapLimit || !info.CpuCfsQuota || !info.PidsLimit) {
      return false;
    }
    const result = await docker(['image', 'inspect', '--format', '{{.Id}}', image], 2000);
    return !result.error && /^sha256:[a-f0-9]{64}$/.test(result.stdout.trim());
  } catch {
    return false;
  }
}

async function runCase(language, code, input, deadline) {
  if (cleanupFailed) throw new SandboxUnavailable();
  const name = `jobway-case-${randomUUID()}`;
  const created = await docker([
    'create', '--runtime=runsc', '--pull=never', '--name', name,
    '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
    '--pids-limit=64', '--memory=256m', '--memory-swap=256m', '--cpus=1',
    '--shm-size=8m', '--log-driver=none', '--no-healthcheck',
    '--user=10001:10001', '--workdir=/work',
    '--tmpfs=/work:rw,exec,nosuid,nodev,size=32m,mode=1777',
    '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777',
    '--entrypoint=/usr/local/bin/node', '--interactive', image,
    '/opt/jobway/sandbox-job.js',
  ], 3000);
  // A failed create never starts a workload.
  if (created.error) throw new SandboxUnavailable();
  try {
    const timeLeft = deadline - Date.now();
    if (timeLeft <= 0) throw new SandboxUnavailable();
    const result = await docker(['start', '--attach', '--interactive', name],
      Math.min(timeLeft, 12_000), JSON.stringify({ language, code, input }));
    if (result.error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
      return { success: false, output: '', error: 'Output limit exceeded', stop: true };
    }
    if (result.error?.killed) {
      return { success: false, output: '', error: 'Time limit exceeded', stop: true };
    }
    // The Docker CLI can fail before the workload starts. Read the container's
    // state rather than treating an engine failure as a student verdict.
    const state = await docker(['inspect', '--format', '{{json .State}}', name], 2000);
    if (state.error) throw new SandboxUnavailable();
    const { Status, ExitCode, Error: startError } = JSON.parse(state.stdout);
    if (Status !== 'exited' || startError) throw new SandboxUnavailable();
    return {
      success: ExitCode === 0,
      compilationFailed: ExitCode === 101,
      stop: ExitCode === 102,
      output: result.stdout.slice(0, MAX_OUTPUT),
      error: ExitCode === 0 ? undefined : result.stderr.slice(0, 4000) || 'Execution failed',
    };
  } finally {
    const removed = await docker(['rm', '--force', name], 3000);
    if (removed.error) {
      cleanupFailed = true;
      throw new SandboxUnavailable();
    }
  }
}

module.exports = { checkSandbox, runCase, SandboxUnavailable };
