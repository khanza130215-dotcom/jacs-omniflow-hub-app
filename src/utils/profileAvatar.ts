export const ALLOWED_AVATAR_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_AVATAR_INPUT_BYTES = 2 * 1024 * 1024; // 2 MB raw file upload limit
const TARGET_AVATAR_SIZE = 256; // 256x256 px square avatar after compression

/**
 * Compute 1-2 uppercase initials derived from Nama/Label (fallback to 'US').
 */
export function getProfileInitials(label?: string | null): string {
  const cleaned = (label || '').replace(/^@/, '').trim();
  if (!cleaned) return 'US';
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

/**
 * Validate, center-crop to square, resize (256x256), and compress a user avatar
 * image file on the client before sending to the backend.
 */
export async function compressAvatarFile(file: File): Promise<string> {
  if (!ALLOWED_AVATAR_MIME_TYPES.has(file.type)) {
    throw new Error('Format file harus JPG, PNG, atau WebP.');
  }
  if (file.size > MAX_AVATAR_INPUT_BYTES) {
    throw new Error('Ukuran file foto maksimal 2 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar. Coba pilih file lain.'));
      el.src = objectUrl;
    });

    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    if (!side || side <= 0) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);
    const outSize = Math.min(side, TARGET_AVATAR_SIZE);

    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }

    ctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);

    // Prefer WebP for compact storage; fallback to JPEG if browser encodes PNG/unexpected
    let dataUrl = canvas.toDataURL('image/webp', 0.85);
    if (!dataUrl.startsWith('data:image/webp;base64,')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }

    // If still slightly large, re-encode with lower quality
    const approxBytes = Math.floor(((dataUrl.split(',')[1] || '').length * 3) / 4);
    if (approxBytes > 400 * 1024) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
