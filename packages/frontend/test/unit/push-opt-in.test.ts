/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import PushButton from '@/components/MkPushNotificationAllowButton.vue';

const api = vi.hoisted(() => vi.fn());
const dialogs = vi.hoisted(() => ({ alert: vi.fn(), success: vi.fn(), apiWithDialog: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/accounts.js', () => ({ getAccounts: () => [] }));
vi.mock('@/i.js', () => ({ $i: { token: 'local' } }));
vi.mock('@/instance.js', () => ({ instance: { swPublickey: 'AQID' } }));
vi.mock('@/os.js', () => dialogs);
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

test('an unsupported client sees no contextual subscription prompt', () => {
	vi.stubGlobal('navigator', {});
	const view = render(PushButton, { props: { showOnlyToRegister: true } });
	expect(view.queryByRole('button')).toBeNull();
});

test('a failed opt-in cannot remove a shared subscription or signal success', async () => {
	const unsubscribe = vi.fn();
	const subscription = { endpoint: 'local', unsubscribe };
	const pushManager = {
		getSubscription: vi.fn(async () => subscription),
		subscribe: vi.fn().mockRejectedValue(new Error('failed')),
	};
	vi.stubGlobal('PushManager', class {});
	vi.stubGlobal('Notification', { permission: 'granted' });
	vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager }) } });
	api.mockResolvedValue(null);
	const view = render(PushButton, { props: { showOnlyToRegister: true } });
	await fireEvent.click(await view.findByRole('button'));
	await waitFor(() => expect(dialogs.alert).toHaveBeenCalledOnce());
	expect(dialogs.success).not.toHaveBeenCalled();
	expect(unsubscribe).not.toHaveBeenCalled();
	expect(dialogs.apiWithDialog).not.toHaveBeenCalled();
	expect(api).toHaveBeenCalledExactlyOnceWith('sw/show-registration', { endpoint: 'local' });
});
