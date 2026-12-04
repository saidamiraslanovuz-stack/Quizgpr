// Client-side image optimisation: decode → downscale → re-encode as JPEG.
// Keeps uploads small and fast, strips metadata (EXIF/location) as a bonus.

const MAX_INPUT = 25 * 1024 * 1024;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

function draw(img, maxDim, quality) {
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: canvas.toDataURL('image/jpeg', quality), w, h };
}

/** Returns { dataUrl, thumb, width, height, bytes, name } or throws Error('type'|'size'|'decode'). */
export async function prepareImage(file, maxBytes) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('type');
  if (file.size > MAX_INPUT) throw new Error('size');
  const { img, url } = await loadImage(file);
  try {
    let out = draw(img, 1800, 0.86);
    let bytes = Math.floor((out.dataUrl.length - 23) * 0.75);
    for (const [dim, q] of [[1500, 0.8], [1200, 0.75], [1000, 0.7]]) {
      if (bytes <= maxBytes) break;
      out = draw(img, dim, q);
      bytes = Math.floor((out.dataUrl.length - 23) * 0.75);
    }
    if (bytes > maxBytes) throw new Error('size');
    const thumb = draw(img, 220, 0.72).dataUrl;
    return { dataUrl: out.dataUrl, thumb, width: out.w, height: out.h, bytes, name: file.name || 'screenshot' };
  } finally {
    URL.revokeObjectURL(url);
  }
}
