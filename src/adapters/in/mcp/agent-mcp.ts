import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type { AgentSubmission } from '../../../application/agent-review';
import type { AgentReplyInput } from '../../../domain/agent-review';
import { isNonemptyString, isRecord } from '../../../contracts/review-value';

export type McpAgentWaitResult =
  | { kind: 'batch'; reviewId: string; batchId: string; revisionId: string; feedbackPath: string }
  | { kind: 'closed'; reviewId: string };

export type McpAgentClient = {
  join(path: string): Promise<{ reviewId: string; url: string }>;
  wait(reviewId: string, signal: AbortSignal): Promise<McpAgentWaitResult>;
  submit(reviewId: string, batchId: string, replies: AgentReplyInput[]): Promise<AgentSubmission>;
};

type JsonRpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: unknown;
};

const TOOLS = [
  {
    name: 'start_review',
    description: 'Start a live Reviewer session for a Git repository and return its reviewId and browser URL.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to the Git repository (defaults to ".")' },
      },
    },
  },
  {
    name: 'wait_for_feedback',
    description: 'Wait until the human reviewer clicks "Send to agent" (returns the full batched feedback) or closes the review.',
    inputSchema: {
      type: 'object',
      required: ['reviewId'],
      properties: {
        reviewId: { type: 'string', description: 'Review ID returned by start_review' },
      },
    },
  },
  {
    name: 'submit_replies',
    description: 'Capture the updated checkout and publish replies for a feedback batch.',
    inputSchema: {
      type: 'object',
      required: ['reviewId', 'batchId', 'replies'],
      properties: {
        reviewId: { type: 'string', description: 'Review ID' },
        batchId: { type: 'string', description: 'Batch ID from wait_for_feedback' },
        replies: {
          type: 'array',
          description: 'Replies to each comment thread (may be empty to publish code changes only)',
          items: {
            type: 'object',
            required: ['commentId', 'text'],
            properties: {
              commentId: { type: 'string' },
              text: { type: 'string' },
            },
          },
        },
      },
    },
  },
] as const;

function parseReplies(raw: unknown): AgentReplyInput[] {
  if (!Array.isArray(raw)) throw new Error('replies must be an array of { commentId, text }');
  return raw.map((entry) => {
    if (!isRecord(entry) || !isNonemptyString(entry.commentId) || typeof entry.text !== 'string' || !entry.text.trim()) {
      throw new Error('Each reply must include commentId and nonempty text');
    }
    return { commentId: entry.commentId, text: entry.text };
  });
}

export function createMcpHandler(
  client: McpAgentClient,
  readFeedback: (path: string) => Promise<string> = (p) => readFile(p, 'utf8'),
) {
  return async function handleMessage(msg: JsonRpcRequest, signal: AbortSignal): Promise<Record<string, unknown> | null> {
    if (!msg.method) return null;
    const hasId = msg.id !== undefined && msg.id !== null;

    const ok = (result: unknown) => (hasId ? { jsonrpc: '2.0', id: msg.id, result } : null);
    const err = (code: number, message: string) => (hasId ? { jsonrpc: '2.0', id: msg.id, error: { code, message } } : null);

    if (msg.method === 'initialize') {
      return ok({
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'reviewer', version: '0.1.0' },
      });
    }
    if (msg.method === 'notifications/initialized') return null;
    if (msg.method === 'ping') return ok({});
    if (msg.method === 'tools/list') return ok({ tools: TOOLS });

    if (msg.method === 'tools/call') {
      const params = isRecord(msg.params) ? msg.params : {};
      const name = typeof params.name === 'string' ? params.name : '';
      const args = isRecord(params.arguments) ? params.arguments : {};
      try {
        let payload: unknown;
        if (name === 'start_review') {
          const path = typeof args.path === 'string' && args.path.trim() ? args.path : '.';
          payload = await client.join(path);
        } else if (name === 'wait_for_feedback') {
          if (!isNonemptyString(args.reviewId)) throw new Error('reviewId is required');
          const res = await client.wait(args.reviewId, signal);
          if (res.kind === 'batch') {
            const raw = await readFeedback(res.feedbackPath);
            let feedback: unknown = raw;
            try { feedback = JSON.parse(raw); } catch { /* keep raw text */ }
            payload = { kind: 'batch', reviewId: res.reviewId, batchId: res.batchId, revisionId: res.revisionId, feedback };
          } else {
            payload = res;
          }
        } else if (name === 'submit_replies') {
          if (!isNonemptyString(args.reviewId) || !isNonemptyString(args.batchId)) {
            throw new Error('reviewId and batchId are required');
          }
          payload = await client.submit(args.reviewId, args.batchId, parseReplies(args.replies));
        } else {
          return err(-32601, `Unknown tool: ${name}`);
        }
        return ok({ content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] });
      } catch (e) {
        return ok({
          isError: true,
          content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }],
        });
      }
    }

    return err(-32601, `Method not found: ${msg.method}`);
  };
}

export async function runMcpServer(
  client: McpAgentClient,
  io: { input: Readable; output: Writable } = { input: process.stdin, output: process.stdout },
): Promise<void> {
  const handle = createMcpHandler(client);
  const controller = new AbortController();
  const rl = createInterface({ input: io.input, crlfDelay: Infinity });
  const write = (obj: Record<string, unknown>) => {
    io.output.write(`${JSON.stringify(obj)}\n`);
  };

  const pending: Promise<void>[] = [];
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const task = handle(parsed, controller.signal).then((reply) => {
      if (reply) write(reply);
    });
    pending.push(task);
  });

  await new Promise<void>((resolve) => {
    rl.once('close', () => {
      controller.abort();
      resolve();
    });
  });
  await Promise.allSettled(pending);
}
