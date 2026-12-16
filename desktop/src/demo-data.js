/**
 * Music Shelf — Fallback Vinyl Cover Artwork Generator
 * Generates a clean SVG vinyl sleeve when an album is uploaded without a custom cover image.
 */
(function (global) {
  'use strict';

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function truncateSvgText(str, maxLen) {
    const s = String(str == null ? '' : str).trim();
    if (s.length <= maxLen) return s;
    return s.slice(0, Math.max(1, maxLen - 1)).trimEnd() + '…';
  }

  function createSvgCoverBlob(config) {
    const {
      title,
      artist,
      year,
      palette = ['#241715', '#d98a3c', '#f5e1c8'],
      motif = 'sun'
    } = config;

    const [bg, accent, ink] = palette;
    let artwork = '';

    if (motif === 'sun') {
      artwork = `
        <circle cx="300" cy="245" r="135" fill="${accent}" opacity="0.92"/>
        <rect x="0" y="295" width="600" height="305" fill="${bg}" opacity="0.82"/>
        <line x1="70" y1="315" x2="530" y2="315" stroke="${accent}" stroke-width="4" opacity="0.7"/>
        <line x1="120" y1="335" x2="480" y2="335" stroke="${accent}" stroke-width="3" opacity="0.5"/>
        <line x1="175" y1="355" x2="425" y2="355" stroke="${accent}" stroke-width="2" opacity="0.35"/>
      `;
    } else if (motif === 'jazz') {
      artwork = `
        <rect x="52" y="52" width="220" height="220" fill="${accent}" opacity="0.88"/>
        <circle cx="380" cy="250" r="140" fill="none" stroke="${ink}" stroke-width="26" opacity="0.18"/>
        <circle cx="380" cy="250" r="76" fill="${ink}" opacity="0.9"/>
        <circle cx="380" cy="250" r="30" fill="${bg}"/>
      `;
    } else if (motif === 'rain') {
      artwork = `
        <path d="M60 360 Q200 180 340 280 T560 190 L560 400 L60 400 Z" fill="${accent}" opacity="0.28"/>
        <circle cx="430" cy="155" r="74" fill="${accent}" opacity="0.9"/>
        <g stroke="${ink}" stroke-width="2" opacity="0.24">
          <line x1="110" y1="60" x2="90" y2="160"/>
          <line x1="180" y1="90" x2="160" y2="210"/>
          <line x1="260" y1="50" x2="240" y2="170"/>
          <line x1="340" y1="80" x2="320" y2="195"/>
          <line x1="510" y1="70" x2="490" y2="180"/>
        </g>
      `;
    } else {
      artwork = `
        <polygon points="300,75 510,365 90,365" fill="none" stroke="${accent}" stroke-width="18" opacity="0.88"/>
        <polygon points="300,145 450,345 150,345" fill="${accent}" opacity="0.26"/>
        <circle cx="300" cy="260" r="46" fill="${ink}" opacity="0.92"/>
      `;
    }

    const safeTitle = truncateSvgText(title, 22);
    const safeArtist = truncateSvgText(String(artist || '').toUpperCase(), 26);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg}"/>
          <stop offset="100%" stop-color="#0d0a09"/>
        </linearGradient>
      </defs>
      <rect width="600" height="600" fill="url(#bgGrad)"/>
      ${artwork}
      <rect x="24" y="24" width="552" height="552" fill="none" stroke="${ink}" stroke-width="2" opacity="0.16"/>
      <text x="48" y="476" fill="${ink}" font-family="Georgia, serif" font-size="40" font-weight="700" letter-spacing="-0.5">${escapeXml(safeTitle)}</text>
      <text x="48" y="520" fill="${accent}" font-family="Arial, sans-serif" font-size="21" font-weight="600" letter-spacing="1.6">${escapeXml(safeArtist)}</text>
      <text x="552" y="520" text-anchor="end" fill="${ink}" opacity="0.65" font-family="monospace" font-size="20">${escapeXml(year)}</text>
    </svg>`;

    return new Blob([svg], { type: 'image/svg+xml' });
  }

  function generateDefaultCoverBlob(title, artist, year) {
    const palettes = [
      ['#2b1a14', '#e5a147', '#f7efe5'],
      ['#18242e', '#6ab7d6', '#eef6fa'],
      ['#271729', '#d973a5', '#f9edf4'],
      ['#1b281e', '#88c47c', '#eff7ee'],
      ['#2c1b1d', '#e06d53', '#fdf1ee']
    ];
    const hash = Array.from(String(title || 'M')).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const palette = palettes[hash % palettes.length];
    const motifs = ['sun', 'jazz', 'rain', 'prism'];
    return createSvgCoverBlob({
      title: title || 'Sem Título',
      artist: artist || 'Artista',
      year: year || '',
      palette,
      motif: motifs[hash % motifs.length]
    });
  }

  global.MusicShelfDemo = {
    generateDefaultCoverBlob
  };
})(window);
