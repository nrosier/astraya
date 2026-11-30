/**
 * Release-order guard (#2088): the candidate image is pushed by digest, both
 * architectures are smoke-tested, and only then is the image signed and the
 * consumer tags written. The GitHub release waits for that image job.
 *
 * No YAML parser is a direct dependency, so the workflows are read as text, the
 * same way test/workflow-pins.test.ts reads them. Each assertion names the
 * property it locks.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW_DIR = join(import.meta.dirname, '..', '.github', 'workflows');

/** The workflow text with full-line comments removed, so prose cannot satisfy a check. */
function read(file: string): string {
  return readFileSync(join(WORKFLOW_DIR, file), 'utf8')
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
}

/** The lines under a top-level key (column 0), up to the next top-level key. */
function section(text: string, key: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line === `${key}:`);
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^\S/.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n');
}

/** The text of one job under `jobs:`, up to the next job key. */
function job(text: string, name: string): string {
  const lines = section(text, 'jobs').split('\n');
  const start = lines.findIndex((line) => line === `  ${name}:`);
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {2}[\w-]+:\s*$/.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n');
}

/** The steps of a job, each as the text after its `- ` marker. */
function steps(jobText: string): string[] {
  return jobText.split(/^ {6}- /m).slice(1);
}

/** The job names in an inline `needs:` (`needs: build` or `needs: [build, smoke]`). */
function needs(jobText: string): string[] {
  const value = /^ {4}needs:[ \t]*(.*)$/m.exec(jobText)?.[1]?.trim() ?? '';
  if (value === '') return [];
  return value
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

const docker = read('docker.yml');
const release = read('release.yml');
const dockerOn = section(docker, 'on');
const publish = job(docker, 'publish');
const build = job(docker, 'build');
const smoke = job(docker, 'smoke');

describe('docker.yml triggers (#2088)', () => {
  it('has no push trigger, so a branch push cannot publish an image', () => {
    expect(/^ {2}push:/m.test(dockerOn)).toBe(false);
  });

  it('is callable by release.yml through workflow_call', () => {
    expect(/^ {2}workflow_call:/m.test(dockerOn)).toBe(true);
  });
});

describe('build job (#2088)', () => {
  const candidate = steps(build).find((step) => step.includes('docker/build-push-action')) ?? '';

  it('pushes the candidate by digest (push-by-digest=true)', () => {
    expect(candidate).toContain('push-by-digest=true');
  });

  it('writes no consumer tag: the candidate build step has no tags: input', () => {
    expect(candidate).not.toBe('');
    expect(/^\s+tags:/m.test(candidate)).toBe(false);
  });
});

describe('smoke job (#2088)', () => {
  it('waits for build (needs includes build)', () => {
    expect(needs(smoke)).toContain('build');
  });

  it('covers amd64 on the ubuntu-latest runner', () => {
    expect(/arch: amd64\s*\n\s*runner: ubuntu-latest/.test(smoke)).toBe(true);
  });

  it('covers arm64 on the native ubuntu-24.04-arm runner', () => {
    expect(/arch: arm64\s*\n\s*runner: ubuntu-24\.04-arm/.test(smoke)).toBe(true);
  });

  it('has no continue-on-error, so a failed smoke fails the run', () => {
    expect(smoke).not.toContain('continue-on-error');
  });
});

describe('publish job (#2088)', () => {
  it('waits for build and smoke (needs includes both)', () => {
    expect(needs(publish)).toEqual(expect.arrayContaining(['build', 'smoke']));
  });

  it('signs before it writes any consumer tag (cosign sign precedes imagetools create)', () => {
    const signAt = publish.indexOf('cosign sign');
    const tagAt = publish.indexOf('imagetools create');
    expect(signAt).toBeGreaterThanOrEqual(0);
    expect(tagAt).toBeGreaterThanOrEqual(0);
    expect(signAt).toBeLessThan(tagAt);
  });
});

describe('consumer tag writes (#2088)', () => {
  it('imagetools create appears in publish', () => {
    expect(publish).toContain('imagetools create');
  });

  it('imagetools create does not appear in pr-image, build or smoke', () => {
    for (const text of [job(docker, 'pr-image'), build, smoke]) {
      expect(text).not.toContain('imagetools create');
    }
  });
});

describe('release.yml gate (#2088)', () => {
  const image = job(release, 'image');
  const githubRelease = job(release, 'github-release');

  it('image waits for verify (needs includes verify)', () => {
    expect(needs(image)).toContain('verify');
  });

  it('image calls docker.yml as a reusable workflow', () => {
    expect(/^ {4}uses:\s*\.\/\.github\/workflows\/docker\.yml/m.test(image)).toBe(true);
  });

  it('github-release waits for verify and image (needs includes both)', () => {
    expect(needs(githubRelease)).toEqual(expect.arrayContaining(['verify', 'image']));
  });
});
