import { useEffect, useState } from 'react';
import { db, uid, type Attachment } from './db';

/** Resize + JPEG-compress a photo so receipts stay small in local storage (~150–400 KB). */
export async function compressImage(file: Blob, max = 1600, quality = 0.75): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('image'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', quality));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function saveAttachment(file: Blob, demo?: boolean): Promise<string> {
  const blob = await compressImage(file);
  const a: Attachment = { id: uid(), blob, mime: blob.type || 'image/jpeg', createdAt: Date.now(), demo };
  await db.attachments.put(a);
  return a.id;
}

export function blobToDataURL(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}
export async function dataURLToBlob(u: string): Promise<Blob> {
  const [head, data] = u.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
  const bin = atob(data);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

/** Object URL for an attachment, revoked automatically. */
export function useAttachmentURL(id?: string): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let u: string | undefined;
    let alive = true;
    if (id) void db.attachments.get(id).then((a) => { if (a && alive) { u = URL.createObjectURL(a.blob); setUrl(u); } });
    return () => { alive = false; if (u) URL.revokeObjectURL(u); setUrl(undefined); };
  }, [id]);
  return url;
}

/** Load an image attachment as a data URL with its pixel size (for PDF annexes). */
export async function attachmentForPdf(id: string): Promise<{ dataUrl: string; w: number; h: number } | null> {
  const a = await db.attachments.get(id);
  if (!a || !a.mime.startsWith('image/')) return null;
  const blob = a.mime === 'image/jpeg' || a.mime === 'image/png' ? a.blob : await compressImage(a.blob, 1600, 0.8);
  const dataUrl = await blobToDataURL(blob);
  const size = await new Promise<{ w: number; h: number }>((res) => {
    const i = new Image();
    i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
    i.onerror = () => res({ w: 1000, h: 1400 });
    i.src = dataUrl;
  });
  return { dataUrl, ...size };
}
