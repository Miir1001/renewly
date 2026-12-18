import { router } from 'expo-router';

import type { PaywallTrigger } from '../pro/features';

/** Opens the paywall, with copy about the feature the user just asked for. */
export function openPaywall(trigger: PaywallTrigger = 'general') {
  router.push(trigger === 'general' ? '/pro' : { pathname: '/pro', params: { feature: trigger } });
}

/** Opens the add form, or the paywall when the free plan limit is reached. */
export function openAddSubscription(canAddMore: boolean) {
  if (canAddMore) router.push('/subscription/edit');
  else openPaywall('unlimited_subscriptions');
}
