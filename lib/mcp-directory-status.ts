/**
 * lib/mcp-directory-status.ts
 *
 * Fetches and parses real-time directory verification stats from mcptry.com,
 * mcprush.com, and sealkeeper.run with zero hardcoded fallback scores.
 */

export const MCPTRY_LISTING_URL =
  'https://mcptry.com/servers/io.github.khondokartowsif171/fahi-videos-mcp';
export const MCPTRY_BADGE_URL =
  'https://mcptry.com/badge/io.github.khondokartowsif171/fahi-videos-mcp';
export const MCPRUSH_LISTING_URL =
  'https://mcprush.com/khondokartowsif171/fahi-videos-mcp';
export const MCPRUSH_BADGE_URL =
  'https://mcprush.com/badge/fahi-videos-mcp/card.svg';
export const SEALKEEPER_AGENT_ID =
  'MIievIndNG7UC2kGe4EIGXEhwwV3mJ-kaO-_chyTrDY';
export const SEALKEEPER_LISTING_URL =
  'https://sealkeeper.run/agents/auraajenticai.cloud/fahi-videos-auraajenticai-cloud';
export const SEALKEEPER_BADGE_URL =
  'https://api.sealkeeper.run/v1/agents/MIievIndNG7UC2kGe4EIGXEhwwV3mJ-kaO-_chyTrDY/badge.svg';
export const SEALKEEPER_SEAL_API_URL =
  'https://api.sealkeeper.run/v1/agents/MIievIndNG7UC2kGe4EIGXEhwwV3mJ-kaO-_chyTrDY/seal';

export interface McptrySubscore {
  label: string;
  score: number;
  max: number;
}

export interface McptryLiveStatus {
  reachable: boolean;
  status: string | null;
  rankScore: number | null;
  rankMax: number | null;
  uptime30d: string | null;
  uptime90d: string | null;
  latencyGermanyMs: number | null;
  protocol: string | null;
  lastCheck: string | null;
  breakdown: McptrySubscore[];
}

export interface McprushLiveStatus {
  reachable: boolean;
  grade: string | null;
  statusLabel: string | null;
  version: string | null;
  toolsCount: number | null;
  clientsCount: number | null;
}

export interface SealkeeperLiveStatus {
  reachable: boolean;
  level: string | null;
  ownerVerified: boolean;
  ownerVerifiedAt: string | null;
  ownerProofUrl: string | null;
  uptimePct: number | null;
  checksOk: number | null;
  checksTotal: number | null;
  toolsCount: number | null;
  promptsCount: number | null;
  resourcesCount: number | null;
  hiddenTextFound: boolean | null;
  did: string | null;
  lastCheckedAt: string | null;
}

export interface LiveMcpDirectoryStatus {
  fetchedAt: string;
  mcptry: McptryLiveStatus;
  mcprush: McprushLiveStatus;
  sealkeeper: SealkeeperLiveStatus;
}

function stripTagsToText(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&middot;|·/gi, '·')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMcptryBadgeSvg(svg: string): {
  status: string | null;
  rankScore: number | null;
  rankMax: number | null;
} {
  if (!svg || typeof svg !== 'string') {
    return { status: null, rankScore: null, rankMax: null };
  }
  const titleMatch = svg.match(/<title>\s*([^<]+?)\s*<\/title>/i);
  const ariaMatch = svg.match(/aria-label=["']([^"']+)["']/i);
  const label = (titleMatch?.[1] || ariaMatch?.[1] || stripTagsToText(svg)).trim();

  const fullMatch = label.match(/mcptry:\s*([a-z0-9 _-]+?),\s*score\s*(\d+)\s*\/\s*(\d+)/i);
  if (fullMatch) {
    return {
      status: fullMatch[1].trim().toLowerCase(),
      rankScore: Number.parseInt(fullMatch[2], 10),
      rankMax: Number.parseInt(fullMatch[3], 10),
    };
  }

  const scoreMatch = label.match(/(\d+)\s*\/\s*(\d+)/);
  const statusMatch = label.match(/mcptry:\s*([a-z0-9_-]+)/i);
  return {
    status: statusMatch ? statusMatch[1].trim().toLowerCase() : null,
    rankScore: scoreMatch ? Number.parseInt(scoreMatch[1], 10) : null,
    rankMax: scoreMatch ? Number.parseInt(scoreMatch[2], 10) : null,
  };
}

const MCPTRY_BREAKDOWN_LABELS = [
  'Works right now',
  'Uptime, 30 days',
  'Tool quality',
  'Complete listing',
  'Verified publisher',
  'Claimed by its maintainer',
  'Speed',
  'Recently updated',
] as const;

