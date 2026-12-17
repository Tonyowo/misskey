#!/bin/bash

# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

set -eu
cd "$(dirname "$0")"

# Resolve the same YAML, environment fallbacks and socket as the server.
exec node --input-type=module <<'JS'
import { get } from 'node:http';
import { loadConfig } from './packages/backend/built/config.js';

let config;
try {
	config = loadConfig();
} catch {
	console.error('Could not load server configuration');
	process.exit(1);
}
const { socket, port } = config;
const target = socket ? { socketPath: socket } : { host: '127.0.0.1', port };
const request = get({ ...target, path: '/healthz', signal: AbortSignal.timeout(4000) }, response => {
	response.resume();
	process.exitCode = response.statusCode === 200 ? 0 : 1;
});
request.on('error', () => { process.exitCode = 1; });
JS
