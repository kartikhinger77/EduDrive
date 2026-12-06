import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Archiver, ArchiverOptions } from 'archiver';
import express from 'express';
import type { Request, Response } from 'express';

const require = createRequire(import.meta.url);
const archiver = require('archiver') as (
  format: 'zip',
  options?: ArchiverOptions
) => Archiver;

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

interface VerifiedCaller {
  uid: string;
  email: string;
  idToken: string;
  expiresAt: number;
}

interface UploadSession {
  uploadId: string;
  uid: string;
  fileName: string;
  totalBytes: number;
  receivedBytes: number;
  nextChunkIndex: number;
  createdAt: number;
  partPath: string;
}

interface FileMetaRecord {
  ownerUid: string;
  fileName: string;
  fileSizeBytes: number;
}

const BOOTSTRAP_ADMIN_EMAIL = 'coder.hacker.12.8@gmail.com';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]{4,64}$/;
const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const STREAM_CHUNK_BYTES = 8 * 1024 * 1024;
const STALE_SESSION_MS = 6 * 60 * 60 * 1000;

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const STAGING_DIR = path.resolve(DATA_ROOT, 'staging');
const FILES_DIR = path.resolve(DATA_ROOT, 'uploads');
const META_DIR = path.resolve(DATA_ROOT, 'meta');

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(
  fs.readFileSync(configPath, 'utf8')
) as FirebaseAppletConfig;

const FIRESTORE_DATABASE_ID =
  firebaseConfig.firestoreDatabaseId ??
  'ai-studio-223c988f-ef26-47ef-a5de-e00389662938';

const tokenCache = new Map<string, VerifiedCaller>();
const uploadSessions = new Map<string, UploadSession>();

function resolveConfinedPath(
  baseDir: string,
  id: string,
  ext: string,
  regex: RegExp = SAFE_ID_REGEX
): string | null {
  if (!regex.test(id)) return null;
  const resolved = path.resolve(baseDir, `${id}${ext}`);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function sanitizeDownloadFilename(rawName: unknown, fallbackId: string): string {
  const raw = typeof rawName === 'string' ? rawName : '';
  const cleaned = raw
    .replace(/[/\\?%*:|"<>]/g, '')
    .replace(/[\r\n\0]/g, '')
    .trim()
    .slice(0, 140);
  if (!cleaned) return `${fallbackId}.pdf`;
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function verifyFirebaseBearerToken(
  authHeader: string | undefined
): Promise<VerifiedCaller | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return null;
  }

  const cacheKey = hashToken(idToken);
  const now = Date.now();
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) {
      return null;
    }
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        disabled?: boolean;
      }>;
    };
    const user = data.users?.[0];
    if (
      !user ||
      !user.localId ||
      !user.email ||
      user.emailVerified !== true ||
      user.disabled === true
    ) {
      return null;
    }

    if (tokenCache.size >= 500) {
      tokenCache.clear();
    }
    const caller: VerifiedCaller = {
      uid: user.localId,
      email: user.email,
      idToken,
      expiresAt: now + 60_000,
    };
    tokenCache.set(cacheKey, caller);
    return caller;
  } catch {
    return null;
  }
}

async function fetchFirestoreDoc(
  docPath: string,
  idToken?: string
): Promise<{
  exists: boolean;
  fields?: Record<string, { stringValue?: string; integerValue?: string }>;
}> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/${docPath}`;
  const headers: Record<string, string> = {};
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const resp = await fetch(url, { headers });
  if (resp.status === 404 || resp.status === 403 || !resp.ok) {
    return { exists: false };
  }
  const data = (await resp.json()) as {
    fields?: Record<string, { stringValue?: string; integerValue?: string }>;
  };
  return { exists: true, fields: data.fields };
}

async function fetchPublicLegacyPdfBuffer(
  pdfId: string,
  uploadId: string
): Promise<Buffer | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/pdfs/${encodeURIComponent(pdfId)}/chunks?pageSize=60`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    documents?: Array<{
      fields?: {
        index?: { integerValue?: string };
        uploadId?: { stringValue?: string };
        data?: { stringValue?: string };
      };
    }>;
  };
  const chunks = (data.documents || [])
    .map((d) => ({
      index: Number(d.fields?.index?.integerValue ?? -1),
      uploadId: d.fields?.uploadId?.stringValue || '',
      data: d.fields?.data?.stringValue || '',
    }))
    .filter((c) => c.uploadId === uploadId && c.index >= 0 && c.data.length > 0)
    .sort((a, b) => a.index - b.index);

  if (chunks.length === 0) return null;
  return Buffer.concat(chunks.map((c) => Buffer.from(c.data, 'base64')));
}

