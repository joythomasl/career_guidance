'use strict';

// This entry point runs inside one disposable gVisor container per test case.
const { spawnSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');

const { language, code, input } = JSON.parse(readFileSync(0, 'utf8'));
const runtimeOptions = {
  cwd: '/work',
  env: { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/work' },
  encoding: 'utf8',
  maxBuffer: 64 * 1024,
  killSignal: 'SIGKILL',
};

function execute(executable, args, stdin, timeout) {
  return spawnSync(executable, args, { ...runtimeOptions, input: stdin, timeout });
}

function compile(executable, args) {
  const result = execute(executable, args, '', 7000);
  if (result.status === 0) return;
  process.stderr.write(result.stderr || 'Compilation failed');
  process.exitCode = 101;
}

const commands = {
  python: { file: 'solution.py', run: ['python3', '-I', '-S', '-B', 'solution.py'] },
  javascript: { file: 'solution.js', run: ['node', 'solution.js'] },
  c: { file: 'solution.c', build: ['gcc', 'solution.c', '-O2', '-o', 'solution'], run: ['./solution'] },
  cpp: { file: 'solution.cpp', build: ['g++', 'solution.cpp', '-O2', '-std=c++20', '-o', 'solution'], run: ['./solution'] },
  java: {
    file: 'Main.java',
    build: ['javac', '-J-Xmx96m', '-J-XX:ActiveProcessorCount=1', 'Main.java'],
    run: ['java', '-Xmx96m', '-XX:ActiveProcessorCount=1', '-cp', '/work', 'Main'],
  },
};

const { file, build, run } = commands[language];
const source = language === 'java' ? code.replace(/public\s+class\s+\w+/, 'public class Main') : code;
writeFileSync(file, source, { encoding: 'utf8', mode: 0o600 });
if (build) compile(build[0], build.slice(1));
if (!process.exitCode) {
  const result = execute(run[0], run.slice(1), input, 2000);
  if (result.error?.code === 'ETIMEDOUT') {
    process.stderr.write('Time limit exceeded');
    process.exitCode = 102;
  } else if (result.error?.code === 'ENOBUFS') {
    process.stderr.write('Output limit exceeded');
    process.exitCode = 102;
  } else {
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    process.exitCode = result.status === 0 ? 0 : 1;
  }
}
