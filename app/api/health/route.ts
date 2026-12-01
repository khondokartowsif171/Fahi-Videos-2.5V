import { NextResponse } from 'next/server';
import {
  MCP_SERVER_INFO,
  MCP_TOOLS,
  MCP_RESOURCES,
  MCP_PROMPTS,
} from '@/lib/mcp-server';
import { MCP_ENDPOINT_URL, MCP_SERVER_CARD_URL } from '@/lib/mcp-discovery';
import { SEALKEEPER_LISTING_URL } from '@/lib/mcp-directory-status';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'fahi-videos-os',
      version: '3.1.0',
      mcp: {
        name: MCP_SERVER_INFO.name,
        version: MCP_SERVER_INFO.version,
        endpoint: MCP_ENDPOINT_URL,
        serverCardUrl: MCP_SERVER_CARD_URL,
        sealkeeperUrl: SEALKEEPER_LISTING_URL,
        freeTierReady: true,
        counts: {
          tools: MCP_TOOLS.length,
          resources: MCP_RESOURCES.length,
          prompts: MCP_PROMPTS.length,
        },
      },
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
}