export function parseMcptryServerHtml(html: string): Omit<McptryLiveStatus, 'reachable' | 'status'> {
  const empty = {
    rankScore: null,
    rankMax: null,
    uptime30d: null,
    uptime90d: null,
    latencyGermanyMs: null,
    protocol: null,
    lastCheck: null,
    breakdown: [] as McptrySubscore[],
  };
  if (!html || typeof html !== 'string') return empty;

  const text = stripTagsToText(html);
  const rankMatch = text.match(/How it ranks\s+(\d+)\s*\/\s*(\d+)/i);
  const uptime30Match = text.match(/Uptime,\s*30 days\s+([\d.]+%)/i);
  const uptime90Match = text.match(/Uptime,\s*90 days\s+([\d.]+%)/i);
  const latencyMatch = text.match(/Response,\s*from Germany\s+(\d+)\s*ms/i);
  const protocolMatch = text.match(/Protocol\s+(\d{4}-\d{2}-\d{2})/i);
  const lastCheckMatch = text.match(/Last check\s+([A-Za-z]+\s+\d+,\s+\d{2}:\d{2}\s*UTC\s*:\s*[a-z]+)/i);

  const breakdown: McptrySubscore[] = [];
  const rankSectionMatch = text.match(/How it ranks[\s\S]{0,600}/i);
  const rankSection = rankSectionMatch ? rankSectionMatch[0] : '';
  for (const label of MCPTRY_BREAKDOWN_LABELS) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const subMatch = rankSection.match(new RegExp(`${escaped}\\s+(\\d+)\\s*\\/\\s*(\\d+)`, 'i'));
    if (subMatch) {
      breakdown.push({
        label,
        score: Number.parseInt(subMatch[1], 10),
        max: Number.parseInt(subMatch[2], 10),
      });
    }
  }

  return {
    rankScore: rankMatch ? Number.parseInt(rankMatch[1], 10) : null,
    rankMax: rankMatch ? Number.parseInt(rankMatch[2], 10) : null,
    uptime30d: uptime30Match ? uptime30Match[1] : null,
    uptime90d: uptime90Match ? uptime90Match[1] : null,
    latencyGermanyMs: latencyMatch ? Number.parseInt(latencyMatch[1], 10) : null,
    protocol: protocolMatch ? protocolMatch[1] : null,
    lastCheck: lastCheckMatch ? lastCheckMatch[1].replace(/\s+/g, ' ').trim() : null,
    breakdown,
  };
}

export function parseMcprushCardSvg(svg: string): Omit<McprushLiveStatus, 'reachable'> {
  const empty = {
    grade: null,
    statusLabel: null,
    version: null,
    toolsCount: null,
    clientsCount: null,
  };
  if (!svg || typeof svg !== 'string') return empty;

  const text = stripTagsToText(svg);
  const gradeMatch = text.match(/grade\s+([A-F][+-]?)/i);
  const statusMatch = text.match(
    /(not scanned yet|Tool-list grade [A-F][+-]?|verified|scanned)/i
  );
  const versionMatch = text.match(/\bv(\d+\.\d+\.\d+)\b/i);
  const toolsMatch = text.match(/(\d+)\s+tools\b/i);
  const clientsMatch = text.match(/works with\s+(\d+)\s+clients\b/i);

  return {
    grade: gradeMatch ? gradeMatch[1].toUpperCase() : null,
    statusLabel: statusMatch ? statusMatch[1].trim() : null,
    version: versionMatch ? versionMatch[1] : null,
    toolsCount: toolsMatch ? Number.parseInt(toolsMatch[1], 10) : null,
    clientsCount: clientsMatch ? Number.parseInt(clientsMatch[1], 10) : null,
  };
}

export function parseSealkeeperSealJson(raw: string): Omit<SealkeeperLiveStatus, 'reachable'> {
  const empty: Omit<SealkeeperLiveStatus, 'reachable'> = {
    level: null,
    ownerVerified: false,
    ownerVerifiedAt: null,
    ownerProofUrl: null,
    uptimePct: null,
    checksOk: null,
    checksTotal: null,
    toolsCount: null,
    promptsCount: null,
    resourcesCount: null,
    hiddenTextFound: null,
    did: null,
    lastCheckedAt: null,
  };
  if (!raw || typeof raw !== 'string') return empty;
  try {
    const parsed = JSON.parse(raw);
    const payload = parsed?.payload && typeof parsed.payload === 'object' ? parsed.payload : parsed;
    if (!payload || typeof payload !== 'object') return empty;

    const evidenceList = Array.isArray(payload.evidence) ? payload.evidence : [];
    const mcpCheck = evidenceList.find((e: any) => e?.type === 'mcp_check') ?? evidenceList[0] ?? null;
    const owner = payload.owner && typeof payload.owner === 'object' ? payload.owner : null;

    return {
      level: typeof payload.level === 'string' ? payload.level.toLowerCase() : null,
      ownerVerified: owner?.status === 'verified',
      ownerVerifiedAt: typeof owner?.verified_at === 'string' ? owner.verified_at : null,
      ownerProofUrl: typeof owner?.proof?.url === 'string' ? owner.proof.url : null,
      uptimePct: typeof mcpCheck?.uptime_pct === 'number' ? mcpCheck.uptime_pct : null,
      checksOk: typeof mcpCheck?.checks_ok === 'number' ? mcpCheck.checks_ok : null,
      checksTotal: typeof mcpCheck?.checks_total === 'number' ? mcpCheck.checks_total : null,
      toolsCount: typeof mcpCheck?.definitions?.tools === 'number' ? mcpCheck.definitions.tools : null,
      promptsCount: typeof mcpCheck?.definitions?.prompts === 'number' ? mcpCheck.definitions.prompts : null,
      resourcesCount: typeof mcpCheck?.definitions?.resources === 'number' ? mcpCheck.definitions.resources : null,
      hiddenTextFound:
        typeof mcpCheck?.hidden_text?.found === 'boolean' ? mcpCheck.hidden_text.found : null,
      did: typeof parsed?.did === 'string' ? parsed.did : null,
      lastCheckedAt: typeof mcpCheck?.last_checked_at === 'string' ? mcpCheck.last_checked_at : null,
    };
  } catch {
    return empty;
  }
}

