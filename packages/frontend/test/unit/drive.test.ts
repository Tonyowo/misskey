/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { cleanup, fireEvent, render, waitFor, type RenderResult } from '@testing-library/vue';
import { afterEach, expect, test, vi } from 'vitest';
import { file, folder } from '../../.storybook/fakes.js';
import MkPostFormAttaches from '@/components/MkPostFormAttaches.vue';
import MkDrive from '@/components/MkDrive.vue';
import MkStickyContainer from '@/components/global/MkStickyContainer.vue';
import { apiWithDialog, confirm, contextMenu, popupMenu } from '@/os.js';
import { i18n } from '@/i18n.js';
import { formatUploadLimit, maxUploadBytes } from '@/utility/drive-limits.js';
import type { MenuSwitch } from '@/types/menu.js';

vi.mock('@/os.js', () => ({ contextMenu: vi.fn(), popupMenu: vi.fn(), confirm: vi.fn(), apiWithDialog: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: { enableInfiniteScroll: { value: false } } } }));
vi.mock('@/utility/drive.js', () => ({ selectDriveFolder: vi.fn().mockResolvedValue({ canceled: false, folders: [null] }) }));
vi.mock('@/instance.js', () => ({ instance: { maxFileSize: 100 * 1024 * 1024 } }));

const deleteFolderRequest = vi.fn();
const subfolder = folder('subfolder', 'Subfolder');
const rootFile = { ...file(), id: 'root-file', name: 'Root file', type: 'text/plain' };
const nestedFile = { ...rootFile, id: 'nested-file', name: 'Nested file', folderId: subfolder.id };

function renderDrive(select: 'file' | 'folder' | null = null, initialFolder: string | null = null, storage?: { usage: number; capacity: number }): RenderResult {
	vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
		const request = new Request(input, init);
		const { folderId } = await request.json() as { folderId: string | null };
		const { pathname } = new URL(request.url);
		switch (pathname) {
			case '/api/drive': return Response.json(storage);
			case '/api/drive/folders/delete':
				deleteFolderRequest(folderId);
				return new Response(null, { status: 204 });
			case '/api/drive/folders/show': return Response.json(subfolder);
			case '/api/drive/folders': return Response.json(folderId ? [] : [subfolder]);
			case '/api/drive/files': return Response.json(folderId ? [nestedFile] : [rootFile]);
			default: throw new Error(`Unexpected request: ${pathname}`);
		}
	});
	return render(MkDrive, {
		props: { select, initialFolder, multiple: select === 'file', standalone: storage != null },
		global: {
			components: { MkStickyContainer },
			directives: { anim: {}, appear: {} },
			stubs: { MkLoading: true, MkTip: true, MkDriveFileThumbnail: true, MkA: true },
		},
	});
}

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

test.each([
	{ usage: 0, capacity: 0, label: '0B' },
	{ usage: 256 * 1024 * 1024, capacity: 0, label: '256MB' },
	{ usage: 256 * 1024 * 1024, capacity: 1024 ** 3, label: '256MB / 1GB' },
])('Standalone drive shows actual usage and only renders a meter for positive capacity ($label)', async ({ usage, capacity, label }) => {
	const drive = renderDrive(null, null, { usage, capacity });
	await drive.findByText(`${i18n.ts._creator.used} ${label}`);
	expect(drive.queryByRole('progressbar') != null).toBe(capacity > 0);
});

test.each([10, 100, 150])('The upload hint and check respect both the server and the %s MB per-file limit', policyMb => {
	const limitMb = Math.min(100, policyMb);
	expect(maxUploadBytes(policyMb)).toBe(limitMb * 1024 * 1024);
	expect(formatUploadLimit(policyMb)).toBe(i18n.tsx._uploader.maxFileSizeIsX({ x: `${limitMb}MB` }));
});

test.each([true, false])('Deleting a folder requires explicit confirmation (canceled: %s)', async canceled => {
	const drive = renderDrive();
	vi.mocked(confirm).mockResolvedValueOnce({ canceled });
	await fireEvent.contextMenu(await drive.findByTitle(subfolder.name));
	const remove = vi.mocked(contextMenu).mock.lastCall?.[0].find(item => item && 'action' in item && 'text' in item && item.text === i18n.ts.delete);
	if (!remove || !('action' in remove)) throw new Error('Delete action is missing');
	await remove.action(new PointerEvent('click'));

	expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
		danger: true,
		plainText: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.deleteAreYouSure({ x: subfolder.name }),
	}));
	expect(deleteFolderRequest).toHaveBeenCalledTimes(canceled ? 0 : 1);
	if (canceled) {
		expect(drive.queryByTitle(subfolder.name)).not.toBeNull();
	} else {
		expect(deleteFolderRequest).toHaveBeenCalledWith(subfolder.id);
		await waitFor(() => expect(drive.queryByTitle(subfolder.name)).toBeNull());
	}
});

