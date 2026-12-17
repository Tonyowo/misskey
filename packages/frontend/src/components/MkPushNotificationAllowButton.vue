<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkButton
	v-if="supported && !pushRegistrationInServer && (!showOnlyToRegister || permissionAvailable)"
	type="button"
	primary
	:gradate="gradate"
	:rounded="rounded"
	:inline="inline"
	:autofocus="autofocus"
	:wait="wait || subscribing"
	:disabled="subscribing"
	:full="full"
	@click="subscribe"
>
	{{ i18n.ts.subscribePushNotification }}
</MkButton>
<MkButton
	v-else-if="!showOnlyToRegister && ($i ? pushRegistrationInServer : pushSubscription)"
	type="button"
	:primary="false"
	:gradate="gradate"
	:rounded="rounded"
	:inline="inline"
	:autofocus="autofocus"
	:wait="wait"
	:full="full"
	@click="unsubscribe"
>
	{{ i18n.ts.unsubscribePushNotification }}
</MkButton>
<MkButton v-else-if="!showOnlyToRegister && $i && pushRegistrationInServer" disabled :rounded="rounded" :inline="inline" :wait="wait" :full="full">
	{{ i18n.ts.pushNotificationAlreadySubscribed }}
</MkButton>
<MkButton v-else-if="!showOnlyToRegister && !supported" disabled :rounded="rounded" :inline="inline" :wait="wait" :full="full">
	{{ i18n.ts.pushNotificationNotSupported }}
</MkButton>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { instanceName } from '@@/js/config.js';
import { $i } from '@/i.js';
import MkButton from '@/components/MkButton.vue';
import { instance } from '@/instance.js';
import { apiWithDialog, success, alert } from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { getAccounts } from '@/accounts.js';
import { encodePushSubscriptionKey } from '@/utility/encode-push-subscription-key.js';

defineProps<{
	primary?: boolean;
	gradate?: boolean;
	rounded?: boolean;
	inline?: boolean;
	link?: boolean;
	to?: string;
	autofocus?: boolean;
	wait?: boolean;
	danger?: boolean;
	full?: boolean;
	showOnlyToRegister?: boolean;
}>();

// ServiceWorker registration
const registration = ref<ServiceWorkerRegistration | undefined>();
// If this browser supports push notification
const supported = ref(false);
const subscribing = ref(false);
const permissionAvailable = ref('Notification' in window && Notification.permission !== 'denied');
// If this browser has already subscribed to push notification
const pushSubscription = ref<PushSubscription | null>(null);
const pushRegistrationInServer = ref<{ state?: string; key?: string; userId: string; endpoint: string; sendReadMessage: boolean; } | undefined>();

async function subscribe() {
	if (subscribing.value || !registration.value || !supported.value || !instance.swPublickey) return;
	subscribing.value = true;
	try {
		const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
		if (permission !== 'granted') {
			permissionAvailable.value = permission !== 'denied';
			await alert({
				type: 'error',
				title: i18n.ts.browserPushNotificationDisabled,
				text: i18n.tsx.browserPushNotificationDisabledDescription({ serverName: instanceName }),
			});
			return;
		}

		const subscription = await registration.value.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(instance.swPublickey),
		});
		pushSubscription.value = subscription;
		pushRegistrationInServer.value = await misskeyApi('sw/register', {
			endpoint: subscription.endpoint,
			auth: encodePushSubscriptionKey(subscription.getKey('auth')),
			publickey: encodePushSubscriptionKey(subscription.getKey('p256dh')),
		});
		void success();
	} catch (err) {
		// A subscription can be shared with other accounts. Never remove it on a failed opt-in.
		if (err instanceof Error && err.name === 'NotAllowedError') permissionAvailable.value = false;
		await alert({ type: 'error', title: i18n.ts.error, text: i18n.ts.tryAgain });
	} finally {
		subscribing.value = false;
	}
}

async function unsubscribe() {
	if (!pushSubscription.value) return;

	const params = {
		endpoint: pushSubscription.value.endpoint,
		auth: encodePushSubscriptionKey(pushSubscription.value.getKey('auth')),
		publickey: encodePushSubscriptionKey(pushSubscription.value.getKey('p256dh')),
	};
	const accounts = await getAccounts();

	pushRegistrationInServer.value = undefined;

	if ($i && accounts.length >= 2) {
		// ブラウザの購読は他アカウントと共有しているので、このアカウントの登録のみ解除する
		apiWithDialog('sw/unregister', params, $i.token);
	} else {
		// ブラウザの購読ごと解除するので、この購読に紐づく全アカウントの登録を解除する
		pushSubscription.value.unsubscribe();
		apiWithDialog('sw/unregister', params, null);
		pushSubscription.value = null;
	}
}

/**
 * Convert the URL safe base64 string to a Uint8Array
 * @param base64String base64 string
 */
function urlBase64ToUint8Array(base64String: string): BufferSource {
	const padding = '='.repeat((4 - base64String.length % 4) % 4);
	const base64 = (base64String + padding)
		.replace(/-/g, '+')
		.replace(/_/g, '/');

	const rawData = window.atob(base64);
	const outputArray = new Uint8Array(rawData.length);

	for (let i = 0; i < rawData.length; ++i) {
		outputArray[i] = rawData.charCodeAt(i);
	}
	return outputArray;
}

if (navigator.serviceWorker && 'PushManager' in window && 'Notification' in window) {
	navigator.serviceWorker.ready.then(async swr => {
		if (!swr.pushManager) return;
		registration.value = swr;
		pushSubscription.value = await swr.pushManager.getSubscription();
		if (!instance.swPublickey || !$i?.token) return;
		if (pushSubscription.value) {
			pushRegistrationInServer.value = await misskeyApi('sw/show-registration', {
				endpoint: pushSubscription.value.endpoint,
			}) ?? undefined;
		}
		supported.value = true;
	}).catch(() => {
		// A blocked or unavailable service worker cannot offer an opt-in.
		supported.value = false;
	});
}

defineExpose({
	pushRegistrationInServer: pushRegistrationInServer,
});
</script>
