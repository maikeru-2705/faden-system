/** Cut-out worker: removes the white background of crit images off the page (see cutout.ts). */
import { cutOutBlob, type BlobCutout } from './cutout.ts'

self.onmessage = async (ev: MessageEvent<{ id: number; blob: Blob }>) => {
  let cutout: BlobCutout | null
  try {
    cutout = await cutOutBlob(ev.data.blob)
  } catch {
    cutout = null
  }
  self.postMessage({ id: ev.data.id, cutout })
}
