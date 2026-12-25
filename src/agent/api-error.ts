import type { APIError } from 'openai';

// Never forward the raw response body or authorization details to Orbit.
export function apiErrorMessage(error: APIError) {
  const prefix = 'OpenAI ' + (error.status ?? 'connection error');
  if (error.status === 429) {
    const reasons = [error.code, error.type];
    const quota = reasons.find(
      (reason) =>
        reason &&
        [
          'insufficient_quota',
          'credit_balance_exhausted',
          'organization_spend_limit_exceeded',
          'api_key_spend_limit_exceeded',
          'billing_hard_limit_reached',
        ].includes(reason),
    );
    if (quota)
      return (
        prefix +
        ' (' +
        quota +
        '). Check the API organization’s credit balance and spending limits before retrying.'
      );
    if (reasons.includes('rate_limit_exceeded')) {
      const retry = error.headers?.get('retry-after');
      return (
        prefix +
        ' (rate_limit_exceeded). ' +
        (retry && /^\d+$/.test(retry)
          ? 'Wait ' + retry + ' seconds before retrying.'
          : 'Wait before retrying or reduce the request rate.')
      );
    }
    return (
      prefix +
      '. Check API credits, spending limits and request rate. The response did not identify a recognized cause.'
    );
  }
  const hint =
    error.status === 401
      ? 'Check OPENAI_API_KEY.'
      : error.status === 403 || error.status === 404
        ? 'Check model access and OPENAI_MODEL.'
        : error.status === 400
          ? 'Check model support and request parameters.'
          : 'Check API connectivity and configuration.';
  return prefix + '. ' + hint;
}
