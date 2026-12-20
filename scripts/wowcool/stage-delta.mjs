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
const sidecars = new Map();
let added = 0;
let shared = 0;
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
		if (apply) {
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
			if (!apply) continue;
			assert.equal(fs.realpathSync(path.dirname(side)), path.dirname(side));
			if (!exists && sidecars.has(key)) {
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
				if (!exists) sidecars.set(key, side);
			}
		}
		const packed = read(side);
		assert((ext === '.gz' ? zlib.gunzipSync(packed) : zlib.brotliDecompressSync(packed)).equals(data), side);
	}
}
assert.equal(hash(read(manifest)), old['manifest.json']);
console.log({ apply, added, shared });
