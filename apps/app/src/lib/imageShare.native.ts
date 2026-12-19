/** Native: PNG şəklini (base64) keş qovluğuna yazıb sistem paylaşma pəncərəsini açır (Instagram story, WhatsApp və s.). */
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

export const canShareImage = true

export async function sharePng(base64: string, name: string, dialogTitle: string): Promise<boolean> {
  try {
    if (!base64) return false
    const f = new File(Paths.cache, `${name}.png`)
    if (f.exists) f.delete()
    f.create()
    await f.write(base64, { encoding: 'base64' })
    if (!(await Sharing.isAvailableAsync())) return false
    await Sharing.shareAsync(f.uri, { mimeType: 'image/png', dialogTitle })
    return true
  } catch {
    return false
  }
}
