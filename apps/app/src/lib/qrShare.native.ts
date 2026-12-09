/** Native: QR kodunun PNG şəklini keş qovluğuna yazıb sistem paylaşma pəncərəsini açır. */
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { t } from '../i18n/az'

export async function shareQrPng(base64: string, no: number): Promise<boolean> {
  try {
    if (!base64) return false
    const f = new File(Paths.cache, `karyeram-qr-${no}.png`)
    if (f.exists) f.delete()
    f.create()
    await f.write(base64, { encoding: 'base64' })
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(f.uri, { mimeType: 'image/png', dialogTitle: t.qr.shareImage })
      return true
    }
    return false
  } catch {
    return false
  }
}
