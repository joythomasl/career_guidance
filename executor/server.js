'use strict';

const express = require('express');
const { timingSafeEqual } = require('node:crypto');
const sandbox = require('./sandbox');

const MAX_CODE = 50_000;
const MAX_INPUT = 64_000;
const MAX_CASES = 10;
const MAX_ACTIVE_JOBS = 2;
const JOB_TIMEOUT = 45_000;
const LANGUAGES = new Set(['python', 'javascript', 'c', 'cpp', 'java']);

function asText(value) {
  return typeof value === 'string' ? value : JSON.stringify(value ?? '');
}

function createApp({ token, runCase = sandbox.runCase, checkSandbox = sandbox.checkSandbox }) {
  const app = express();
  let activeJobs = 0;
  const parseJob = express.json({ limit: '128kb', strict: true, inflate: false });

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    });
    next();
  });

  const expectedToken = Buffer.from(token);
  const authorize = (req, res, next) => {
    if (expectedToken.length < 32) return res.status(503).json({ error: 'Executor disabled' });
    const match = /^Bearer (\S+)$/i.exec(req.get('authorization') || '');
    const supplied = Buffer.from(match?.[1] || '');
    if (supplied.length !== expectedToken.length || !timingSafeEqual(supplied, expectedToken)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
  };

  function executeJob(handler) {
    return async (req, res, next) => {
      if (activeJobs >= MAX_ACTIVE_JOBS) {
        return res.set('Retry-After', '1').status(429).json({ error: 'Execution capacity reached' });
      }
      activeJobs++;
      try {
        if (!await checkSandbox()) throw new sandbox.SandboxUnavailable();
        await handler(req, res, Date.now() + JOB_TIMEOUT);
      } catch (error) {
        if (error instanceof sandbox.SandboxUnavailable) {
          return res.status(503).json({ error: 'Isolated execution unavailable' });
        }
        next(error);
      } finally {
        activeJobs--;
      }
    };
  }

  function validateJob(withCases) {
    return (req, res, next) => {
      const body = req.body;
      if (!body || typeof body.code !== 'string' || !body.code.trim() || body.code.length > MAX_CODE) {
        return res.status(400).json({ error: 'Code must contain 1–50,000 characters' });
      }
      if (!LANGUAGES.has(body.language)) {
        return res.status(400).json({ error: 'Unsupported language' });
      }
      if (withCases) {
        if (!Array.isArray(body.testCases) || body.testCases.length < 1 || body.testCases.length > MAX_CASES ||
            body.testCases.some(tc => !tc || typeof tc !== 'object' || Array.isArray(tc) ||
              Buffer.byteLength(asText(tc.input)) > MAX_INPUT ||
              Buffer.byteLength(asText(tc.expectedOutput ?? tc.output)) > MAX_INPUT ||
              (tc.expectedOutput == null && tc.output == null))) {
          return res.status(400).json({ error: 'Provide 1–10 valid test cases' });
        }
      } else if (Buffer.byteLength(asText(body.input)) > MAX_INPUT) {
        return res.status(400).json({ error: 'Input is too large' });
      }
      next();
    };
  }

  app.post('/execute', authorize, parseJob, validateJob(false), executeJob(async (req, res, deadline) => {
    const { language, code, input } = req.body;
    const result = await runCase(language, code, asText(input), deadline);
    return res.json({
      status: result.success ? 'success' : 'error',
      output: result.success ? result.output : result.error,
    });
  }));

  app.post('/validate', authorize, parseJob, validateJob(true), executeJob(async (req, res, deadline) => {
    const { language, code, testCases } = req.body;
    const results = [];
    let passedCount = 0;
    for (const tc of testCases) {
      const started = Date.now();
      const result = await runCase(language, code, asText(tc.input), deadline);
      if (result.compilationFailed) {
        return res.json({ allPassed: false, stage: 'compilation', error: result.error,
          passedCount: 0, totalCount: testCases.length, results: [] });
      }
      const actualOutput = result.output.trim();
      const expectedOutput = asText(tc.expectedOutput ?? tc.output).trim();
      const passed = result.success && actualOutput === expectedOutput;
      if (passed) passedCount++;
      results.push({
        testCase: results.length + 1, passed, actualOutput, expectedOutput,
        timeMs: Date.now() - started, ...(result.error ? { error: result.error } : {}),
      });
      if (result.stop) break;
    }
    return res.json({ allPassed: passedCount === testCases.length, passedCount,
      totalCount: testCases.length, stage: 'execution', results });
  }));

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'Job Way Executor' }));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    if (error.type === 'encoding.unsupported') return res.status(415).json({ error: 'Compressed bodies are unsupported' });
    if (error.status === 400) return res.status(400).json({ error: 'Invalid request' });
    return res.status(500).json({ error: 'Executor failure' });
  });
  return app;
}

if (require.main === module) {
  const token = (process.env.EXECUTOR_TOKEN || '').trim();
  if (process.env.NODE_ENV === 'production' && token.length < 32) {
    throw new Error('EXECUTOR_TOKEN must contain at least 32 characters in production');
  }
  const port = Number(process.env.PORT || 8080);
  const host = process.env.EXECUTOR_BIND_HOST || '127.0.0.1';
  createApp({ token }).listen(port, host, () => console.log(`Executor listening on ${host}:${port}`));
}

module.exports = { createApp };
