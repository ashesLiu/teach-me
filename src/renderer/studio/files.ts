import type { Picture } from './model.ts';
export async function readPicture(file: File): Promise<Picture> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('请选择 PNG、JPEG 或 WebP 图片');
  if (file.size > 24 * 1024 * 1024) throw new Error('图片请控制在 24 MB 以内');
  const src = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = src;
    await image.decode().catch(() => {
      throw new Error('无法读取图片，请检查文件是否完整');
    });
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width < 64 || height < 64 || width * height > 16777216 || Math.max(width, height) > 8192)
      throw new Error('每边需在 64 至 8192 像素之间，总计不超过 1600 万像素');
    return { src, name: file.name, width, height };
  } catch (e) {
    URL.revokeObjectURL(src);
    throw e;
  }
}

export function download(data: Blob, name: string) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(data);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function pictureBlob(image: HTMLImageElement, guides: SVGSVGElement) {
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布内存不足，请尝试更小的图片');
  ctx.drawImage(image, 0, 0);
  const layer = new Image();
  const markup = new XMLSerializer().serializeToString(guides);
  layer.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
  await layer.decode();
  ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('导出失败，请尝试更小的图片'))),
      'image/png',
    ),
  );
}
