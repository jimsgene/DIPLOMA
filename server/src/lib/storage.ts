// Файлын сан: сервер дээрх хавтас (локал) эсвэл Azure Blob Storage (cloud, олон сервер дээр ажиллана).
// STORAGE_PROVIDER=azure, AZURE_STORAGE_CONNECTION_STRING, AZURE_STORAGE_CONTAINER
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { BlobServiceClient, type ContainerClient } from '@azure/storage-blob'
import type { Config } from '../config.ts'

export interface Storage {
  put(key: string, data: Buffer, contentType?: string): Promise<void>
  get(key: string): Promise<Buffer>
  remove(key: string): Promise<void>
}

function localStorage(dir: string): Storage {
  return {
    async put(key, data) {
      const path = join(dir, key)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, data)
    },
    get: (key) => readFile(join(dir, key)),
    remove: (key) => rm(join(dir, key), { force: true }),
  }
}

function azureStorage(connectionString: string, containerName: string): Storage {
  let container: ContainerClient | null = null
  const ready = async () => {
    if (!container) {
      container = BlobServiceClient.fromConnectionString(connectionString).getContainerClient(containerName)
      // Контейнер нийтэд нээлттэй биш: файлыг зөвхөн API эрх шалгаад дамжуулна
      await container.createIfNotExists()
    }
    return container
  }
  return {
    async put(key, data, contentType) {
      await (await ready()).getBlockBlobClient(key).uploadData(data, { blobHTTPHeaders: contentType ? { blobContentType: contentType } : undefined })
    },
    async get(key) {
      return (await ready()).getBlockBlobClient(key).downloadToBuffer()
    },
    async remove(key) {
      await (await ready()).getBlockBlobClient(key).deleteIfExists()
    },
  }
}

const cache = new Map<string, Storage>()

export function getStorage(config: Config): Storage {
  const id = config.storage.provider === 'azure' ? `azure:${config.storage.azureContainer}` : `local:${config.uploadDir}`
  let s = cache.get(id)
  if (!s) {
    if (config.storage.provider === 'azure') {
      if (!config.storage.azureConnectionString) throw new Error('STORAGE_PROVIDER=azure боловч AZURE_STORAGE_CONNECTION_STRING тохируулаагүй.')
      s = azureStorage(config.storage.azureConnectionString, config.storage.azureContainer)
    } else {
      s = localStorage(config.uploadDir)
    }
    cache.set(id, s)
  }
  return s
}
