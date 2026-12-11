#!/usr/bin/env node
// Contract check (FR-013, AC-01.15, ADR 0001): runs Schemathesis 4 from its Docker image against
// a running API and fails when any response breaks the OpenAPI contract.
//
//   node scripts/contract-check.mjs [--url http://localhost:3000] [contract.yaml]
//
// Exit code and output pass straight through from Schemathesis.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Pinned by digest as well as tag: a re-pushed tag cannot change what runs (multi-arch index).
const IMAGE =
  'schemathesis/schemathesis:4.35.3@sha256:2ecd870f728df128546c8515c75f37060879ba998c19913a5fd1fdfe631ae3b5';
const DEFAULT_URL = 'http://localhost:3000';
const DEFAULT_CONTRACT = 'packages/contracts/openapi.yaml';
// not_a_server_error is left out on purpose: readiness returns 503 by design (ADR 0001).
const CHECKS = [
  'status_code_conformance',
  'content_type_conformance',
  'response_schema_conformance',
  'response_headers_conformance',
];
const CONTAINER_CONTRACT = '/contract.yaml';
const DOCKER_MISSING_EXIT = 2;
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

/**
 * On Linux the container shares the host network, so localhost works as-is. Docker Desktop
 * (Windows, macOS) runs containers in a VM, where the host is host.docker.internal.
 */
function dockerNetwork(url) {
  if (process.platform === 'linux') {
    return { networkArgs: ['--network', 'host'], targetUrl: url };
  }
  const target = new URL(url);
  if (['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
    target.hostname = 'host.docker.internal';
  }
  return { networkArgs: [], targetUrl: target.toString().replace(/\/$/, '') };
}

function main() {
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
  const result = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      ...networkArgs,
      // Only the contract is mounted, so the container never sees .env files or other secrets.
      '-v',
      `${contractPath}:${CONTAINER_CONTRACT}:ro`,
      IMAGE,
      'run',
      CONTAINER_CONTRACT,
      '--url',
      targetUrl,
      '--checks',
      CHECKS.join(','),
    ],
    { stdio: 'inherit' },
  );
  process.exit(result.status ?? 1);
}

main();
