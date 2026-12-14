import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { createMcpHandler, runMcpServer, type McpAgentClient } from '../src/adapters/in/mcp/agent-mcp';

function makeClient() {
  const join = vi.fn(async (path: string) => ({ reviewId: 'rev-1', url: `http://127.0.0.1:4173/#r=${path}` }));
  const wait = vi.fn(async () => ({ kind: 'batch' as const, reviewId: 'rev-1', batchId: 'b-1', revisionId: 'r-1', feedbackPath: '/tmp/fb.json' }));
  const submit = vi.fn(async () => ({ kind: 'submitted' as const, reviewId: 'rev-1', batchId: 'b-1', revisionId: 'r-2', replies: 1 }));
  const client: McpAgentClient = { join, wait, submit };
  return { client, join, wait, submit };
}

describe('agent MCP server', () => {
  it('handles initialize, ping, tools/list, and tool calls with inline feedback and replies', async () => {
    const { client, join, submit } = makeClient();
    const handle = createMcpHandler(client, async () => JSON.stringify({ comments: [{ id: 'c1', text: 'Fix this' }] }));
    const signal = new AbortController().signal;

    const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize' }, signal);
    expect(init?.result).toMatchObject({ serverInfo: { name: 'reviewer' } });
    expect(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }, signal)).toBeNull();
    expect(await handle({ jsonrpc: '2.0', id: 2, method: 'ping' }, signal)).toEqual({ jsonrpc: '2.0', id: 2, result: {} });

    const list = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, signal);
    const tools = ((list?.result as { tools: { name: string }[] } | undefined)?.tools ?? []).map((t) => t.name);
    expect(tools).toEqual(['start_review', 'wait_for_feedback', 'submit_replies']);

    const started = await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'start_review', arguments: { path: '/repo' } } }, signal);
    expect(join).toHaveBeenCalledWith('/repo');
    expect((started?.result as { content: { text: string }[] } | undefined)?.content[0].text).toContain('rev-1');

    const waited = await handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'wait_for_feedback', arguments: { reviewId: 'rev-1' } } }, signal);
    expect((waited?.result as { content: { text: string }[] } | undefined)?.content[0].text).toContain('Fix this');

    const submitted = await handle({
      jsonrpc: '2.0', id: 6, method: 'tools/call',
      params: { name: 'submit_replies', arguments: { reviewId: 'rev-1', batchId: 'b-1', replies: [{ commentId: 'c1', text: 'Done' }] } },
    }, signal);
    expect(submit).toHaveBeenCalledWith('rev-1', 'b-1', [{ commentId: 'c1', text: 'Done' }]);
    expect((submitted?.result as { content: { text: string }[] } | undefined)?.content[0].text).toContain('r-2');

    // Error cases
    const badTool = await handle({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'nope' } }, signal);
    expect(badTool?.error).toMatchObject({ code: -32601 });
    const badArgs = await handle({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'submit_replies', arguments: { reviewId: 'rev-1', batchId: 'b-1', replies: 'bad' } } }, signal);
    expect(badArgs?.result).toMatchObject({ isError: true });
    const badMethod = await handle({ jsonrpc: '2.0', id: 9, method: 'unknown/method' }, signal);
    expect(badMethod?.error).toMatchObject({ code: -32601 });
  });

  it('streams newline-delimited JSON-RPC over stdio and reports parse errors', async () => {
    const { client } = makeClient();
    const input = new PassThrough();
    const output = new PassThrough();
    let out = '';
    output.on('data', (chunk) => { out += String(chunk); });

    const done = runMcpServer(client, { input, output });
    input.write('not-json\n');
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })}\n`);
    input.end();
    await done;

    const lines = out.trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(lines[0]).toMatchObject({ error: { code: -32700 } });
    expect(lines[1]).toEqual({ jsonrpc: '2.0', id: 1, result: {} });
  });
});
