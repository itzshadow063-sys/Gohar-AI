import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/** Save and share for pictures and teacher documents, on Android and in the browser. */

function webDownload(url: string, name: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function webBlobUrl(url: string): Promise<{ blob: Blob; href: string }> {
  const blob = await (await fetch(url)).blob();
  return { blob, href: URL.createObjectURL(blob) };
}

async function downloadToCache(url: string, name: string): Promise<File> {
  const dest = new File(Paths.cache, name);
  if (dest.exists) dest.delete();
  return File.downloadFileAsync(url, dest);
}

export async function saveImage(url: string, name: string): Promise<'saved' | 'shared'> {
  if (Platform.OS === 'web') {
    const { href } = await webBlobUrl(url);
    webDownload(href, name);
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return 'saved';
  }
  const file = await downloadToCache(url, name);
  try {
    const dir = await Directory.pickDirectoryAsync();
    file.copy(dir);
    return 'saved';
  } catch {
    await Sharing.shareAsync(file.uri, { mimeType: 'image/jpeg' });
    return 'shared';
  }
}

export async function shareImage(url: string, name: string): Promise<void> {
  if (Platform.OS === 'web') {
    const { blob, href } = await webBlobUrl(url);
    const f = new globalThis.File([blob], name, { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.share && nav.canShare?.({ files: [f] })) {
      await nav.share({ files: [f], title: name });
    } else {
      webDownload(href, name);
    }
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return;
  }
  const file = await downloadToCache(url, name);
  await Sharing.shareAsync(file.uri, { mimeType: 'image/jpeg' });
}

/** Opens the print / "Save as PDF" screen for a document. */
export async function printHtml(html: string): Promise<void> {
  if (Platform.OS === 'web') {
    const w = window.open('', '_blank');
    if (!w) throw new Error('popup blocked');
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
    return;
  }
  await Print.printAsync({ html });
}

export async function shareHtmlAsPdf(html: string, name: string): Promise<void> {
  if (Platform.OS === 'web') {
    await printHtml(html); // browsers save PDFs from the print screen
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  const target = new File(Paths.cache, name.endsWith('.pdf') ? name : `${name}.pdf`);
  if (target.exists) target.delete();
  new File(uri).move(target);
  await Sharing.shareAsync(target.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
}
