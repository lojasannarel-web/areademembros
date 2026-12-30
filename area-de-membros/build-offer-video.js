const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { path: installedFfmpeg } = require('@ffmpeg-installer/ffmpeg');

const ffmpeg = process.env.PILATES_FFMPEG || installedFfmpeg;
const publicDir = resolve(__dirname, 'public');
const media = join(publicDir, 'oferta-media');
const temp = mkdtempSync(join(tmpdir(), 'pilates-vsl-'));
const source = join(media, 'vsl.mp4');

const parts = [];
function render(args) {
  const output = join(temp, 'part-' + parts.length + '.mp4');
  execFileSync(ffmpeg, [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '24', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '64k', '-ar', '48000', '-ac', '1', output
  ], { stdio: 'inherit' });
  parts.push(output);
}

function renderOriginal(start, duration) {
  render([
    '-ss', String(start), '-i', source, '-t', String(duration),
    '-vf', 'scale=486:864:in_range=auto:out_range=tv,setsar=1,fps=25'
  ]);
}

function renderCommunity(screen) {
  render([
    '-loop', '1', '-i', join(media, 'vsl-pitch.jpg'),
    '-loop', '1', '-i', screen,
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=mono:sample_rate=48000',
    '-filter_complex',
    '[1:v]scale=392:515:force_original_aspect_ratio=decrease[screen];' +
      '[0:v][screen]overlay=(W-w)/2:250+(515-h)/2,setsar=1,fps=25[frame]',
    '-map', '[frame]', '-map', '2:a', '-t', '3'
  ]);
}

try {
  renderOriginal(0, 126.72);
  renderCommunity(join(media, 'trilha-vsl.jpg'));
  renderCommunity(join(publicDir, 'oferta-comunidade-roleta.png'));
  renderCommunity(join(media, 'extras-vsl.jpg'));
  renderOriginal(145.16, 32.10);

  const playlist = join(temp, 'concat.txt');
  writeFileSync(playlist, parts.map((part) => 'file ' + part.replace(/\\/g, '/')).join('\n'));
  execFileSync(ffmpeg, [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'concat', '-safe', '0', '-i', playlist, '-c', 'copy',
    '-movflags', '+faststart', join(media, 'vsl-oferta-unica.mp4')
  ], { stdio: 'inherit' });
} finally {
  rmSync(temp, { force: true, recursive: true });
}