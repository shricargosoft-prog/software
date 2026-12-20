const MAX_SIDE = 1600;

async function read(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This file cannot be read as a photo. Use a JPG or PNG photo.');
  }
}

// Phone photo (3-10 MB) -> small, straight JPEG (about 200-300 KB) that is still easy to read
export async function smallJpeg(file) {
  const bitmap = await read(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // see-through PNGs would turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.7));
  if (!blob) throw new Error('The photo could not be prepared. Please try again.');
  return blob;
}

// Stamp + signature -> PNG data URL (keeps a see-through background), made smaller until the server accepts it
export async function stampPicture(file) {
  const bitmap = await read(file);
  try {
    for (const side of [1000, 800, 600, 450]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/png');
      if (url.length < 780_000) return url; // about 585 KB
    }
  } finally {
    bitmap.close();
  }
  throw new Error('This picture is too large. Please crop it to the stamp only.');
}