function sanitizeZipSegment(raw: unknown, fallback: string): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\.\.+/g, '.')
    .replace(/[\r\n\0]/g, '')
    .trim()
    .slice(0, 80);
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned;
}

async function isActiveEducatorOrAdmin(
  caller: VerifiedCaller
): Promise<{ allowed: boolean; isAdmin: boolean; reason?: string }> {
  if (caller.email === BOOTSTRAP_ADMIN_EMAIL) {
    return { allowed: true, isAdmin: true };
  }

  const [userDoc, adminDoc] = await Promise.all([
    fetchFirestoreDoc(`users/${caller.uid}`, caller.idToken),
    fetchFirestoreDoc(`admins/${caller.uid}`, caller.idToken),
  ]);

  const isAdmin = adminDoc.exists;
  if (!userDoc.exists && !isAdmin) {
    return {
      allowed: false,
      isAdmin: false,
      reason: 'Activate your Teacher or Admin profile before uploading PDFs.',
    };
  }

  const status = userDoc.fields?.status?.stringValue;
  if (status === 'suspended' && !isAdmin) {
    return {
      allowed: false,
      isAdmin: false,
      reason: 'Your teacher account is suspended by an administrator.',
    };
  }

  return { allowed: true, isAdmin };
}

async function ensureStorageDirectories(): Promise<void> {
  await Promise.all([
    fsp.mkdir(STAGING_DIR, { recursive: true }),
    fsp.mkdir(FILES_DIR, { recursive: true }),
    fsp.mkdir(META_DIR, { recursive: true }),
  ]);

  // Remove stale staging files left from interrupted runs
  try {
    const entries = await fsp.readdir(STAGING_DIR);
    const cutoff = Date.now() - STALE_SESSION_MS;
    await Promise.all(
      entries.map(async (name) => {
        const target = path.resolve(STAGING_DIR, name);
        if (!target.startsWith(STAGING_DIR + path.sep)) return;
        const st = await fsp.stat(target).catch(() => null);
        if (st && st.mtimeMs < cutoff) {
          await fsp.unlink(target).catch(() => undefined);
        }
      })
    );
  } catch {
    // Ignore sweep errors on boot
  }
}

