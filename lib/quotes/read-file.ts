import 'server-only';
import type Anthropic from '@anthropic-ai/sdk';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const ACCEPTED = {
  'application/pdf': 'PDF',
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
  'message/rfc822': 'email',
  'text/plain': 'text',
  'text/csv': 'text',
} as const;

const EXT: Record<string, keyof typeof ACCEPTED> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  eml: 'message/rfc822',
  txt: 'text/plain',
  csv: 'text/csv',
};

/** Work out the type from the name when the browser doesn't say (common for .eml and .docx). */
export function detectType(fileName: string, browserType: string): keyof typeof ACCEPTED | null {
  if (browserType in ACCEPTED) return browserType as keyof typeof ACCEPTED;
  return EXT[fileName.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}

/** Plain text from an .eml: subject, from, date and the text body (quoted-printable decoded). */
function emailToText(raw: string): string {
  const [head = '', ...rest] = raw.split(/\r?\n\r?\n/);
  const header = (name: string) => head.match(new RegExp(`^${name}:\\s*(.+)$`, 'im'))?.[1]?.trim() ?? '';
  let body = rest.join('\n\n');
  const textPart = body.match(/Content-Type:\s*text\/plain[\s\S]*?\r?\n\r?\n([\s\S]*?)(\r?\n--|$)/i);
  if (textPart?.[1]) body = textPart[1];
  body = body.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  return `Subject: ${header('Subject')}\nFrom: ${header('From')}\nDate: ${header('Date')}\n\n${body}`.slice(0, 200_000);
}

/** Convert an upload into Claude content blocks. PDFs and images go natively; others as text. */
export async function toContentBlocks(bytes: Buffer, type: keyof typeof ACCEPTED, fileName: string): Promise<Anthropic.Beta.BetaContentBlockParam[]> {
  if (type === 'application/pdf') {
    return [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: bytes.toString('base64') }, title: fileName }];
  }
  if (type.startsWith('image/')) {
    return [{ type: 'image', source: { type: 'base64', media_type: type as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif', data: bytes.toString('base64') } }];
  }
  let text: string;
  if (type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const mammoth = await import('mammoth');
    text = (await mammoth.extractRawText({ buffer: bytes })).value;
  } else if (type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    text = wb.worksheets
      .map((ws) => {
        const rows: string[] = [];
        ws.eachRow((row) => rows.push((row.values as unknown[]).slice(1).map((v) => (v && typeof v === 'object' && 'result' in v ? String((v as { result: unknown }).result) : String(v ?? ''))).join('\t')));
        return `# Sheet: ${ws.name}\n${rows.join('\n')}`;
      })
      .join('\n\n');
  } else if (type === 'message/rfc822') {
    text = emailToText(bytes.toString('utf8'));
  } else {
    text = bytes.toString('utf8');
  }
  return [{ type: 'document', source: { type: 'text', media_type: 'text/plain', data: text.slice(0, 400_000) }, title: fileName }];
}
