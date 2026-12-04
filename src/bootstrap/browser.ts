import { createSession } from '../application/session';
import type { SessionClient } from '../application/review-client';
import { api, subscribe } from '../adapters/out/http/api';
import { createAgentClient } from '../adapters/out/http/agent-client';

type AgentBinding = { reviewId: string; token: string };
function readAgentBinding(): AgentBinding | null {
  const reviewId = new URLSearchParams(location.search).get('review');
  if (!reviewId) return null;
  const key = `reviewer.agent.${reviewId}`;
  const token = new URLSearchParams(location.hash.slice(1)).get('reviewer');
  if (token) {
    try { sessionStorage.setItem(key, token); } catch { /* session storage unavailable */ }
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  }
  let saved = '';
  try { saved = sessionStorage.getItem(key) ?? ''; } catch { /* session storage unavailable */ }
  return { reviewId, token: token ?? saved };
}


export function createBrowserBindings(base: SessionClient = { ...api, subscribe }) {
  const binding = readAgentBinding();
  if (!binding?.token) return { session: createSession(base), bindingMissing: !!binding };
  const agentClient = createAgentClient(binding.reviewId, binding.token, base);
  return { session: createSession(agentClient.client), agentClient };
}