async function startServer() {
  await ensureStorageDirectories();

  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Initialize unlimited MB/GB chunked upload session
  app.post(
    '/api/uploads/init',
    express.json({ limit: '32kb' }),
    async (req: Request, res: Response) => {
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      if (!caller) {
        res.status(401).json({ error: 'Authentication required to upload PDFs.' });
        return;
      }

      const authCheck = await isActiveEducatorOrAdmin(caller);
      if (!authCheck.allowed) {
        res.status(403).json({ error: authCheck.reason || 'Access denied.' });
        return;
      }

      const body = req.body as { fileName?: unknown; fileSizeBytes?: unknown };
      const rawName = typeof body?.fileName === 'string' ? body.fileName.trim() : '';
      const fileSizeBytes = body?.fileSizeBytes;

      if (!rawName || !rawName.toLowerCase().endsWith('.pdf')) {
        res.status(400).json({ error: 'Only valid .pdf files can be uploaded.' });
        return;
      }

      if (
        typeof fileSizeBytes !== 'number' ||
        !Number.isInteger(fileSizeBytes) ||
        fileSizeBytes < 1
      ) {
        res.status(400).json({ error: 'Invalid PDF file size.' });
        return;
      }

      const uploadId = `up_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      const partPath = resolveConfinedPath(STAGING_DIR, uploadId, '.part');
      if (!partPath) {
        res.status(500).json({ error: 'Failed to allocate upload path.' });
        return;
      }

      await fsp.writeFile(partPath, Buffer.alloc(0));

      uploadSessions.set(uploadId, {
        uploadId,
        uid: caller.uid,
        fileName: rawName.slice(0, 180),
        totalBytes: fileSizeBytes,
        receivedBytes: 0,
        nextChunkIndex: 0,
        createdAt: Date.now(),
        partPath,
      });

      res.status(201).json({
        uploadId,
        chunkSizeBytes: STREAM_CHUNK_BYTES,
      });
    }
  );

  // 2. Receive raw binary chunk sequentially (zero RAM buffering across GB files)
  app.post(
    '/api/uploads/:uploadId/chunk',
    express.raw({ type: 'application/octet-stream', limit: '16mb' }),
    async (req: Request, res: Response) => {
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      if (!caller) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const uploadId = String(req.params.uploadId || '');
      const session = uploadSessions.get(uploadId);
      if (!session || session.uid !== caller.uid) {
        res.status(404).json({ error: 'Upload session not found or unauthorized.' });
        return;
      }

      const index = Number(req.query.index);
      if (!Number.isInteger(index) || index < 0) {
        res.status(400).json({ error: 'Invalid chunk index.' });
        return;
      }

      if (index < session.nextChunkIndex) {
        res.json({
          ok: true,
          receivedBytes: session.receivedBytes,
          skipped: true,
        });
        return;
      }

      if (index !== session.nextChunkIndex) {
        res.status(409).json({ error: 'Out-of-order upload chunk.' });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty binary chunk.' });
        return;
      }

      if (index === 0) {
        const header = req.body.subarray(0, 5).toString('ascii');
        if (header !== '%PDF-') {
          uploadSessions.delete(uploadId);
          await fsp.unlink(session.partPath).catch(() => undefined);
          res
            .status(400)
            .json({ error: 'Selected file is not a valid PDF (%PDF- header missing).' });
          return;
        }
      }

      if (session.receivedBytes + req.body.length > session.totalBytes) {
        uploadSessions.delete(uploadId);
        await fsp.unlink(session.partPath).catch(() => undefined);
        res.status(400).json({ error: 'Uploaded byte count exceeded declared file size.' });
        return;
      }

      await fsp.appendFile(session.partPath, req.body);
      session.receivedBytes += req.body.length;
      session.nextChunkIndex += 1;

      res.json({
        ok: true,
        receivedBytes: session.receivedBytes,
      });
    }
  );

  // 3. Finalize upload atomically into served PDF directory
  app.post('/api/uploads/:uploadId/complete', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const uploadId = String(req.params.uploadId || '');
    const session = uploadSessions.get(uploadId);
    if (!session || session.uid !== caller.uid) {
      res.status(404).json({ error: 'Upload session not found.' });
      return;
    }

    const finalPath = resolveConfinedPath(FILES_DIR, uploadId, '.pdf');
    const metaPath = resolveConfinedPath(META_DIR, uploadId, '.json');
    if (!finalPath || !metaPath) {
      res.status(400).json({ error: 'Invalid upload identifier.' });
      return;
    }

    const stat = await fsp.stat(session.partPath).catch(() => null);
    if (!stat || stat.size !== session.totalBytes) {
      res.status(400).json({
        error: 'Upload is incomplete and does not match the expected file size.',
      });
      return;
    }

    await fsp.rename(session.partPath, finalPath);
    const metaRecord: FileMetaRecord = {
      ownerUid: caller.uid,
      fileName: session.fileName,
      fileSizeBytes: stat.size,
    };
    await fsp.writeFile(metaPath, JSON.stringify(metaRecord), 'utf8');
    uploadSessions.delete(uploadId);

    res.json({
      uploadId,
      fileName: session.fileName,
      fileSizeBytes: stat.size,
    });
  });

  // 4. Cancel in-progress upload
  app.delete('/api/uploads/:uploadId', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const uploadId = String(req.params.uploadId || '');
    const session = uploadSessions.get(uploadId);
    if (session && session.uid !== caller.uid) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (session) {
      uploadSessions.delete(uploadId);
      await fsp.unlink(session.partPath).catch(() => undefined);
    } else {
      const stalePart = resolveConfinedPath(STAGING_DIR, uploadId, '.part');
      if (stalePart) {
        await fsp.unlink(stalePart).catch(() => undefined);
      }
    }

    res.json({ ok: true });
  });

  // 5. Delete finalized PDF binary (owner or admin only)
  app.delete('/api/pdfs/file/:fileKey', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const fileKey = String(req.params.fileKey || '');
    const filePath = resolveConfinedPath(FILES_DIR, fileKey, '.pdf');
    const metaPath = resolveConfinedPath(META_DIR, fileKey, '.json');
    if (!filePath || !metaPath) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }

    const authCheck = await isActiveEducatorOrAdmin(caller);
    let authorized = authCheck.isAdmin;

    if (!authorized && authCheck.allowed) {
      const metaRaw = await fsp.readFile(metaPath, 'utf8').catch(() => null);
      if (metaRaw) {
        try {
          const parsed = JSON.parse(metaRaw) as FileMetaRecord;
          if (parsed.ownerUid === caller.uid) {
            authorized = true;
          }
        } catch {
          // Fallback to Firestore check below
        }
      }
    }

    if (!authorized && authCheck.allowed && typeof req.query.pdfId === 'string') {
      const pdfId = req.query.pdfId;
      if (SAFE_DOC_ID_REGEX.test(pdfId)) {
        const docSnap = await fetchFirestoreDoc(`pdfs/${pdfId}`, caller.idToken);
        if (
          docSnap.exists &&
          docSnap.fields?.teacherUid?.stringValue === caller.uid &&
          docSnap.fields?.uploadId?.stringValue === fileKey
        ) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      res.status(403).json({ error: 'Not authorized to remove this PDF file.' });
      return;
    }

    await Promise.all([
      fsp.unlink(filePath).catch(() => undefined),
      fsp.unlink(metaPath).catch(() => undefined),
    ]);
    res.json({ ok: true });
  });

  // 6. Stream PDF with HTTP Byte-Range (206 Partial Content) support for multi-GB PDFs
  app.get('/api/pdfs/file/:fileKey', async (req: Request, res: Response) => {
    const fileKey = String(req.params.fileKey || '');
    const filePath = resolveConfinedPath(FILES_DIR, fileKey, '.pdf');
    if (!filePath) {
      res.status(400).json({ error: 'Invalid PDF key.' });
      return;
    }

    const stat = await fsp.stat(filePath).catch(() => null);
    if (!stat || !stat.isFile()) {
      res.status(404).json({ error: 'PDF file not found on server.' });
      return;
    }

    const downloadMode = req.query.download === '1';
    const fileName = sanitizeDownloadFilename(req.query.name, fileKey);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${downloadMode ? 'attachment' : 'inline'}; filename="${fileName}"`
    );
    res.setHeader('Cache-Control', 'public, max-age=3600');

    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(500).end();
      }
    });
  });

  // 7. Stream a Grade/Subject folder of PDFs as a ZIP archive (zero memory bloat)
  interface FolderDownloadItem {
    pdfId?: unknown;
    uploadId?: unknown;
    folderPath?: unknown;
    fileName?: unknown;
  }

  interface FolderDownloadBody {
    folderName?: unknown;
    items?: FolderDownloadItem[];
  }

  app.post(
    '/api/pdfs/download-folder',
    express.json({ limit: '128kb' }),
    express.urlencoded({ extended: false, limit: '128kb' }),
    async (req: Request, res: Response) => {
      let body: FolderDownloadBody = {};

      if (
        req.body &&
        typeof (req.body as { payload?: unknown }).payload === 'string'
      ) {
        try {
          const parsed = JSON.parse(
            (req.body as { payload: string }).payload
          ) as unknown;
          if (parsed && typeof parsed === 'object') {
            body = parsed as FolderDownloadBody;
          }
        } catch {
          res.status(400).json({ error: 'Invalid folder payload.' });
          return;
        }
      } else if (req.body && typeof req.body === 'object') {
        body = req.body as FolderDownloadBody;
      }

      const rawItems: FolderDownloadItem[] = Array.isArray(body.items)
        ? body.items
        : [];
      if (rawItems.length === 0 || rawItems.length > 200) {
        res.status(400).json({
          error: 'Select between 1 and 200 PDFs to download as a folder.',
        });
        return;
      }

      const rootFolder = sanitizeZipSegment(
        body.folderName,
        'EduDrive-K12-Folder'
      );

      interface VerifiedZipEntry {
        entryName: string;
        filePath?: string;
        legacyPdfId?: string;
        uploadId: string;
      }

      const usedNames = new Set<string>();
      const verifiedEntries: VerifiedZipEntry[] = [];

      for (const item of rawItems) {
        const pdfId = typeof item?.pdfId === 'string' ? item.pdfId : '';
        const uploadId = typeof item?.uploadId === 'string' ? item.uploadId : '';
        if (!SAFE_DOC_ID_REGEX.test(pdfId) || !SAFE_ID_REGEX.test(uploadId)) {
          continue;
        }

        const docSnap = await fetchFirestoreDoc(`pdfs/${pdfId}`);
        if (!docSnap.exists || docSnap.fields?.uploadId?.stringValue !== uploadId) {
          continue;
        }

        const chunkCount = Number(docSnap.fields?.chunkCount?.integerValue ?? 0);
        const subFolderRaw =
          typeof item?.folderPath === 'string' ? item.folderPath : '';
        const safeSubSegments: string[] = subFolderRaw
          .split('/')
          .map((s: string) => sanitizeZipSegment(s, ''))
          .filter((s: string) => s.length > 0)
          .slice(0, 3);

        const safeFile = sanitizeDownloadFilename(item?.fileName, pdfId);
        const baseDir = [rootFolder, ...safeSubSegments].join('/');
        let entryName = `${baseDir}/${safeFile}`;

        if (usedNames.has(entryName.toLowerCase())) {
          const stem = safeFile.replace(/\.pdf$/i, '');
          let suffix = 2;
          while (usedNames.has(`${baseDir}/${stem} (${suffix}).pdf`.toLowerCase())) {
            suffix += 1;
          }
          entryName = `${baseDir}/${stem} (${suffix}).pdf`;
        }
        usedNames.add(entryName.toLowerCase());

        if (chunkCount === 0) {
          const filePath = resolveConfinedPath(FILES_DIR, uploadId, '.pdf');
          if (!filePath) continue;
          const st = await fsp.stat(filePath).catch(() => null);
          if (!st || !st.isFile()) continue;
          verifiedEntries.push({ entryName, filePath, uploadId });
        } else {
          verifiedEntries.push({ entryName, legacyPdfId: pdfId, uploadId });
        }
      }

      if (verifiedEntries.length === 0) {
        res.status(404).json({
          error: 'No downloadable PDF files were found for this folder.',
        });
        return;
      }

      if (req.query.check === '1') {
        res.json({ ok: true, count: verifiedEntries.length });
        return;
      }

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${rootFolder}.zip"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const archive = archiver('zip', { store: true });
      archive.on('error', () => {
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to create folder archive.' });
        } else {
          res.end();
        }
      });

      res.on('close', () => {
        if (!res.writableEnded) {
          archive.abort();
        }
      });

      archive.pipe(res);

      for (const entry of verifiedEntries) {
        if (entry.filePath) {
          archive.file(entry.filePath, { name: entry.entryName });
        } else if (entry.legacyPdfId) {
          const buf = await fetchPublicLegacyPdfBuffer(
            entry.legacyPdfId,
            entry.uploadId
          );
          if (buf) {
            archive.append(buf, { name: entry.entryName });
          }
        }
      }

      await archive.finalize();
    }
  );

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`EduDrive K-12 server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EduDrive server:', err);
  process.exit(1);
});
