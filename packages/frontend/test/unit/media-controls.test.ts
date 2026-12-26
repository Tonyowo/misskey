/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { defineComponent, h, ref, shallowRef } from 'vue';
import MkLightboxControls from '@/components/MkLightbox.item.controls.vue';
import { DI } from '@/di.js';
import { i18n } from '@/i18n.js';

afterEach(cleanup);

function setupVideo() {
	const video = window.document.createElement('video');
	const play = vi.spyOn(video, 'play').mockResolvedValue(undefined);
	const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
	const clone = vi.spyOn(video, 'cloneNode');
	const media = shallowRef<HTMLVideoElement | null>(video);
	const view = render(MkLightboxControls, {
		props: { volume: 0.4, current: true },
		global: { provide: { [DI.mkLightboxItemMediaEl]: media } },
	});
	return { ...view, video, media, play, pause, clone };
}

test('media slider uses numeric zero and unmutes to the previous volume', async () => {
	const volume = ref(0.65);
	const view = render(defineComponent({
		setup: () => () => h(MkLightboxControls, {
			volume: volume.value,
			'onUpdate:volume': (value: number) => { volume.value = value; },
		}),
	}));
	try {
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityViewing.muteMedia }));
		expect(volume.value).toBe(0);
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityViewing.unmuteMedia }));
		expect(volume.value).toBe(0.65);
		await fireEvent.input(view.getByRole('slider', { name: i18n.ts.volume }), { target: { value: '0' } });
		expect(volume.value).toBe(0);
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityViewing.unmuteMedia }));
		expect(volume.value).toBe(0.65);
	} finally {
		view.unmount();
	}
});

test('play and pause work before canplay, while seeking waits for a known duration', async () => {
	const { video, play, pause, getByRole } = setupVideo();
	const seek = getByRole('slider', { name: i18n.ts._communityViewing.seekMedia }) as HTMLInputElement;
	expect(seek.disabled).toBe(true);
	await fireEvent.click(getByRole('button', { name: i18n.ts._communityViewing.playMedia }));
	expect(play).toHaveBeenCalledOnce();
	Object.defineProperty(video, 'paused', { value: false });
	await fireEvent.play(video);
	await fireEvent.waiting(video);
	await fireEvent.click(getByRole('button', { name: i18n.ts._communityViewing.pauseMedia }));
	expect(pause).toHaveBeenCalledOnce();
	Object.defineProperty(video, 'duration', { value: 60 });
	await fireEvent.loadedMetadata(video);
	expect(seek.disabled).toBe(false);
	await fireEvent.input(seek, { target: { value: '0.5' } });
	expect(video.currentTime).toBe(30);
});

test.each([
	[{ audioTracks: { length: 0 } }, true],
	[{ mozHasAudio: false }, true],
	[{ webkitAudioDecodedByteCount: 42 }, false],
	[{}, false],
] as const)('checks tracks on the active decoder without spawning a second player (%j)', async (tracks, silent) => {
	const { video, play, clone } = setupVideo();
	Object.assign(video, tracks);
	await fireEvent.playing(video);
	expect(video.loop).toBe(silent);
	expect(clone).not.toHaveBeenCalled();
	expect(play).not.toHaveBeenCalled();
	video.loop = false;
	await fireEvent.playing(video);
	expect(video.loop).toBe(false);
});

test.each(['audio', 'silent', 'manual', 'unmounted'])('waits for decoder progress before auto-looping (%s)', async mode => {
	const { video, unmount, clone } = setupVideo();
	const decoder = Object.assign(video, { webkitAudioDecodedByteCount: 0 });
	Object.defineProperty(video, 'paused', { value: false });
	Object.defineProperty(video, 'duration', { value: 18 });
	Object.defineProperty(video, 'played', { value: { length: 1, start: () => 0, end: () => video.currentTime } });
	await fireEvent.playing(video);
	expect(video.loop).toBe(false);
	video.currentTime = 0.02;
	await fireEvent.timeUpdate(video);
	expect(video.loop).toBe(false);
	if (mode === 'audio') decoder.webkitAudioDecodedByteCount = 89;
	if (mode === 'manual') {
		video.loop = true;
		video.loop = false;
		await new Promise(resolve => setTimeout(resolve, 0));
	}
	if (mode === 'unmounted') unmount();
	video.currentTime = 0.51;
	await fireEvent.timeUpdate(video);
	expect(video.loop).toBe(mode === 'silent');
	video.loop = false;
	await fireEvent.timeUpdate(video);
	expect(video.loop).toBe(false);
	expect(clone).not.toHaveBeenCalled();
});

test('delayed playback cannot restart a video after leaving the slide', async () => {
	const { video, pause, rerender } = setupVideo();
	await rerender({ current: false });
	await fireEvent.play(video);
	expect(pause).toHaveBeenCalledOnce();
});
