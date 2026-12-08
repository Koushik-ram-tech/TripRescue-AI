import { NextResponse } from 'next/server';
import { z } from 'zod';
import { currentActor, assertSameOrigin, assertLocalRequest } from '../../../server/auth';
import { database } from '../../../server/db';
import { snapshot } from '../../../server/engine';
import { policySearch } from '../../../server/agents';
import { rateLimit } from '../../../server/budgets';
import { AppError } from '../../../lib/types';
import { readLimited } from '../../../server/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const tools = [
  {
    name: 'list_cases',
    description: 'List recovery cases in the authenticated workspace. Read-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'case_summary',
    description: 'Read a recovery case summary. Does not approve or execute actions.',
    inputSchema: {
      type: 'object',
      properties: { caseId: { type: 'string' } },
      required: ['caseId'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_policy',
    description: 'Retrieve official policy references. No entitlement determination.',
    inputSchema: {
      type: 'object',
      properties: { question: { type: 'string' } },
      required: ['question'],
      additionalProperties: false,
    },
  },
];
export async function POST(req: Request) {
  let id: unknown = null;
  try {
    assertLocalRequest(req);
    if (!req.headers.get('authorization')) assertSameOrigin(req);
    const a = await currentActor(req);
    const db = await database();
    await rateLimit(db, `mcp:${a.id}`, 20);
    const text = new TextDecoder().decode(await readLimited(req, 8192));
    const message = z
      .object({
        jsonrpc: z.literal('2.0'),
        id: z.union([z.string(), z.number()]).optional(),
        method: z.string(),
        params: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(JSON.parse(text));
    id = message.id ?? null;
    if (message.method === 'notifications/initialized') return new Response(null, { status: 202 });
    let result: unknown;
    if (message.method === 'initialize')
      result = {
        protocolVersion: '2025-03-26',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'triprescue-read-only', version: '0.1.0' },
      };
    else if (message.method === 'tools/list') result = { tools };
    else if (message.method === 'ping') result = {};
    else if (message.method === 'tools/call') {
      const params = z
        .object({
          name: z.enum(['list_cases', 'case_summary', 'search_policy']),
          arguments: z.record(z.string(), z.unknown()).optional(),
        })
        .parse(message.params);
      let output: unknown;
      if (params.name === 'search_policy') {
        const v = z.object({ question: z.string().min(3).max(1000) }).parse(params.arguments);
        output = await policySearch(db, a, v.question);
      } else {
        const s = await snapshot(db, a);
        output =
          params.name === 'list_cases'
            ? s.cases
            : s.cases.find(
                (c) => c.id === z.object({ caseId: z.uuid() }).parse(params.arguments).caseId,
              );
        if (!output) throw new AppError('NOT_FOUND', 'Case not found.', 404);
      }
      result = { content: [{ type: 'text', text: JSON.stringify(output) }], isError: false };
    } else
      throw new AppError(
        'METHOD_NOT_FOUND',
        'Only the documented read-only tools are available.',
        400,
      );
    return NextResponse.json(
      { jsonrpc: '2.0', id, result },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (e) {
    const status = e instanceof AppError ? e.status : 400;
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32602,
          message: e instanceof AppError ? e.message : 'Invalid MCP request.',
        },
      },
      { status, headers: { 'cache-control': 'no-store' } },
    );
  }
}
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
