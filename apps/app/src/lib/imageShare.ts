/** Veb: şəkil paylaşma yalnız telefonda mövcuddur (vebdə kart yalnız önizləmədir). */
export const canShareImage = false

export async function sharePng(_base64: string, _name: string, _dialogTitle: string): Promise<boolean> {
  return false
}
