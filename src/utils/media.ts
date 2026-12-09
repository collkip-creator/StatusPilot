export async function computeFileHash(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic fingerprint if crypto.subtle unavailable
  const bytes = new Uint8Array(buffer);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 4096))) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return `fallback-${blob.size}-${(hash >>> 0).toString(16)}`;
}

export async function generateThumbnail(
  file: Blob,
  mediaType: 'image' | 'video',
): Promise<string> {
  if (mediaType === 'image') {
    return generateImageThumbnail(file);
  }
  return generateVideoThumbnail(file);
}

function generateImageThumbnail(file: Blob): Promise<string> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 360;
        let width = img.width;
        let height = img.height;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height >= width && height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          URL.revokeObjectURL(url);
          resolve(dataUrl);
          return;
        }
      } catch {
        // ignore canvas error
      }
      URL.revokeObjectURL(url);
      resolve('');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve('');
    };
    img.src = url;
  });
}

function generateVideoThumbnail(file: Blob): Promise<string> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    const cleanup = () => {
      URL.revokeObjectURL(url);
    };

    video.onloadeddata = () => {
      video.currentTime = Math.min(1, video.duration / 3 || 0.2);
    };

    video.onseeked = () => {
      try {
        const maxDim = 360;
        let width = video.videoWidth || 360;
        let height = video.videoHeight || 270;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height >= width && height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
          cleanup();
          resolve(dataUrl);
          return;
        }
      } catch {
        // ignore video canvas error
      }
      cleanup();
      resolve('');
    };

    video.onerror = () => {
      cleanup();
      resolve('');
    };

    setTimeout(() => {
      cleanup();
      resolve('');
    }, 3500);

    video.src = url;
  });
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function buildStatusCaption(item: {
  name: string;
  price?: string;
  caption?: string;
  description?: string;
}): string {
  if (item.caption && item.caption.trim().length > 0) {
    return item.price && !item.caption.includes(item.price)
      ? `${item.caption.trim()} — ${item.price}`
      : item.caption.trim();
  }
  const parts = [item.name];
  if (item.price) parts.push(item.price);
  if (item.description) parts.push(item.description);
  return parts.join(' — ');
}
