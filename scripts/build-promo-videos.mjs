#!/usr/bin/env node
/**
 * Kotaeai 公式プロモーション動画ビルダー（2フォーマット自動書き出し）
 * - Google Play ストア用（横長 1920x1080 / 16:9 / 34秒 / Moments of Us 型）
 * - X・TikTok・Reels 用（縦長 1080x1920 / 9:16 / 22秒 / TimeTree 型・セーフゾーン対応）
 *
 * 【ハイブリッド運用】
 * - promo-assets/ai-bg/bg-16x9.mp4 を配置すると、16:9 動画の背景へ不透明度 26% で自動合成されます。
 * - promo-assets/ai-bg/bg-9x16.mp4 を配置すると、9:16 動画の背景へ不透明度 26% で自動合成されます。
 * - promo-assets/audio/bgm.mp3 (または .wav) を配置すると、フェードイン/アウト付き BGM として自動ミックスされます。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const REPO = process.cwd();
const PROMO_DIR = path.join(REPO, 'promo-assets');
const CLIPS_DIR = path.join(PROMO_DIR, 'clips');
const AI_BG_DIR = path.join(PROMO_DIR, 'ai-bg');
const AUDIO_DIR = path.join(PROMO_DIR, 'audio');
const OUT_DIR = path.join(PROMO_DIR, 'output');
const RAW_SS_DIR = path.join(REPO, 'store-assets', 'google-play', 'screenshots', 'raw');
const TMP_DIR = path.join(REPO, '.expo', 'tmp-promo-video');
const EDGE_PROFILE = path.join(TMP_DIR, 'edge-profile');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(EDGE_PROFILE, { recursive: true });

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const EDGE = EDGE_CANDIDATES.find((p) => fs.existsSync(p));
if (!EDGE) throw new Error('Microsoft Edge (msedge.exe) not found.');

const ICON_URI = 'file:///' + path.join(REPO, 'assets', 'icon.png').replace(/\\/g, '/');
const FONT_LIGHT_URI = 'file:///' + path.join(REPO, 'assets', 'fonts', 'JosefinSans-Light.ttf').replace(/\\/g, '/');
const FONT_REG_URI = 'file:///' + path.join(REPO, 'assets', 'fonts', 'JosefinSans-Regular.ttf').replace(/\\/g, '/');

function fileUri(p) {
  return 'file:///' + p.replace(/\\/g, '/');
}

function renderPlate(name, width, height, bodyHtml, extraCss = '') {
  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<style>
  @font-face { font-family: 'JosefinSansLight'; src: url('${FONT_LIGHT_URI}') format('truetype'); }
  @font-face { font-family: 'JosefinSansReg'; src: url('${FONT_REG_URI}') format('truetype'); }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px; height: ${height}px; overflow: hidden;
    font-family: "Noto Sans JP", "Yu Gothic UI", "BIZ UDPGothic", "Meiryo UI", sans-serif;
    background:
      radial-gradient(circle at 75% 45%, rgba(242, 160, 126, 0.22) 0%, rgba(242, 160, 126, 0.05) 45%, rgba(242, 160, 126, 0) 70%),
      radial-gradient(circle at 18% 14%, rgba(255, 250, 244, 0.90) 0%, rgba(255, 250, 244, 0) 50%),
      linear-gradient(135deg, #F7F1E9 0%, #EFE5D8 100%);
    color: #2B2420;
    -webkit-font-smoothing: antialiased;
  }
  .pill {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 10px 24px; border-radius: 999px;
    background: #E06D53; color: #FFFFFF;
    font-size: 24px; font-weight: 700; letter-spacing: 1px;
    box-shadow: 0 8px 22px rgba(224, 109, 83, 0.28);
  }
  .pill-soft {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 9px 22px; border-radius: 999px;
    background: rgba(224, 109, 83, 0.12); color: #B8523A;
    font-size: 22px; font-weight: 700; letter-spacing: 1.5px;
  }
  .phone-bezel {
    position: absolute;
    background: #24201E;
    border-radius: 46px;
    padding: 12px;
    box-shadow: 0 32px 72px rgba(60, 40, 30, 0.22), 0 8px 20px rgba(40, 30, 24, 0.12);
  }
  .phone-inner {
    width: 100%; height: 100%;
    border-radius: 36px; overflow: hidden;
    background: #F6F0E8; position: relative;
  }
  .phone-inner img {
    width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block;
  }
  .logo-word {
    font-family: 'JosefinSansLight', sans-serif;
    letter-spacing: 2px; color: #2B2420;
  }
  .logo-accent { color: #E06D53; font-family: 'JosefinSansReg', sans-serif; }
  ${extraCss}
</style>
</head>
<body>${bodyHtml}</body>
</html>`;

  const htmlFile = path.join(TMP_DIR, `${name}.html`);
  const pngFile = path.join(TMP_DIR, `${name}.png`);
  fs.writeFileSync(htmlFile, html, 'utf8');
  if (fs.existsSync(pngFile)) fs.unlinkSync(pngFile);

  execFileSync(
    EDGE,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--no-first-run',
      '--disable-extensions',
      `--user-data-dir=${EDGE_PROFILE}`,
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${width},${height}`,
      `--screenshot=${pngFile}`,
      fileUri(htmlFile),
    ],
    { stdio: 'ignore' }
  );
  return pngFile;
}

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
}

function buildStaticSegment(platePng, duration, width, height, outMp4) {
  runFfmpeg([
    '-loop', '1', '-i', platePng,
    '-t', String(duration),
    '-vf', `scale=${width}:${height},fps=30,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    outMp4,
  ]);
}

function buildVideoOverlaySegment({ platePng, clipMp4, duration, width, height, boxX, boxY, boxW, boxH, speed = 1.0, outMp4 }) {
  // Normalize VFR emulator recording to CFR 30fps, crop top Android status bar (72px), fit into phone bezel
  const speedFilter = speed !== 1.0 ? `setpts=${(1 / speed).toFixed(4)}*PTS,` : '';
  const filter =
    `[1:v]fps=30,${speedFilter}crop=1080:2328:0:72,scale=${boxW}:${boxH}:flags=lanczos,format=rgba,` +
    `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gt(pow(max(0,max(34-X,X-(W-35))),2)+pow(max(0,max(34-Y,Y-(H-35))),2),pow(34,2)),0,255)'[vid];` +
    `[0:v]scale=${width}:${height},format=rgba[bg];` +
    `[bg][vid]overlay=${boxX}:${boxY}:shortest=0,format=yuv420p[out]`;

  runFfmpeg([
    '-loop', '1', '-t', String(duration), '-i', platePng,
    '-stream_loop', '-1', '-i', clipMp4,
    '-t', String(duration),
    '-filter_complex', filter,
    '-map', '[out]',
    '-r', '30',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    outMp4,
  ]);
}

function concatSegments(segmentMp4s, outMp4, width, height, aiBgPath, bgmPath) {
  const listFile = path.join(TMP_DIR, path.basename(outMp4) + '.txt');
  const lines = segmentMp4s.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n');
  fs.writeFileSync(listFile, lines, 'utf8');

  const rawConcat = path.join(TMP_DIR, 'concat_' + path.basename(outMp4));
  runFfmpeg([
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', '30', '-pix_fmt', 'yuv420p',
    rawConcat,
  ]);

  const hasAiBg = aiBgPath && fs.existsSync(aiBgPath);
  const hasBgm = bgmPath && fs.existsSync(bgmPath);

  if (!hasAiBg && !hasBgm) {
    // Add silent stereo audio track (YouTube / TikTok / X compatibility)
    runFfmpeg([
      '-i', rawConcat,
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-shortest',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      outMp4,
    ]);
    return;
  }

  const inputs = ['-i', rawConcat];
  let videoMap = '0:v';
  const filters = [];
  let nextIdx = 1;

  if (hasAiBg) {
    inputs.push('-i', aiBgPath);
    filters.push(
      `[${nextIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=30,format=gbrp[aibg];` +
      `[0:v]format=gbrp[base];` +
      `[base][aibg]blend=all_mode=multiply:all_opacity=0.45:shortest=1,format=yuv420p[vout]`
    );
    videoMap = '[vout]';
    nextIdx++;
  }

  let audioMap;
  if (hasBgm) {
    inputs.push('-i', bgmPath);
    filters.push(`[${nextIdx}:a]afade=t=in:st=0:d=0.6,volume=0.90[aout]`);
    audioMap = '[aout]';
  } else {
    inputs.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    audioMap = `${nextIdx}:a`;
  }

  const args = [...inputs];
  if (filters.length > 0) {
    args.push('-filter_complex', filters.join(';'));
  }
  args.push(
    '-map', videoMap,
    '-map', audioMap,
    '-shortest',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k',
    '-movflags', '+faststart',
    outMp4
  );
  runFfmpeg(args);
}

// ============================================================
// 1. Google Play Store Video (1920x1080 / 16:9 / 34s)
// ============================================================
console.log('=== Building 16:9 Google Play Promo Video (34s) ===');

const ss = (name) => fileUri(path.join(RAW_SS_DIR, name));
const clipSwipe = path.join(CLIPS_DIR, 'clip_swipe_3q.mp4');
const clipTree = path.join(CLIPS_DIR, 'clip_tree_growth.mp4');
const clipResult = path.join(CLIPS_DIR, 'clip_result_scroll.mp4');

// Scene 1 (0-3s): Hook
const p16_1 = renderPlate('p16_1', 1920, 1080, `
  <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:80px;">
    <div class="pill-soft" style="margin-bottom:34px;">COUPLE DAILY QUESTIONS</div>
    <div style="font-size:66px;font-weight:700;line-height:1.42;letter-spacing:1px;">
      「知っているつもり」の相手を、<br/>毎日少しずつ知っていく。
    </div>
  </div>
`);

// Scene 2 (3-8s): 4-way swipe (Left text, Right phone with clip_swipe_3q.mp4)
// Phone bezel at x=1220, y=90, w=424, h=900 -> inner screen x=1232, y=102, w=400, h=876
const p16_2 = renderPlate('p16_2', 1920, 1080, `
  <div style="position:absolute;left:140px;top:300px;width:920px;">
    <div class="pill-soft" style="margin-bottom:28px;">01 / 4-WAY SWIPE</div>
    <div style="font-size:64px;font-weight:700;line-height:1.38;margin-bottom:24px;">毎日0時に届く3問。<br/>直感スワイプで30秒。</div>
    <div style="font-size:30px;color:#6E6259;line-height:1.6;">上下左右に動かすだけで、気負わず本音を共有</div>
  </div>
  <div class="phone-bezel" style="left:1220px;top:90px;width:424px;height:900px;"><div class="phone-inner"></div></div>
`);

// Scene 3 (8-15s): Secret lock + Result unlock (2 phones side by side!)
// Left phone: x=460, y=210, w=384, h=814 (waiting lock still)
// Right phone: x=1076, y=210, w=384, h=814 (clip_result_scroll.mp4) -> inner x=1088, y=222, w=360, h=790
const p16_3 = renderPlate('p16_3', 1920, 1080, `
  <div style="position:absolute;top:44px;width:100%;text-align:center;">
    <div style="font-size:48px;font-weight:700;line-height:1.35;">ふたりが答えて、初めてひらく。</div>
    <div style="font-size:28px;color:#E06D53;font-weight:700;margin-top:6px;">違う答えこそ、会話のタネに。</div>
  </div>
  <div class="phone-bezel" style="left:460px;top:210px;width:384px;height:814px;">
    <div class="phone-inner"><img src="${ss('03-waiting-v2.png')}" /></div>
  </div>
  <div style="position:absolute;left:885px;top:565px;width:150px;text-align:center;">
    <div style="display:inline-flex;align-items:center;justify-content:center;width:88px;height:88px;border-radius:999px;background:#E06D53;color:#FFF;font-size:40px;font-weight:700;box-shadow:0 12px 28px rgba(224,109,83,0.35);">→</div>
    <div style="font-size:22px;font-weight:700;color:#8D5B4C;margin-top:12px;">同時開封</div>
  </div>
  <div class="phone-bezel" style="left:1076px;top:210px;width:384px;height:814px;"><div class="phone-inner"></div></div>
`);

// Scene 4 (15-20s): Couple Tree growth (Left phone with clip_tree_growth.mp4, Right text)
// Left phone: x=260, y=90, w=424, h=900 -> inner x=272, y=102, w=400, h=876
const p16_4 = renderPlate('p16_4', 1920, 1080, `
  <div class="phone-bezel" style="left:260px;top:90px;width:424px;height:900px;"><div class="phone-inner"></div></div>
  <div style="position:absolute;left:810px;top:300px;width:960px;">
    <div class="pill-soft" style="margin-bottom:28px;">02 / COUPLE TREE</div>
    <div style="font-size:62px;font-weight:700;line-height:1.38;margin-bottom:24px;">答え合うほど育つ<br/>「ふたりの木」。</div>
    <div style="font-size:30px;color:#6E6259;line-height:1.6;">100日ごとに新しい木が芽吹き、昔のふたりとも比べられる</div>
  </div>
`);

// Scene 5a (20-22s): Ad-free punch
const p16_5a = renderPlate('p16_5a', 1920, 1080, `
  <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">
    <div class="pill" style="font-size:32px;padding:14px 36px;margin-bottom:34px;">完全広告なし</div>
    <div style="font-size:66px;font-weight:700;line-height:1.4;">ふたりの時間に、<br/>邪魔はしない。</div>
  </div>
`);

// Scene 5b (22-26s): 3-card fan spread (Recap Dark, AI Report, Custom Questions)
const p16_5b = renderPlate('p16_5b', 1920, 1080, `
  <div style="position:absolute;top:48px;width:100%;text-align:center;">
    <div style="font-size:48px;font-weight:700;">振り返りカード・AI分析・「二人の質問」も。</div>
  </div>
  <div class="phone-bezel" style="left:230px;top:210px;width:360px;height:760px;transform:rotate(-5deg);">
    <div class="phone-inner" style="background:#1A1614;"><img src="${ss('08-recap-dark-v2.png')}" /></div>
  </div>
  <div class="phone-bezel" style="left:780px;top:180px;width:360px;height:760px;z-index:3;">
    <div class="phone-inner"><img src="${ss('06-ai-report-v2.png')}" /></div>
  </div>
  <div class="phone-bezel" style="left:1330px;top:210px;width:360px;height:760px;transform:rotate(5deg);">
    <div class="phone-inner"><img src="${ss('07-custom-questions-v2.png')}" /></div>
  </div>
`);

// Scene 6 (26-30s): QR & App Lock & 1-plan-for-both
const p16_6 = renderPlate('p16_6', 1920, 1080, `
  <div style="position:absolute;left:140px;top:270px;width:940px;">
    <div class="pill-soft" style="margin-bottom:28px;">PRIVATE & SIMPLE</div>
    <div style="font-size:58px;font-weight:700;line-height:1.4;margin-bottom:28px;">QRですぐ開始。<br/>生体認証アプリロック対応。</div>
    <div style="font-size:27px;color:#6E6259;line-height:1.6;">※プレミアムプランはどちらか1人の加入で2人とも利用OK</div>
  </div>
  <div class="phone-bezel" style="left:1220px;top:90px;width:424px;height:900px;">
    <div class="phone-inner"><img src="${ss('01-home-v2.png')}" /></div>
  </div>
`);

// Scene 7 (30-34s): Ending Logo & CTA
const p16_7 = renderPlate('p16_7', 1920, 1080, `
  <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">
    <div style="display:flex;align-items:center;gap:28px;margin-bottom:36px;">
      <img src="${ICON_URI}" style="width:116px;height:116px;border-radius:28px;box-shadow:0 16px 36px rgba(176,70,44,0.28);" />
      <div class="logo-word" style="font-size:96px;">Kotae<span class="logo-accent">ai.</span></div>
    </div>
    <div style="font-size:48px;font-weight:700;margin-bottom:28px;">今夜から、ふたりで3問。</div>
    <div class="pill" style="font-size:26px;padding:14px 36px;">Google Play で無料ダウンロード</div>
  </div>
`);

const s16 = [
  path.join(TMP_DIR, 's16_1.mp4'),
  path.join(TMP_DIR, 's16_2.mp4'),
  path.join(TMP_DIR, 's16_3.mp4'),
  path.join(TMP_DIR, 's16_4.mp4'),
  path.join(TMP_DIR, 's16_5a.mp4'),
  path.join(TMP_DIR, 's16_5b.mp4'),
  path.join(TMP_DIR, 's16_6.mp4'),
  path.join(TMP_DIR, 's16_7.mp4'),
];

buildStaticSegment(p16_1, 3, 1920, 1080, s16[0]);
buildVideoOverlaySegment({ platePng: p16_2, clipMp4: clipSwipe, duration: 5, width: 1920, height: 1080, boxX: 1232, boxY: 102, boxW: 400, boxH: 876, speed: 0.9, outMp4: s16[1] });
buildVideoOverlaySegment({ platePng: p16_3, clipMp4: clipResult, duration: 7, width: 1920, height: 1080, boxX: 1088, boxY: 222, boxW: 360, boxH: 790, speed: 0.45, outMp4: s16[2] });
buildVideoOverlaySegment({ platePng: p16_4, clipMp4: clipTree, duration: 5, width: 1920, height: 1080, boxX: 272, boxY: 102, boxW: 400, boxH: 876, speed: 1.5, outMp4: s16[3] });
buildStaticSegment(p16_5a, 2, 1920, 1080, s16[4]);
buildStaticSegment(p16_5b, 4, 1920, 1080, s16[5]);
buildStaticSegment(p16_6, 4, 1920, 1080, s16[6]);
buildStaticSegment(p16_7, 4, 1920, 1080, s16[7]);

const bg16 = path.join(AI_BG_DIR, 'bg-16x9.mp4');
const audio16 = fs.existsSync(path.join(AUDIO_DIR, 'mix-16x9-34s.wav'))
  ? path.join(AUDIO_DIR, 'mix-16x9-34s.wav')
  : (fs.existsSync(path.join(AUDIO_DIR, 'bgm.mp3')) ? path.join(AUDIO_DIR, 'bgm.mp3') : path.join(AUDIO_DIR, 'bgm.wav'));
const out16 = path.join(OUT_DIR, 'kotaeai-google-play-16x9.mp4');
concatSegments(s16, out16, 1920, 1080, bg16, audio16);
console.log('DONE 16:9 ->', out16);

// ============================================================
// 2. SNS Vertical Video (1080x1920 / 9:16 / 22s / TimeTree style)
// ============================================================
console.log('=== Building 9:16 SNS Promo Video (22s) ===');

function snsWrap(topCaption, centerHtml) {
  return `
    <!-- Top Fixed Band (15% = 288px) -->
    <div style="position:absolute;top:0;left:0;width:100%;height:260px;background:rgba(43,36,32,0.94);color:#FAF5EE;display:flex;flex-direction:column;align-items:center;justify-content:center;padding-top:24px;z-index:10;">
      <div style="font-size:24px;font-weight:700;color:#F39C82;letter-spacing:1.5px;margin-bottom:10px;">完全広告なし ｜ 1日3問カップルアプリ</div>
      <div style="font-size:44px;font-weight:700;line-height:1.3;text-align:center;padding:0 44px;">${topCaption}</div>
    </div>
    <!-- Center Main Area -->
    <div style="position:absolute;top:260px;left:0;width:100%;height:1290px;">
      ${centerHtml}
    </div>
    <!-- Bottom Fixed Band (safe zone: keep content above bottom 190px) -->
    <div style="position:absolute;bottom:0;left:0;width:100%;height:370px;background:linear-gradient(180deg, rgba(246,241,234,0) 0%, #EFE5D8 26%, #2B2420 26%, #2B2420 100%);z-index:10;">
      <div style="position:absolute;top:124px;left:0;width:100%;display:flex;align-items:center;justify-content:center;gap:18px;">
        <img src="${ICON_URI}" style="width:58px;height:58px;border-radius:14px;" />
        <div style="text-align:left;">
          <div style="font-family:'JosefinSansReg',sans-serif;font-size:34px;color:#FAF5EE;letter-spacing:1.5px;">Kotae<span style="color:#E06D53;">ai.</span> <span style="font-size:22px;font-family:'Noto Sans JP',sans-serif;color:#D8CCC0;">（コタエアイ）</span></div>
          <div style="font-size:20px;color:#F39C82;font-weight:700;">Google Play で無料配信中</div>
        </div>
      </div>
    </div>
  `;
}

// SNS phone bezel inside center area (top:260..1550 -> height 1290):
// Bezel at left=248, top=320 (abs), w=584, h=1190 -> inner x=260, y=332, w=560, h=1166
const p9_1 = renderPlate('p9_1', 1080, 1920, snsWrap('恋人と答え、そろう？', `
  <div class="phone-bezel" style="left:248px;top:60px;width:584px;height:1190px;">
    <div class="phone-inner"><img src="${ss('02-swipe-v2.png')}" /></div>
  </div>
`));

const p9_2 = renderPlate('p9_2', 1080, 1920, snsWrap('直感4方向スワイプで30秒', `
  <div class="phone-bezel" style="left:248px;top:60px;width:584px;height:1190px;"><div class="phone-inner"></div></div>
`));

const p9_3a = renderPlate('p9_3a', 1080, 1920, snsWrap('ふたりが答えて初めてひらく', `
  <div class="phone-bezel" style="left:248px;top:60px;width:584px;height:1190px;">
    <div class="phone-inner"><img src="${ss('03-waiting-v2.png')}" /></div>
  </div>
`));

const p9_3b = renderPlate('p9_3b', 1080, 1920, snsWrap('違う答えこそ、会話のタネに', `
  <div class="phone-bezel" style="left:248px;top:60px;width:584px;height:1190px;"><div class="phone-inner"></div></div>
`));

const p9_4a = renderPlate('p9_4a', 1080, 1920, snsWrap('答え合うほど「ふたりの木」が育つ', `
  <div class="phone-bezel" style="left:248px;top:60px;width:584px;height:1190px;"><div class="phone-inner"></div></div>
`));

const p9_4b = renderPlate('p9_4b', 1080, 1920, snsWrap('リキャップ＆「二人の質問」も', `
  <div class="phone-bezel" style="left:90px;top:110px;width:440px;height:930px;transform:rotate(-4deg);">
    <div class="phone-inner" style="background:#1A1614;"><img src="${ss('08-recap-dark-v2.png')}" /></div>
  </div>
  <div class="phone-bezel" style="left:550px;top:150px;width:440px;height:930px;transform:rotate(4deg);">
    <div class="phone-inner"><img src="${ss('07-custom-questions-v2.png')}" /></div>
  </div>
`));

const p9_5 = renderPlate('p9_5', 1080, 1920, snsWrap('しかも【完全広告なし】', `
  <div class="phone-bezel" style="left:248px;top:60px;width:584px;height:1190px;">
    <div class="phone-inner"><img src="${ss('01-home-v2.png')}" /></div>
  </div>
`));

const p9_6 = renderPlate('p9_6', 1080, 1920, `
  <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:80px;">
    <img src="${ICON_URI}" style="width:150px;height:150px;border-radius:36px;box-shadow:0 20px 44px rgba(176,70,44,0.28);margin-bottom:36px;" />
    <div class="logo-word" style="font-size:100px;margin-bottom:28px;">Kotae<span class="logo-accent">ai.</span></div>
    <div style="font-size:50px;font-weight:700;line-height:1.45;margin-bottom:34px;">今夜、ふたりでやってみて。</div>
    <div class="pill" style="font-size:28px;padding:16px 40px;">保存して恋人に送ろう</div>
    <div style="font-size:26px;color:#6E6259;margin-top:28px;font-weight:600;">Google Play で無料ダウンロード</div>
  </div>
`);

const s9 = [
  path.join(TMP_DIR, 's9_1.mp4'),
  path.join(TMP_DIR, 's9_2.mp4'),
  path.join(TMP_DIR, 's9_3a.mp4'),
  path.join(TMP_DIR, 's9_3b.mp4'),
  path.join(TMP_DIR, 's9_4a.mp4'),
  path.join(TMP_DIR, 's9_4b.mp4'),
  path.join(TMP_DIR, 's9_5.mp4'),
  path.join(TMP_DIR, 's9_6.mp4'),
];

buildStaticSegment(p9_1, 3.0, 1080, 1920, s9[0]);
buildVideoOverlaySegment({ platePng: p9_2, clipMp4: clipSwipe, duration: 3.5, width: 1080, height: 1920, boxX: 260, boxY: 332, boxW: 560, boxH: 1166, speed: 1.25, outMp4: s9[1] });
buildStaticSegment(p9_3a, 2.0, 1080, 1920, s9[2]);
buildVideoOverlaySegment({ platePng: p9_3b, clipMp4: clipResult, duration: 3.5, width: 1080, height: 1920, boxX: 260, boxY: 332, boxW: 560, boxH: 1166, speed: 0.7, outMp4: s9[3] });
buildVideoOverlaySegment({ platePng: p9_4a, clipMp4: clipTree, duration: 2.5, width: 1080, height: 1920, boxX: 260, boxY: 332, boxW: 560, boxH: 1166, speed: 2.8, outMp4: s9[4] });
buildStaticSegment(p9_4b, 1.5, 1080, 1920, s9[5]);
buildStaticSegment(p9_5, 3.0, 1080, 1920, s9[6]);
buildStaticSegment(p9_6, 3.0, 1080, 1920, s9[7]);

const bg9 = path.join(AI_BG_DIR, 'bg-9x16.mp4');
const audio9 = fs.existsSync(path.join(AUDIO_DIR, 'mix-9x16-22s.wav'))
  ? path.join(AUDIO_DIR, 'mix-9x16-22s.wav')
  : (fs.existsSync(path.join(AUDIO_DIR, 'bgm.mp3')) ? path.join(AUDIO_DIR, 'bgm.mp3') : path.join(AUDIO_DIR, 'bgm.wav'));
const out9 = path.join(OUT_DIR, 'kotaeai-sns-9x16.mp4');
concatSegments(s9, out9, 1080, 1920, bg9, audio9);
console.log('DONE 9:16 ->', out9);
