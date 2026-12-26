import type { AiError, AiErrorCode } from './client';

const TEXT: Record<AiErrorCode, string> = {
  not_configured: 'AI features need the Renewly server, which isn’t set up in this build.',
  signed_out: 'Sign in to use AI features. They run on Renewly’s server, not on your phone.',
  pro_required: 'This is part of Renewly Pro.',
  usage_limit: 'You’ve used all of this month’s uses. They reset on the 1st.',
  refused: 'The AI couldn’t help with that request. Nothing was counted.',
  ai_failed: 'The AI didn’t answer. Nothing was counted, so please try again.',
  offline: 'You seem to be offline. Nothing was counted.',
  bad_request: 'That request couldn’t be sent. Try a shorter question or another image.',
};

export function aiErrorText(e: AiError): string {
  return TEXT[e.code];
}
