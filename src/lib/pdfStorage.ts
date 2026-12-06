import { collection, getDocs } from 'firebase/firestore';
import { BLUEPRINT_LIMITS, type GradePdf } from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

interface PdfChunkDoc {
  index: number;
  uploadId: string;
  data: string;
}

export interface UploadProgressInfo {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  speedBps: number;
  etaSeconds: number | null;
}

const pdfBlobCache = new Map<string, string>();

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatTransferSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  if (bytesPerSec < 1024 * 1024) {
    return `${Math.round(bytesPerSec / 1024)} KB/s`;
  }
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function parseErrorMessage(resp: Response, fallback: string): Promise<string> {
  try {
    const data = (await resp.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // Ignore non-JSON body
  }
  return fallback;
}

export async function uploadLargePdfStream(
  file: File,
  onProgress?: (info: UploadProgressInfo) => void,
  signal?: AbortSignal
): Promise<{
  uploadId: string;
  fileName: string;
  fileSizeBytes: number;
}> {
  const isPdf =
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    throw new Error('Please choose a valid PDF file (.pdf) from This PC.');
  }

  if (file.size <= 0) {
    throw new Error('Selected PDF file is empty.');
  }

  const magicBytes = await file.slice(0, 5).text();
  if (magicBytes !== '%PDF-') {
    throw new Error('Selected file is not a valid PDF document.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with Google before uploading a PDF.');
  }

  let idToken = await currentUser.getIdToken();
  let tokenFetchedAt = Date.now();

  const fileName =
    file.name.trim().slice(0, BLUEPRINT_LIMITS.FILE_NAME_MAX) || 'document.pdf';

  const initResp = await fetch('/api/uploads/init', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      fileName,
      fileSizeBytes: file.size,
    }),
    signal,
  });

  if (!initResp.ok) {
    throw new Error(
      await parseErrorMessage(initResp, 'Unable to start PDF upload.')
    );
  }

  const { uploadId, chunkSizeBytes } = (await initResp.json()) as {
    uploadId: string;
    chunkSizeBytes?: number;
  };
  const chunkSize = chunkSizeBytes || BLUEPRINT_LIMITS.STREAM_CHUNK_BYTES;
  const startedAt = performance.now();

  onProgress?.({
    percent: 1,
    loadedBytes: 0,
    totalBytes: file.size,
    speedBps: 0,
    etaSeconds: null,
  });

  try {
    let chunkIndex = 0;
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      if (signal?.aborted) {
        throw new DOMException('Upload cancelled by user.', 'AbortError');
      }

      if (Date.now() - tokenFetchedAt > 40 * 60 * 1000) {
        idToken = await currentUser.getIdToken(true);
        tokenFetchedAt = Date.now();
      }

      const end = Math.min(file.size, offset + chunkSize);
      const chunkBlob = file.slice(offset, end);

      const chunkResp = await fetch(
        `/api/uploads/${encodeURIComponent(uploadId)}/chunk?index=${chunkIndex}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/octet-stream',
          },
          body: chunkBlob,
          signal,
        }
      );

      if (!chunkResp.ok) {
        throw new Error(
          await parseErrorMessage(chunkResp, 'Failed while streaming PDF chunk.')
        );
      }

      const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
      const speedBps = end / elapsedSec;
      const remainingBytes = file.size - end;
      const etaSeconds =
        speedBps > 0 ? Math.max(0, Math.round(remainingBytes / speedBps)) : null;

      onProgress?.({
        percent: Math.min(97, Math.max(2, Math.round((end / file.size) * 96))),
        loadedBytes: end,
        totalBytes: file.size,
        speedBps,
        etaSeconds,
      });

      chunkIndex += 1;
    }

    const completeResp = await fetch(
      `/api/uploads/${encodeURIComponent(uploadId)}/complete`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        signal,
      }
    );

    if (!completeResp.ok) {
      throw new Error(
        await parseErrorMessage(completeResp, 'Unable to finalize uploaded PDF.')
      );
    }

    return {
      uploadId,
      fileName,
      fileSizeBytes: file.size,
    };
  } catch (err) {
    fetch(`/api/uploads/${encodeURIComponent(uploadId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    }).catch(() => undefined);

    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Upload cancelled.');
    }
    throw err;
  }
}

