/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Inspect the active decoder after playback starts. Cloning the video would start
// a second network request and a detached player that can outlive the viewer.
export default function hasAudio(media: HTMLMediaElement & {
	audioTracks?: { length: number };
	mozHasAudio?: boolean;
	webkitAudioDecodedByteCount?: number;
}): boolean | undefined {
	if (media.audioTracks != null) return media.audioTracks.length > 0;
	if (media.mozHasAudio != null) return media.mozHasAudio;
	// Browsers without track information should keep normal playback.
	if (media.webkitAudioDecodedByteCount !== 0) return true;
	// Chromium can fire playing before decoding the first audio packet.
	// Measure actual playback rather than wall time spent buffering or seeking.
	if (media.paused || media.seeking) return undefined;
	const ranges = media.played;
	const elapsed = ranges.length ? ranges.end(ranges.length - 1) - ranges.start(ranges.length - 1) : 0;
	return elapsed >= Math.min(0.3, media.duration / 2) ? false : undefined;
}
