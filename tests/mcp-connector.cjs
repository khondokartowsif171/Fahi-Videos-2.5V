const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');
const ts = require('typescript');

process.env.AURA_DATA_DIR = path.join(
  require('node:os').tmpdir(),
  'fahi-mcp-test-' + process.pid
);
delete process.env.GEMINI_API_KEY;
delete process.env.MCP_SECRET_TOKEN;

const root = path.resolve(__dirname, '..');

function loadTsModule(relPath, cache = {}) {
  const fullPath = path.resolve(root, relPath);
  if (cache[fullPath]) return cache[fullPath].exports;

  const source = fs.readFileSync(fullPath, 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = new Module(fullPath, module);
  cache[fullPath] = mod;
  mod.filename = fullPath;
  mod.paths = Module._nodeModulePaths(path.dirname(fullPath));
  const nativeRequire = mod.require.bind(mod);

  mod.require = (id) => {
    if (id === '@google/genai') {
      return {
        GoogleGenAI: class {},
        GenerateVideosOperation: class {},
        Type: {
          OBJECT: 'OBJECT',
          STRING: 'STRING',
          ARRAY: 'ARRAY',
          NUMBER: 'NUMBER',
          BOOLEAN: 'BOOLEAN',
        },
      };
    }
    if (id.startsWith('@/')) {
      return loadTsModule(id.slice(2) + '.ts', cache);
    }
    if (id.startsWith('./') || id.startsWith('../')) {
      const candidate = path.resolve(path.dirname(fullPath), id + '.ts');
      if (fs.existsSync(candidate)) {
        return loadTsModule(path.relative(root, candidate), cache);
      }
    }
    return nativeRequire(id);
  };

  mod._compile(code, fullPath);
  return mod.exports;
}

const { handleMcpHttp } = loadTsModule('lib/mcp-server.ts');
const {
  parseMcptryBadgeSvg,
  parseMcptryServerHtml,
  parseMcprushCardSvg,
  parseSealkeeperSealJson,
  SEALKEEPER_BADGE_URL,
  SEALKEEPER_LISTING_URL,
} = loadTsModule('lib/mcp-directory-status.ts');
const { buildMcpServerCard } = loadTsModule('lib/mcp-discovery.ts');
const {
  DIRECT_MCP_URL,
  MCPRUSH_GW_URL,
  MCPRUSH_LISTING_SLUG,
  MCP_CLIENT_CONFIGS,
} = loadTsModule('lib/mcp-client-configs.ts');

async function rpcCall(method, params, headers = {}) {
  const req = new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Aura-Client-Id': '11111111-1111-4111-8111-111111111111',
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    }),
  });
  const res = await handleMcpHttp(req);
  assert.equal(res.status, 200);
  return res.json();
}

