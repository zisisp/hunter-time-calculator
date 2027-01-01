import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const inData = (name) => new URL(`../data/${name}`, import.meta.url);
const lastCommitDay = (name) => execFileSync('git', ['log', '-1', '--format=%cs', '--', inData(name).pathname], { cwd: inData('.'), encoding: 'utf8' }).trim();
const readJson = (name) => JSON.parse(fs.readFileSync(inData(name), 'utf8'));

export function nextVersion(version) {
  const [, major, minor] = /^(\d+)\.(\d+)$/.exec(version) ?? [];
  if (!major) throw new Error(`data/site.json needs a version like 1.0, not ${version}`);
  return `${major}.${Number(minor) + 1}`;
}

export const afterRelease = (site, today, versionChosenByHand) =>
  ({ version: versionChosenByHand ? site.version : nextVersion(site.version), updated: today });

export const afterNewData = (site, dataDates) =>
  ({ ...site, updated: [site.updated, ...dataDates].sort().at(-1) });

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [mode, hand] = process.argv.slice(2);
  const site = readJson('site.json');
  const next = {
    release: () => afterRelease(site, new Date().toISOString().slice(0, 10), hand === 'chosen-by-hand'),
    data: () => afterNewData(site, [readJson('offers.json').updated, readJson('mhn.json').updated, lastCommitDay('names-ja.json')]),
  }[mode]?.();
  if (!next) throw new Error('Say what was published: release or data');
  fs.writeFileSync(inData('site.json'), `{ "version": "${next.version}", "updated": "${next.updated}" }\n`);
  console.log(`Version ${next.version}, updated ${next.updated}.`);
}
