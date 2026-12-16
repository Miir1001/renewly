import { router } from 'expo-router';

/** Opens the add form, or the Pro screen when the free plan limit is reached. */
export function openAddSubscription(canAddMore: boolean) {
  router.push(canAddMore ? '/subscription/edit' : '/pro');
}