(async () => {
  // 1. Test GET Discovery Manifest (100% Free Mode)
  const getRes = await handleMcpHttp(
    new Request('http://localhost/api/mcp', { method: 'GET' })
  );
  assert.equal(getRes.status, 200);
  const manifest = await getRes.json();
  assert.equal(manifest.status, 'ok');
  assert.equal(manifest.freeTierReady, true);
  assert.equal(manifest.mcpServer.name, 'fahi-videos-mcp-connector');
  assert.equal(manifest.mcpServer.version, '2.7.0');
  assert.equal(manifest.mcpServer.license, 'Apache-2.0');
  assert.equal(manifest.counts.tools, 12);
  assert.equal(manifest.counts.resources, 4);
  assert.equal(manifest.counts.prompts, 3);

  // 2. Test MCP initialize handshake
  const initRes = await rpcCall('initialize', {
    protocolVersion: '2024-11-05',
    clientInfo: { name: 'test-client', version: '1.0.0' },
  });
  assert.equal(initRes.result.protocolVersion, '2024-11-05');
  assert.equal(initRes.result.serverInfo.name, 'fahi-videos-mcp-connector');
  assert.equal(initRes.result.serverInfo.version, '2.7.0');

  // 3. Test tools/list (all 12 tools have schemas, annotations, outputSchema, and property descriptions)
  const toolsList = await rpcCall('tools/list');
  assert.equal(toolsList.result.tools.length, 12);
  for (const tool of toolsList.result.tools) {
    assert.ok(tool.title && tool.description, `Missing title/description on ${tool.name}`);
    assert.ok(tool.annotations && typeof tool.annotations.readOnlyHint === 'boolean', `Missing annotations on ${tool.name}`);
    assert.equal(tool.annotations.destructiveHint, false, `${tool.name} must be non-destructive`);
    assert.ok(tool.outputSchema && tool.outputSchema.type === 'object', `Missing outputSchema on ${tool.name}`);
    for (const [propName, propDef] of Object.entries(tool.inputSchema?.properties || {})) {
      assert.ok(propDef.description, `Missing description on ${tool.name}.${propName}`);
      if (propDef.items?.properties) {
        for (const [subName, subDef] of Object.entries(propDef.items.properties)) {
          assert.ok(subDef.description, `Missing description on ${tool.name}.${propName}.${subName}`);
        }
      }
    }
  }

  // 4. Test tools/call -> fahi_build_ugc_storyboard (100% Free)
  const ugcRes = await rpcCall('tools/call', {
    name: 'fahi_build_ugc_storyboard',
    arguments: {
      productName: 'অরা স্মার্ট ওয়াচ',
      category: 'gadgets',
      offerPriceBn: 'মাত্র ১,৯৯০ টাকা',
      ctaTextBn: 'আজই অর্ডার করুন',
      tone: 'commercial',
      sceneCount: 5,
    },
  });
  assert.ok(!ugcRes.result.isError);
  const ugcData = JSON.parse(ugcRes.result.content[0].text);
  assert.equal(ugcData.freeTier, true);
  assert.equal(ugcData.sceneCount, 5);
  assert.ok(ugcData.scenes[0].banglaScript.includes('অরা স্মার্ট ওয়াচ'));
  assert.ok(ugcData.srtSubtitles.includes('00:00:00,000 -->'));

  // 5. Test tools/call -> fahi_generate_bangla_tts (100% Free Engine without API key)
  const ttsRes = await rpcCall('tools/call', {
    name: 'fahi_generate_bangla_tts',
    arguments: {
      text: 'আসসালামু আলাইকুম, ফাহি ভিডিওস এমসিপি কানেক্টরে স্বাগতম।',
      voiceName: 'Kore',
    },
  });
  assert.ok(!ttsRes.result.isError);
  const ttsData = JSON.parse(ttsRes.result.content[0].text);
  assert.equal(ttsData.success, true);
  assert.equal(ttsData.freeTier, true);
  assert.ok(ttsData.audioBase64.length > 100);

  // 6. Test tools/call -> fahi_extract_media_info across YouTube, Facebook, Instagram, and TikTok
  for (const [sampleUrl, expectedPlat, minStreams, requireDirect] of [
    ['https://www.youtube.com/watch?v=FkNzykVN85k&list=RDFkNzykVN85k&start_radio=1', 'youtube', 3, true],
    ['https://www.facebook.com/reel/2343598226299411', 'facebook', 1, true],
    ['https://www.instagram.com/reel/DfajF1zvsbl/', 'instagram', 1, true],
    ['https://www.tiktok.com/@user/video/123456', 'tiktok', 1, false],
  ]) {
    const dlRes = await rpcCall('tools/call', {
      name: 'fahi_extract_media_info',
      arguments: { url: sampleUrl },
    });
    assert.ok(!dlRes.result.isError, `Unexpected error for ${sampleUrl}`);
    assert.ok(dlRes.result.structuredContent, 'structuredContent must be present');
    const dlData = JSON.parse(dlRes.result.content[0].text);
    assert.equal(dlData.freeTier, true);
    assert.equal(dlData.platform, expectedPlat);
    assert.ok(dlData.streams.length >= minStreams, `Expected >= ${minStreams} streams for ${expectedPlat}, got ${dlData.streams.length}`);
    if (requireDirect) {
      assert.ok(dlData.streams.some((s) => !s.isFallback && String(s.url).startsWith('https://')));
    }
  }
  const badDlRes = await rpcCall('tools/call', {
    name: 'fahi_extract_media_info',
    arguments: { url: 'https://example.com/not-supported.mp4' },
  });
  assert.equal(badDlRes.result.isError, true);

  // 7. Test tools/call -> fahi_capcut_editor_blueprint (100% Free CapCut Studio)
  const editorRes = await rpcCall('tools/call', {
    name: 'fahi_capcut_editor_blueprint',
    arguments: {
      projectTitle: 'MyFreeReel',
      aspectRatio: '9:16',
      maskShape: 'circle',
      animIn: 'fade_in',
      animOut: 'fade_out',
      animCombo: 'pulse',
      durationSec: 15,
    },
  });
  assert.ok(!editorRes.result.isError);
  const editorData = JSON.parse(editorRes.result.content[0].text);
  assert.equal(editorData.freeTier, true);
  assert.equal(editorData.timelineStartTimecode, '00:00:00:00');
  assert.match(editorData.cssMaskClipPath, /^circle\(/);

  // 8. Test tools/call -> fahi_generate_image (100% Free Fallback when no API key)
  const imgRes = await rpcCall('tools/call', {
    name: 'fahi_generate_image',
    arguments: {
      prompt: 'Neon Dhaka street food night market',
      aspectRatio: '16:9',
    },
  });
  assert.ok(!imgRes.result.isError);
  const imgData = JSON.parse(imgRes.result.content[0].text);
  assert.equal(imgData.freeTier, true);
  assert.ok(imgData.imageUrl.startsWith('https://'));

  // 9. Test tools/call -> fahi_synthesize_studio_sfx (100% Free)
  const sfxRes = await rpcCall('tools/call', {
    name: 'fahi_synthesize_studio_sfx',
    arguments: { sfxId: 'whoosh' },
  });
  assert.ok(!sfxRes.result.isError);
  const sfxData = JSON.parse(sfxRes.result.content[0].text);
  assert.equal(sfxData.mimeType, 'audio/wav');
  assert.ok(sfxData.byteLength > 2000);

  // 10. Test tools/call -> remaining 4 tools (translate, srt, cinematic prompt, crm)
  const trRes = await rpcCall('tools/call', {
    name: 'fahi_translate_and_adapt_scene',
    arguments: {
      englishSummary: 'Limited offer on wireless earbuds with free delivery across Bangladesh.',
      tone: 'commercial',
    },
  });
  assert.ok(!trRes.result.isError && trRes.result.structuredContent?.banglaScript);

  const srtRes = await rpcCall('tools/call', {
    name: 'fahi_generate_srt_subtitles',
    arguments: {
      scenes: [{ sceneNumber: 1, startTimeSec: 0, endTimeSec: 4, banglaScript: 'নতুন অফার এখনই অর্ডার করুন।', titleEn: 'New offer' }],
      bilingual: true,
    },
  });
  assert.ok(!srtRes.result.isError && srtRes.result.structuredContent?.srtContent.includes('00:00:00,000'));

  const cineRes = await rpcCall('tools/call', {
    name: 'fahi_enhance_cinematic_prompt',
    arguments: { prompt: 'Rainy evening tea stall in Dhaka' },
  });
  assert.ok(!cineRes.result.isError && cineRes.result.structuredContent?.enhancedPrompt);

  const crmAddRes = await rpcCall('tools/call', {
    name: 'fahi_crm_leads',
    arguments: { action: 'add', customerName: 'Test Buyer', phone: '+8801712345678', product: 'Smart Watch' },
  });
  assert.ok(!crmAddRes.result.isError && crmAddRes.result.structuredContent?.success === true);
  const crmListRes = await rpcCall('tools/call', {
    name: 'fahi_crm_leads',
    arguments: { action: 'list' },
  });
  assert.ok(!crmListRes.result.isError && crmListRes.result.structuredContent?.leads.length >= 1);

  // 11. Test resources/list & prompts/get
  const resList = await rpcCall('resources/list');
  assert.equal(resList.result.resources.length, 4);
  const promptGet = await rpcCall('prompts/get', {
    name: 'free-yt-fb-insta-to-bangla-reel',
    arguments: { mediaUrl: 'https://www.instagram.com/reel/C999/' },
  });
  assert.ok(
    promptGet.result.messages[0].content.text.includes('instagram.com/reel/C999/')
  );

  // 12. Test all 16 AI client MCP configurations (Direct Free + mcprush Gateway)
  assert.equal(MCP_CLIENT_CONFIGS.length, 16);
  const byId = Object.fromEntries(MCP_CLIENT_CONFIGS.map((c) => [c.id, c]));
  for (const client of MCP_CLIENT_CONFIGS) {
    for (const mode of ['direct', 'mcprush']) {
      const variant = client.variants[mode];
      assert.ok(variant && variant.primary.code && variant.instruction, `Missing ${mode} variant on ${client.id}`);
      const expectedTarget = mode === 'direct' ? DIRECT_MCP_URL : MCPRUSH_GW_URL;
      const snippets = [variant.primary, ...(variant.secondary ? [variant.secondary] : [])];
      for (const snip of snippets) {
        if (snip.format === 'JSON') {
          const parsed = JSON.parse(snip.code);
          assert.ok(parsed && typeof parsed === 'object', `Invalid JSON object on ${client.id}.${mode}`);
        }
      }
      const combinedCode = snippets.map((s) => s.code).join('\n');
      assert.ok(
        combinedCode.includes(expectedTarget) || (mode === 'mcprush' && combinedCode.includes(MCPRUSH_LISTING_SLUG)),
        `${client.id}.${mode} must reference ${expectedTarget}`
      );
    }
  }
  assert.equal(JSON.parse(byId.cursor.variants.direct.primary.code).mcpServers['fahi-videos-mcp'].url, DIRECT_MCP_URL);
  assert.equal(JSON.parse(byId.cursor.variants.direct.primary.code).mcpServers['fahi-videos-mcp'].type, 'http');
  assert.equal(JSON.parse(byId.vscode.variants.direct.primary.code).servers['fahi-videos-mcp'].url, DIRECT_MCP_URL);
  assert.equal(JSON.parse(byId.zed.variants.direct.primary.code).context_servers['fahi-videos-mcp'].url, DIRECT_MCP_URL);
  assert.equal(JSON.parse(byId.gemini_cli.variants.direct.primary.code).mcpServers['fahi-videos-mcp'].httpUrl, DIRECT_MCP_URL);
  assert.equal(JSON.parse(byId.windsurf.variants.direct.primary.code).mcpServers['fahi-videos-mcp'].serverUrl, DIRECT_MCP_URL);
  assert.equal(JSON.parse(byId.devin_desktop.variants.direct.primary.code).mcpServers['fahi-videos-mcp'].serverUrl, DIRECT_MCP_URL);

  // 13. Test live MCP directory status parsers (mcptry & mcprush) + zero stale 89/100 guard
  const parsedBadge = parseMcptryBadgeSvg(
    '<svg xmlns="http://www.w3.org/2000/svg"><title>mcptry: working, score 100/100</title></svg>'
  );
  assert.deepEqual(parsedBadge, { status: 'working', rankScore: 100, rankMax: 100 });
  assert.deepEqual(parseMcptryBadgeSvg(''), { status: null, rankScore: null, rankMax: null });

  const parsedPage = parseMcptryServerHtml(`
    <div>Health Uptime, 30 days <span>97.2%</span> Uptime, 90 days <span>97.2%</span>
    Response, from Germany <span>161 ms</span> Protocol <span>2025-06-18</span>
    Last check <span>Nov 14, 17:21 UTC : ok</span></div>
    <div>How it ranks <span>100 /100</span>
    Works right now 40 / 40 Uptime, 30 days 10 / 10 Tool quality 15 / 15
    Complete listing 15 / 15 Verified publisher 5 / 5 Claimed by its maintainer 5 / 5
    Speed 5 / 5 Recently updated 5 / 5</div>
  `);
  assert.equal(parsedPage.rankScore, 100);
  assert.equal(parsedPage.rankMax, 100);
  assert.equal(parsedPage.uptime30d, '97.2%');
  assert.equal(parsedPage.latencyGermanyMs, 161);
  assert.equal(parsedPage.protocol, '2025-06-18');
  assert.equal(parsedPage.breakdown.length, 8);

  const parsedRushUnscanned = parseMcprushCardSvg(
    '<svg><title>Fahi-Videos MCP on mcprush: not scanned yet, no sign-in, 10 tools, works with 16 clients</title><text>v2.6.0</text></svg>'
  );
  assert.equal(parsedRushUnscanned.statusLabel, 'not scanned yet');
  assert.equal(parsedRushUnscanned.grade, null);
  assert.equal(parsedRushUnscanned.toolsCount, 10);
  assert.equal(parsedRushUnscanned.clientsCount, 16);
  assert.equal(parsedRushUnscanned.version, '2.6.0');

  const parsedRushGradeA = parseMcprushCardSvg(
    '<svg><title>Fahi-Videos MCP on mcprush: Tool-list grade A, 10 tools, works with 16 clients</title></svg>'
  );
  assert.equal(parsedRushGradeA.grade, 'A');

  const mcpHubSource = fs.readFileSync(path.join(root, 'components', 'McpConfigHub.tsx'), 'utf8');
  assert.ok(!mcpHubSource.includes('89/100'), 'McpConfigHub must not hardcode stale 89/100 score');
  assert.ok(mcpHubSource.includes('SEALKEEPER_BADGE_URL'), 'McpConfigHub must render SealKeeper badge');
  assert.ok(mcpHubSource.includes('SEALKEEPER_LISTING_URL'), 'McpConfigHub must link SealKeeper profile');

  // 14. Test SealKeeper live JSON parser + SEP-1649 machine-readable server card
  const parsedSeal = parseSealkeeperSealJson(JSON.stringify({
    did: 'did:key:z6MkhiiScesPgnUNPyjux1PeHR6miGWAUwKhyJKhij3FxnYd',
    payload: {
      level: 'bronze',
      owner: {
        status: 'verified',
        verified_at: '2026-12-01T21:09:12.774Z',
        proof: { url: 'https://auraajenticai.cloud/.well-known/sealkeeper-claim.txt' },
      },
      evidence: [
        {
          type: 'mcp_check',
          checks_ok: 25,
          checks_total: 25,
          uptime_pct: 100,
          definitions: { tools: 10, prompts: 3, resources: 4 },
          hidden_text: { found: false },
          last_checked_at: '2026-12-01T15:56:39.344Z',
        },
      ],
    },
  }));
  assert.equal(parsedSeal.level, 'bronze');
  assert.equal(parsedSeal.ownerVerified, true);
  assert.equal(parsedSeal.uptimePct, 100);
  assert.equal(parsedSeal.checksOk, 25);
  assert.equal(parsedSeal.checksTotal, 25);
  assert.equal(parsedSeal.hiddenTextFound, false);
  assert.equal(parsedSeal.toolsCount, 10);
  assert.equal(parseSealkeeperSealJson('not-json').ownerVerified, false);

  const serverCard = buildMcpServerCard();
  assert.equal(serverCard.transport.endpoint, 'https://fahi-videos.auraajenticai.cloud/mcp');
  assert.equal(serverCard.authentication.required, false);
  assert.equal(serverCard.capabilities.tools.count, 12);
  assert.equal(serverCard.capabilities.resources.count, 4);
  assert.equal(serverCard.capabilities.prompts.count, 3);
  assert.equal(serverCard.verification.sealkeeper.badgeSvgUrl, SEALKEEPER_BADGE_URL);
  assert.equal(serverCard.verification.sealkeeper.profileUrl, SEALKEEPER_LISTING_URL);

  console.log(
    'PASS: 100% Free-First MCP Connector (Kotha Studio, YT/FB/Insta/TikTok Downloader, CapCut Video Studio, Free Image Fallback, Fahi Motion, 12 tools, 4 resources, 3 prompts, 16 AI client configs, SealKeeper telemetry & SEP-1649 discovery card) verified with zero API key.'
  );
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
