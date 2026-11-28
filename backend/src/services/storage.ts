/**
 * File storage for user uploads (profile pictures).
 *  - local:      files on disk under backend/uploads (development)
 *  - azure-blob: a *private* Azure Blob Storage container. In Azure the app authenticates
 *                with its Managed Identity (role: Storage Blob Data Contributor), so no
 *                storage keys exist in configuration. Files are streamed through the API
 *                after an ownership check — blobs are never publicly readable.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AppConfig } from '../config/env.js';

export interface StoredFile {
  data: Buffer;
  contentType: string;
}

export interface Storage {
  readonly kind: 'local' | 'azure-blob';
  put(name: string, data: Buffer, contentType: string): Promise<void>;
  get(name: string): Promise<StoredFile | null>;
  delete(name: string): Promise<void>;
}

const EXT_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

function safeName(name: string): string {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(name) || name.includes('..')) throw new Error('Invalid storage object name');
  return name;
}

export function createLocalStorage(dir: string): Storage {
  return {
    kind: 'local',
    async put(name, data) {
      const file = path.join(dir, safeName(name));
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, data);
    },
    async get(name) {
      try {
        const data = await fs.readFile(path.join(dir, safeName(name)));
        return { data, contentType: EXT_TYPES[path.extname(name)] ?? 'application/octet-stream' };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e;
      }
    },
    async delete(name) {
      await fs.rm(path.join(dir, safeName(name)), { force: true });
    },
  };
}

export async function createAzureBlobStorage(cfg: AppConfig['storage']): Promise<Storage> {
  const { BlobServiceClient } = await import('@azure/storage-blob');
  let service: InstanceType<typeof BlobServiceClient>;
  if (cfg.connectionString) {
    service = BlobServiceClient.fromConnectionString(cfg.connectionString); // Azurite / local only
  } else {
    const { DefaultAzureCredential } = await import('@azure/identity');
    service = new BlobServiceClient(cfg.accountUrl!, new DefaultAzureCredential());
  }
  const container = service.getContainerClient(cfg.container);
  await container.createIfNotExists(); // private by default (no public access level)
  return {
    kind: 'azure-blob',
    async put(name, data, contentType) {
      await container.getBlockBlobClient(safeName(name)).uploadData(data, { blobHTTPHeaders: { blobContentType: contentType, blobCacheControl: 'private, max-age=300' } });
    },
    async get(name) {
      const blob = container.getBlockBlobClient(safeName(name));
      try {
        const data = await blob.downloadToBuffer();
        const props = await blob.getProperties();
        return { data, contentType: props.contentType ?? 'application/octet-stream' };
      } catch (e) {
        if ((e as { statusCode?: number }).statusCode === 404) return null;
        throw e;
      }
    },
    async delete(name) {
      await container.getBlockBlobClient(safeName(name)).deleteIfExists();
    },
  };
}

export async function createStorage(cfg: AppConfig['storage']): Promise<Storage> {
  return cfg.driver === 'azure-blob' ? createAzureBlobStorage(cfg) : createLocalStorage(cfg.localDir);
}
