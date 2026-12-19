/** Mətni bloklara bölür: boş sətirlə ayrılan abzaslar; "§" və ya "N." ilə başlayan qısa sətir başlıqdır. */
export function blocks(body: string): { kind: 'h' | 'p'; text: string }[] {
  return body.split(/\n{2,}/u).map((x) => x.trim()).filter(Boolean).map((text) => ({
    kind: (/^§/u.test(text) || (/^\d+(\.\d+)*\.\s/u.test(text) && text.length < 90 && !text.includes('\n'))) ? 'h' as const : 'p' as const,
    text,
  }))
}