test('Exiting Drive edit mode clears the selection before moving files from another folder', async () => {
	const drive = renderDrive();
	const menuButton = drive.getByRole('button');
	await fireEvent.click(menuButton);
	const edit = vi.mocked(popupMenu).mock.lastCall?.[0].find((item): item is MenuSwitch => item != null && 'type' in item && item.type === 'switch');
	if (!edit) throw new Error('Edit switch is missing');

	edit.ref.value = true;
	await fireEvent.click(await drive.findByText(rootFile.name));
	edit.ref.value = false;
	await fireEvent.click(drive.getByTitle(subfolder.name));
	const fileInSubfolder = await drive.findByText(nestedFile.name);
	edit.ref.value = true;
	await fireEvent.click(fileInSubfolder);
	await fireEvent.contextMenu(fileInSubfolder);
	const move = vi.mocked(contextMenu).mock.lastCall?.[0].find(item => item && 'action' in item && 'text' in item && item.text === i18n.ts.move);
	if (!move || !('action' in move)) throw new Error('Move action is missing');
	move.action(new PointerEvent('click'));

	await waitFor(() => expect(apiWithDialog).toHaveBeenCalledWith('drive/files/move-bulk', { fileIds: [nestedFile.id], folderId: null }));
});

test('The file picker keeps files selected across folders', async () => {
	const drive = renderDrive('file');

	await fireEvent.click(await drive.findByText(rootFile.name));
	await fireEvent.click(drive.getByTitle(subfolder.name));
	await fireEvent.click(await drive.findByText(nestedFile.name));

	expect(drive.emitted('changeSelectedFiles')?.at(-1)).toEqual([[rootFile, nestedFile]]);
});

test('The folder picker announces selection and allows clearing it', async () => {
	const drive = renderDrive('folder');
	const toggle = await drive.findByRole('button', { name: i18n.ts.selectFolder + ' · ' + subfolder.name });
	expect(toggle.getAttribute('aria-pressed')).toBe('false');
	await fireEvent.click(toggle);
	expect(toggle.getAttribute('aria-pressed')).toBe('true');
	await fireEvent.click(toggle);
	expect(toggle.getAttribute('aria-pressed')).toBe('false');
	expect(drive.emitted('changeSelectedFolders')?.at(-1)).toEqual([[]]);
});

test('Opening a drive folder by ID loads its files instead of the root', async () => {
	const drive = renderDrive(null, subfolder.id);
	await drive.findByText(nestedFile.name);
	expect(drive.queryByText(rootFile.name)).toBeNull();
	expect(drive.emitted('cd')?.at(-1)).toEqual([subfolder]);
});

test.each(['cancel', 'failure', 'success'])('Deleting a composer attachment keeps it until Drive confirms deletion (%s)', async outcome => {
	vi.mocked(popupMenu).mockResolvedValue(undefined);
	vi.mocked(confirm).mockResolvedValue({ canceled: outcome === 'cancel' });
	if (outcome === 'failure') vi.mocked(apiWithDialog).mockRejectedValueOnce(new Error('Offline'));

	const view = render(MkPostFormAttaches, {
		props: { modelValue: [rootFile], composer: true },
		global: {
			stubs: {
				MkDriveFileThumbnail: true,
				MkDraggable: { props: ['modelValue'], template: '<slot :item="modelValue[0]" :index="0"/>' },
			},
		},
	});
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.menu }));
	const remove = vi.mocked(popupMenu).mock.lastCall?.[0].find(item => item && 'action' in item && 'text' in item && item.text === i18n.ts.deleteFile);
	if (!remove || !('action' in remove)) throw new Error('Delete action is missing');
	remove.action(new PointerEvent('click'));
	expect(view.emitted('detach')).toBeUndefined();
	expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true, okText: i18n.ts.delete }));
	await Promise.resolve();
	await Promise.resolve();
	expect(apiWithDialog).toHaveBeenCalledTimes(outcome === 'cancel' ? 0 : 1);
	expect(view.emitted('detach')).toEqual(outcome === 'success' ? [[rootFile.id]] : undefined);
});