async function fetchTextSafe(url: string, accept: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: accept,
        'User-Agent': 'FahiVideos-MCP-Hub/2.6.0 (+https://fahi-videos.auraajenticai.cloud)',
      },
      signal: AbortSignal.timeout(4500),
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export async function fetchLiveMcpDirectoryStatus(): Promise<LiveMcpDirectoryStatus> {
  const [badgeSvg, serverHtml, mcprushSvg, sealkeeperRaw] = await Promise.all([
    fetchTextSafe(MCPTRY_BADGE_URL, 'image/svg+xml,text/plain,*/*'),
    fetchTextSafe(MCPTRY_LISTING_URL, 'text/html,application/xhtml+xml,*/*'),
    fetchTextSafe(MCPRUSH_BADGE_URL, 'image/svg+xml,text/plain,*/*'),
    fetchTextSafe(SEALKEEPER_SEAL_API_URL, 'application/json,*/*'),
  ]);

  const badgeParsed = badgeSvg ? parseMcptryBadgeSvg(badgeSvg) : null;
  const htmlParsed = serverHtml ? parseMcptryServerHtml(serverHtml) : null;
  const mcprushParsed = mcprushSvg ? parseMcprushCardSvg(mcprushSvg) : null;
  const sealkeeperParsed = sealkeeperRaw ? parseSealkeeperSealJson(sealkeeperRaw) : null;

  const rankScore = htmlParsed?.rankScore ?? badgeParsed?.rankScore ?? null;
  const rankMax = htmlParsed?.rankMax ?? badgeParsed?.rankMax ?? null;
  const mcptryReachable = Boolean(badgeSvg || serverHtml) && (rankScore !== null || badgeParsed?.status !== null);
  const sealkeeperReachable = Boolean(
    sealkeeperRaw && sealkeeperParsed && (sealkeeperParsed.ownerVerified || sealkeeperParsed.level !== null || sealkeeperParsed.uptimePct !== null)
  );

  return {
    fetchedAt: new Date().toISOString(),
    mcptry: {
      reachable: mcptryReachable,
      status: badgeParsed?.status ?? (htmlParsed?.lastCheck?.endsWith(': ok') ? 'working' : null),
      rankScore,
      rankMax,
      uptime30d: htmlParsed?.uptime30d ?? null,
      uptime90d: htmlParsed?.uptime90d ?? null,
      latencyGermanyMs: htmlParsed?.latencyGermanyMs ?? null,
      protocol: htmlParsed?.protocol ?? null,
      lastCheck: htmlParsed?.lastCheck ?? null,
      breakdown: htmlParsed?.breakdown ?? [],
    },
    mcprush: {
      reachable: Boolean(mcprushSvg && mcprushParsed),
      grade: mcprushParsed?.grade ?? null,
      statusLabel: mcprushParsed?.statusLabel ?? null,
      version: mcprushParsed?.version ?? null,
      toolsCount: mcprushParsed?.toolsCount ?? null,
      clientsCount: mcprushParsed?.clientsCount ?? null,
    },
    sealkeeper: {
      reachable: sealkeeperReachable,
      level: sealkeeperParsed?.level ?? null,
      ownerVerified: sealkeeperParsed?.ownerVerified ?? false,
      ownerVerifiedAt: sealkeeperParsed?.ownerVerifiedAt ?? null,
      ownerProofUrl: sealkeeperParsed?.ownerProofUrl ?? null,
      uptimePct: sealkeeperParsed?.uptimePct ?? null,
      checksOk: sealkeeperParsed?.checksOk ?? null,
      checksTotal: sealkeeperParsed?.checksTotal ?? null,
      toolsCount: sealkeeperParsed?.toolsCount ?? null,
      promptsCount: sealkeeperParsed?.promptsCount ?? null,
      resourcesCount: sealkeeperParsed?.resourcesCount ?? null,
      hiddenTextFound: sealkeeperParsed?.hiddenTextFound ?? null,
      did: sealkeeperParsed?.did ?? null,
      lastCheckedAt: sealkeeperParsed?.lastCheckedAt ?? null,
    },
  };
}
