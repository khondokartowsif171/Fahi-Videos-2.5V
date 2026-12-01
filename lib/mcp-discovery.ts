/**
 * lib/mcp-discovery.ts
 *
 * Machine-readable SEP-1649 / MCP Server Card discovery payload served at
 * `/.well-known/mcp/server-card.json`, `/.well-known/mcp.json`, and `/api/mcp/server-card`.
 * Zero hardcoded tool drift: derived directly from lib/mcp-server.ts.
 */

import {
  MCP_SERVER_INFO,
  MCP_TOOLS,
  MCP_RESOURCES,
  MCP_PROMPTS,
} from './mcp-server';
import {
  MCPTRY_LISTING_URL,
  MCPTRY_BADGE_URL,
  MCPRUSH_LISTING_URL,
  MCPRUSH_BADGE_URL,
  SEALKEEPER_AGENT_ID,
  SEALKEEPER_LISTING_URL,
  SEALKEEPER_BADGE_URL,
  SEALKEEPER_SEAL_API_URL,
} from './mcp-directory-status';

export const MCP_ENDPOINT_URL = 'https://fahi-videos.auraajenticai.cloud/mcp';
export const MCP_SERVER_CARD_URL =
  'https://fahi-videos.auraajenticai.cloud/.well-known/mcp/server-card.json';

export function buildMcpServerCard() {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    serverInfo: {
      name: MCP_SERVER_INFO.name,
      registryName: 'io.github.khondokartowsif171/fahi-videos-mcp',
      title: MCP_SERVER_INFO.title,
      version: MCP_SERVER_INFO.version,
      description:
        '100% Free-First Bangladeshi Bengali AI Video & UGC Studio MCP server: neural Bangla TTS voiceovers, UGC ad storyboards, SRT subtitles, multi-platform reel extractor, CapCut blueprints, studio WAV SFX, HD thumbnails, and CRM lead capture.',
      vendor: MCP_SERVER_INFO.vendor,
      license: MCP_SERVER_INFO.license,
      websiteUrl: MCP_SERVER_INFO.websiteUrl,
      repository: {
        url: 'https://github.com/khondokartowsif171/Fahi-Videos-2.5V',
        source: 'github',
      },
      icons: MCP_SERVER_INFO.icons,
    },
    protocol: {
      preferredVersion: '2025-06-18',
      supportedVersions: MCP_SERVER_INFO.supportedProtocolVersions,
    },
    transport: {
      type: 'streamable-http',
      endpoint: MCP_ENDPOINT_URL,
    },
    authentication: {
      required: false,
      type: 'none',
      freeTierReady: true,
    },
    capabilities: {
      tools: {
        count: MCP_TOOLS.length,
        names: MCP_TOOLS.map((t) => t.name),
      },
      resources: {
        count: MCP_RESOURCES.length,
        uris: MCP_RESOURCES.map((r) => r.uri),
      },
      prompts: {
        count: MCP_PROMPTS.length,
        names: MCP_PROMPTS.map((p) => p.name),
      },
    },
    verification: {
      domainProofUrl: 'https://auraajenticai.cloud/.well-known/sealkeeper-claim.txt',
      sealkeeper: {
        agentId: SEALKEEPER_AGENT_ID,
        profileUrl: SEALKEEPER_LISTING_URL,
        badgeSvgUrl: SEALKEEPER_BADGE_URL,
        sealApiUrl: SEALKEEPER_SEAL_API_URL,
      },
      directories: {
        mcptry: {
          listingUrl: MCPTRY_LISTING_URL,
          badgeUrl: MCPTRY_BADGE_URL,
        },
        mcprush: {
          listingUrl: MCPRUSH_LISTING_URL,
          badgeUrl: MCPRUSH_BADGE_URL,
        },
      },
    },
  };
}
