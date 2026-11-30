// PDF の 1 ページ目の左余白に版の情報 (davixiv:slug v2 [math.AG] 30 Nov 2026) を縦書きで印字する.
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

export function stampText(slug: string, n: number, category: string, date = new Date()): string {
  const d = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Tokyo" });
  return `davixiv:${slug}v${n}   [${category}]   ${d}`;
}

/** 印字した PDF とページ数を返す. 印字できない PDF (暗号化など) はそのまま返す. */
export async function stampPdf(bytes: Uint8Array, text: string): Promise<{ bytes: Uint8Array; pages: number | null; stamped: boolean }> {
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const page = doc.getPage(0);
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const box = page.getMediaBox();
    const size = 15;
    const width = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: box.x + 30,
      y: box.y + box.height / 2 - width / 2,
      size,
      font,
      color: rgb(0.5, 0.5, 0.5),
      rotate: degrees(90),
    });
    return { bytes: await doc.save(), pages: doc.getPageCount(), stamped: true };
  } catch {
    try {
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      return { bytes, pages: doc.getPageCount(), stamped: false };
    } catch {
      return { bytes, pages: null, stamped: false };
    }
  }
}
