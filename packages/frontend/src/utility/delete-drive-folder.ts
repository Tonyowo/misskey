/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';
import { globalEvents } from '@/events.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { misskeyApi } from '@/utility/misskey-api.js';

export async function deleteDriveFolder(folder: Misskey.entities.DriveFolder): Promise<boolean> {
	const question = i18n.tsx.deleteAreYouSure({ x: folder.name });
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		plainText: true,
		okText: i18n.ts.delete,
		text: prefer.s.uploadFolder === folder.id ? question + '\n' + i18n.ts.uploadFolderDeletionConfirm : question,
	});
	if (canceled) return false;

	try {
		await misskeyApi('drive/folders/delete', { folderId: folder.id });
	} catch (err) {
		const notEmpty = err != null && typeof err === 'object' && 'id' in err && err.id === 'b0fc8a17-963c-405d-bfbc-859a487295e1';
		await os.alert({
			type: 'error',
			title: notEmpty ? i18n.ts.unableToDelete : undefined,
			text: notEmpty ? i18n.ts.hasChildFilesOrFolders : i18n.ts.unableToDelete,
		});
		return false;
	}

	if (prefer.s.uploadFolder === folder.id) prefer.commit('uploadFolder', null);
	globalEvents.emit('driveFoldersDeleted', [folder]);
	return true;
}