export async function deleteServerPdfFile(
  fileKey: string,
  pdfId?: string
): Promise<void> {
  if (!fileKey) return;
  const user = auth.currentUser;
  if (!user) return;
  const idToken = await user.getIdToken();
  const query = pdfId ? `?pdfId=${encodeURIComponent(pdfId)}` : '';
  await fetch(`/api/pdfs/file/${encodeURIComponent(fileKey)}${query}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  }).catch(() => undefined);
}

export function getSafePdfDownloadName(
  pdf: Pick<GradePdf, 'fileName' | 'title'>
): string {
  if (pdf.fileName?.toLowerCase().endsWith('.pdf')) {
    return pdf.fileName;
  }
  const cleanTitle = pdf.title.replace(/[^a-zA-Z0-9_\- ]+/g, '').trim();
  return `${cleanTitle || 'study-guide'}.pdf`;
}

export function getDirectStreamUrl(
  pdf: Pick<GradePdf, 'uploadId' | 'fileName' | 'title'>,
  download = false
): string {
  const safeName = getSafePdfDownloadName(pdf);
  return `/api/pdfs/file/${encodeURIComponent(pdf.uploadId)}?name=${encodeURIComponent(safeName)}${download ? '&download=1' : ''}`;
}

export async function loadPdfViewerUrl(
  pdf: Pick<GradePdf, 'id' | 'uploadId' | 'chunkCount' | 'fileName' | 'title'>
): Promise<string> {
  if (pdf.chunkCount === 0) {
    const streamUrl = getDirectStreamUrl(pdf, false);
    const probe = await fetch(streamUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
    });
    if (!probe.ok && probe.status !== 206) {
      throw new Error(
        await parseErrorMessage(probe, 'PDF file could not be loaded from server.')
      );
    }
    return streamUrl;
  }

  const cacheKey = `${pdf.id}:${pdf.uploadId}`;
  const cached = pdfBlobCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const snap = await getDocs(collection(db, 'pdfs', pdf.id, 'chunks'));
    const matchingChunks = snap.docs
      .map((d) => d.data() as PdfChunkDoc)
      .filter((c) => c.uploadId === pdf.uploadId)
      .sort((a, b) => a.index - b.index);

    if (matchingChunks.length === 0) {
      throw new Error('PDF file data could not be found.');
    }

    const byteParts = matchingChunks.map((c) => {
      const arr = base64ToUint8Array(c.data);
      return arr.buffer.slice(
        arr.byteOffset,
        arr.byteOffset + arr.byteLength
      ) as ArrayBuffer;
    });
    const blob = new Blob(byteParts, { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(blob);
    pdfBlobCache.set(cacheKey, blobUrl);
    return blobUrl;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'PDF file data could not be found.'
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, `pdfs/${pdf.id}/chunks`);
  }
}

export async function downloadGradePdf(pdf: GradePdf): Promise<void> {
  const safeName = getSafePdfDownloadName(pdf);
  if (pdf.chunkCount === 0) {
    const url = getDirectStreamUrl(pdf, true);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return;
  }

  const blobUrl = await loadPdfViewerUrl(pdf);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export async function downloadPdfFolderZip(
  pdfs: GradePdf[],
  folderName: string
): Promise<number> {
  if (pdfs.length === 0) {
    throw new Error('No PDFs available in this folder to download.');
  }

  const slice = pdfs.slice(0, 200);
  const payload = {
    folderName,
    items: slice.map((pdf) => ({
      pdfId: pdf.id,
      uploadId: pdf.uploadId,
      folderPath: `Grade-${String(pdf.grade).padStart(2, '0')}/${pdf.subject || 'General'}`,
      fileName: getSafePdfDownloadName(pdf),
    })),
  };

  const checkResp = await fetch('/api/pdfs/download-folder?check=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!checkResp.ok) {
    throw new Error(
      await parseErrorMessage(
        checkResp,
        'Unable to prepare this folder for download.'
      )
    );
  }

  const checkData = (await checkResp.json()) as { count?: number };

  const form = document.createElement('form');
  form.method = 'POST';
  form.action = '/api/pdfs/download-folder';
  form.style.display = 'none';

  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = 'payload';
  input.value = JSON.stringify(payload);
  form.appendChild(input);

  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);

  return checkData.count ?? slice.length;
}

