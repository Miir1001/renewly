/**
 * Writes an export to a real file and hands it to the system share sheet
 * (Save to Files, Mail, Drive…). On web the browser downloads it instead.
 */
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export type ShareResult = { ok: true } | { ok: false; message: string };

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const failed = (e: unknown): ShareResult => ({ ok: false, message: e instanceof Error ? e.message : String(e) });

/** A text file (CSV or JSON). */
export async function shareTextFile(name: string, content: string, mimeType: string, uti?: string): Promise<ShareResult> {
  try {
    if (Platform.OS === 'web') {
      download(name, new Blob([content], { type: `${mimeType};charset=utf-8` }));
      return { ok: true };
    }
    const file = new File(Paths.cache, name);
    if (file.exists) file.delete();
    file.create();
    file.write(content);
    if (!(await Sharing.isAvailableAsync())) return { ok: false, message: 'Sharing isn’t available on this device.' };
    await Sharing.shareAsync(file.uri, { mimeType, UTI: uti, dialogTitle: name });
    return { ok: true };
  } catch (e) {
    return failed(e);
  }
}

/** A PDF rendered from HTML. On web the print dialog opens, where "Save as PDF" is offered. */
export async function sharePDF(name: string, html: string): Promise<ShareResult> {
  try {
    if (Platform.OS === 'web') {
      await Print.printAsync({ html });
      return { ok: true };
    }
    const { uri } = await Print.printToFileAsync({ html });
    // Give the file a readable name instead of the random one Print uses.
    const named = new File(Paths.cache, name);
    if (named.exists) named.delete();
    new File(uri).move(named);
    if (!(await Sharing.isAvailableAsync())) return { ok: false, message: 'Sharing isn’t available on this device.' };
    await Sharing.shareAsync(named.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
    return { ok: true };
  } catch (e) {
    return failed(e);
  }
}
