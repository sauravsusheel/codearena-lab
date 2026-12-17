import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface ParsedDocumentResult {
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  extractedText: string;
  base64Content?: string;
}

const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
};

/**
 * Extracts readable UTF-8 text from .pdf, .docx, .md, or .txt files in the browser.
 */
export async function extractDocumentText(file: File, includeBase64 = false): Promise<ParsedDocumentResult> {
  const fileName = file.name || 'document';
  const ext = fileName.split('.').pop()?.toLowerCase() || 'txt';
  const buffer = await file.arrayBuffer();
  let extractedText = '';

  if (ext === 'pdf') {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const pageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = (content.items || [])
        .map((item: any) => (typeof item?.str === 'string' ? item.str : ''))
        .filter(Boolean);
      if (strings.length > 0) {
        pageTexts.push(strings.join(' '));
      }
    }
    extractedText = pageTexts.join('\n\n').trim();
  } else if (ext === 'docx') {
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    extractedText = String(result.value || '').trim();
  } else {
    extractedText = new TextDecoder('utf-8').decode(buffer).trim();
  }

  return {
    fileName,
    fileType: ext,
    fileSizeBytes: file.size || buffer.byteLength,
    extractedText,
    base64Content: includeBase64 ? arrayBufferToBase64(buffer) : undefined,
  };
}
