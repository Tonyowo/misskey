/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { IMAGE_EDITING_SUPPORTED_TYPES } from '@/composables/use-uploader.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

export function canEditImage(file: entities.DriveFile) {
	return IMAGE_EDITING_SUPPORTED_TYPES.includes(file.type);
}

export async function editDriveImage(file: entities.DriveFile, onSaved: (copy: entities.DriveFile) => void) {
	const { canceled } = await os.confirm({ type: 'info', title: i18n.ts._creator.edit, text: i18n.ts._creator.copy });
	if (canceled) return;

	try {
		const response = await window.fetch(file.url, { credentials: 'omit' });
		if (!response.ok) throw new Error(i18n.ts.somethingHappened);
		const source = new File([await response.blob()], file.name, { type: file.type });
		const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkUploaderDialog.vue').then(m => m.default), {
			files: [source],
			folderId: file.folderId,
			multiple: false,
			original: file,
		}, {
			done: files => {
				if (files[0]) onSaved(files[0]);
			},
			closed: () => dispose(),
		});
	} catch (err) {
		os.alert({ type: 'error', text: String(err) });
	}
}
