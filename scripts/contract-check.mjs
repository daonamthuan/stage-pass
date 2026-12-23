#!/usr/bin/env node
// Usage: node scripts/contract-check.mjs [--url http://localhost:3000] [contract.yaml]
// Logs in first when INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are set (002 research R15).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Pinned by digest too: a re-pushed tag cannot change what runs.
const IMAGE =
  'schemathesis/schemathesis:4.35.3@sha256:2ecd870f728df128546c8515c75f37060879ba998c19913a5fd1fdfe631ae3b5';
const DEFAULT_URL = 'http://localhost:3000';
const DEFAULT_CONTRACT = 'packages/contracts/openapi.yaml';
// not_a_server_error is left out: readiness returns 503 by design (ADR 0001).
const CHECKS = [
  'status_code_conformance',
  'content_type_conformance',
  'response_schema_conformance',
  'response_headers_conformance',
];
const CONTAINER_CONTRACT = '/contract.yaml';
const CONFIG = 'scripts/schemathesis.toml';
const CONTAINER_CONFIG = '/schemathesis.toml';
const DOCKER_MISSING_EXIT = 2;
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  let url = DEFAULT_URL;
  let contract = DEFAULT_CONTRACT;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--url') {
      index += 1;
      url = argv[index] ?? url;
    } else if (arg.startsWith('--url=')) {
      url = arg.slice('--url='.length);
    } else {
      contract = arg;
    }
  }
  return { url, contract };
}

function isDockerAvailable() {
  const result = spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], {
    encoding: 'utf8',
  });
  return result.status === 0;
}

/** Docker Desktop runs containers in a VM, which reaches the host as host.docker.internal. */
function dockerNetwork(url) {
  if (process.platform === 'linux') {
    return { networkArgs: ['--network', 'host'], targetUrl: url };
  }
  const target = new URL(url);
  if (LOOPBACK_HOSTS.includes(target.hostname)) {
    target.hostname = 'host.docker.internal';
  }
  return { networkArgs: [], targetUrl: target.toString().replace(/\/$/, '') };
}

/** Keeps a path in the base URL, such as `/stagepass/`. */
function endpoint(baseUrl, route) {
  return `${baseUrl.replace(/\/+$/, '')}${route}`;
}

function assertSafeForCredentials(url) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' && !LOOPBACK_HOSTS.includes(hostname)) {
    throw new Error(`${hostname} needs an https:// URL, because the check sends a password to it`);
  }
}

async function requestJson(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`${new URL(url).pathname} answered ${String(response.status)}`);
  }
  return response.json();
}

async function logIn(url, email, password) {
  const { accessToken } = await requestJson(endpoint(url, '/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Normalized like the seeded account; the API refuses a padded address over 320 characters.
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  return accessToken;
}

/** Without a token, protected endpoints only ever answer 401, so little of them is checked. */
async function authorizationArgs(url) {
  const { INITIAL_ADMIN_EMAIL: email, INITIAL_ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) {
    console.log(
      'INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are not set: checking without login.',
    );
    return [];
  }
  assertSafeForCredentials(url);
  const authorization = `Bearer ${await logIn(url, email, password)}`;
  const { role } = await requestJson(endpoint(url, '/users/me'), {
    headers: { Authorization: authorization },
  });
  // Every privileged request would get a documented 403, and the check would pass.
  if (role !== 'admin') {
    throw new Error('the initial admin is no longer an admin; use a fresh database');
  }
  console.log('Logged in as the initial admin. The check creates accounts and changes roles.');
  return ['--header', `Authorization: ${authorization}`];
}

async function main() {
  const { url, contract } = parseArgs(process.argv.slice(2));

  if (!isDockerAvailable()) {
    console.error(
      'Contract check needs Docker, but the Docker daemon is not reachable. ' +
        'Start Docker Desktop (or the Docker service) and try again.',
    );
    process.exit(DOCKER_MISSING_EXIT);
  }

  const contractPath = path.resolve(REPO_ROOT, contract);
  const contractInRepo = path.relative(REPO_ROOT, contractPath);
  // Docker would otherwise create an empty directory at a mistyped path and mount that.
  if (!existsSync(contractPath)) {
    console.error(`Contract check: ${contractInRepo} does not exist.`);
    process.exit(1);
  }
  const { networkArgs, targetUrl } = dockerNetwork(url);

  console.log(`Contract check: ${contractInRepo} against ${url}`);
  const headerArgs = await authorizationArgs(url);
  const result = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      ...networkArgs,
      // Only these two files are mounted, so the container never sees .env files.
      '-v',
      `${contractPath}:${CONTAINER_CONTRACT}:ro`,
      '-v',
      `${path.resolve(REPO_ROOT, CONFIG)}:${CONTAINER_CONFIG}:ro`,
      IMAGE,
      '--config-file',
      CONTAINER_CONFIG,
      'run',
      CONTAINER_CONTRACT,
      '--url',
      targetUrl,
      '--checks',
      CHECKS.join(','),
      ...headerArgs,
    ],
    { stdio: 'inherit' },
  );
  process.exit(result.status ?? 1);
}

try {
  await main();
} catch (error) {
  // `fetch` reports every network failure as "fetch failed" and puts the reason in `cause`.
  const reason = error.cause?.code ?? error.message;
  console.error(`Contract check could not start: ${reason}`);
  process.exit(1);
}
