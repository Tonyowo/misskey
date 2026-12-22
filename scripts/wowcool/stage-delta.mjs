/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Run under the deployment lock. Never replace an existing asset or switch the manifest.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import path from 'node:path';
import * as zlib from 'node:zlib';

const [candidateArg, liveArg, mode] = process.argv.slice(2);
assert(candidateArg && liveArg && (!mode || mode === '--apply'));
const candidate = path.resolve(candidateArg);
const live = path.resolve(liveArg);
const apply = mode === '--apply';
for (const dir of [candidate, live]) assert.equal(fs.realpathSync(dir), path.resolve(dir));
const hash = data => createHash('sha256').update(data).digest('hex');
function read(file) {
	assert(fs.lstatSync(file).isFile(), file);
	assert.equal(fs.realpathSync(file), file);
	return fs.readFileSync(file);
}
const old = JSON.parse(read(path.join(candidate, 'old.json')));
const next = JSON.parse(read(path.join(candidate, 'new.json')));
const manifest = path.join(live, 'manifest.json');
assert.equal(hash(read(manifest)), old['manifest.json']);
assert.equal(hash(read(path.join(candidate, 'manifest.json'))), next['manifest.json']);
// Preflight the complete inventory before linking even the first file. Raw
// candidates already occupy disk. Only new compressed siblings need data blocks.
const disk = fs.statfsSync(live);
const reserve = 6200 * 1024 * 1024;
const planned = new Set();
let extra = 0;
let links = 0;
const sidecars = new Map();
let added = 0;
let shared = 0;
function stage(write) {
	for (const [name, sha] of Object.entries(next)) {
		assert(/^[\w.-]+(\/[\w.-]+)?$/.test(name) && !name.includes('..') && !name.split('/').includes('.'));
		if (name === 'manifest.json') continue;
		if (sha === true) {
			assert(/\.(br|gz)$/.test(name) && typeof next[name.slice(0, -3)] === 'string');
			continue;
		}
		const source = path.join(candidate, name);
		const dest = path.join(live, name);
		const exists = fs.existsSync(dest);
		const data = read(exists ? dest : source);
		assert.equal(hash(data), sha, name);
		if (Object.hasOwn(old, name)) assert(exists && old[name] === sha, name);
		if (!exists) {
			added++;
			if (write) {
				const dir = path.dirname(dest);
				fs.mkdirSync(dir, { recursive: true });
				assert.equal(fs.realpathSync(dir), dir);
				fs.linkSync(source, dest);
			}
		}
		for (const ext of ['.gz', '.br']) {
			if (next[name + ext] !== true) continue;
			const side = dest + ext;
			const key = sha + ext;
			if (!fs.existsSync(side)) {
				if (!write) {
					if (!Object.hasOwn(old, name) && planned.has(key)) {
						links++;
					} else {
						if (!Object.hasOwn(old, name)) planned.add(key);
						// Conservative upper bound, including one filesystem block of overhead.
						extra += (Math.ceil(data.length * 1.1 / disk.bsize) + 2) * disk.bsize;
					}
					continue;
				}
				assert.equal(fs.realpathSync(path.dirname(side)), path.dirname(side));
				if (!Object.hasOwn(old, name) && sidecars.has(key)) {
					fs.linkSync(sidecars.get(key), side);
					shared++;
				} else {
					const packed = ext === '.gz' ? zlib.gzipSync(data) : zlib.brotliCompressSync(data, {
						params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
					});
					const temp = path.join(candidate, randomUUID());
					fs.writeFileSync(temp, packed, { flag: 'wx', mode: 0o600 });
					try {
						fs.linkSync(temp, side);
					} finally {
						fs.unlinkSync(temp);
					}
				}
			}
			const packed = read(side);
			assert((ext === '.gz' ? zlib.gunzipSync(packed) : zlib.brotliDecompressSync(packed)).equals(data), side);
			if (!Object.hasOwn(old, name)) {
				if (write) sidecars.set(key, side);
				else planned.add(key);
			}
		}
	}
}
stage(false);
console.log({ sidecarBudgetBytes: extra, reusableSidecars: links, availableBytes: disk.bavail * disk.bsize });
if (apply && (extra || added || links)) {
	assert(disk.bavail * disk.bsize >= reserve + extra, 'insufficient deployment headroom');
	assert.equal(hash(read(manifest)), old['manifest.json']);
	added = 0;
	stage(true);
}
assert.equal(hash(read(manifest)), old['manifest.json']);
console.log({ apply, added, shared });
