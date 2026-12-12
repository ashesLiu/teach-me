import { Resvg } from '@resvg/resvg-js';

// NSIS Modern UI uses a 164 × 314 Windows bitmap for the side panel.
export function wizardBitmap(icon) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314" viewBox="0 0 164 314">
    <defs>
      <pattern id="grid" width="14" height="14" patternUnits="userSpaceOnUse">
        <circle cx="5" cy="5" r="1" fill="#474858"/>
      </pattern>
    </defs>
    <rect width="164" height="314" fill="#242530"/>
    <rect width="164" height="314" fill="url(#grid)"/>
    <path d="M-16 287 C98 287 122 262 82 226 C-4 155 152 172 166 102"
      stroke="#ff97b7" fill="none" stroke-dasharray="4 5" stroke-width="1.6"/>
    <circle cx="82" cy="143" r="56" stroke="#6b5265" fill="none"/>
    <circle cx="82" cy="143" r="43" fill="#343440"/>
    <image x="52" y="113" width="60" height="60" href="data:image/svg+xml;base64,${icon.toString('base64')}"/>
    <circle cx="82" cy="226" r="6" fill="#ff648f" stroke="#242530" stroke-width="3"/>
    <path d="M90 231l5 21 4-7 8 7 4-4-8-7 7-3Z" stroke="#242530" stroke-width="2" fill="white"/>
  </svg>`;
  const { width, height, pixels } = new Resvg(svg).render();
  // Bottom-up BGR rows, padded to the next DWORD.
  const stride = Math.ceil((width * 3) / 4) * 4;
  const bmp = Buffer.alloc(54 + stride * height);
  bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeUInt32LE(width, 18);
  bmp.writeUInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  bmp.writeUInt32LE(stride * height, 34);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = 54 + (height - y - 1) * stride + x * 3;
      bmp[dst] = pixels[src + 2];
      bmp[dst + 1] = pixels[src + 1];
      bmp[dst + 2] = pixels[src];
    }
  }
  return bmp;
}
