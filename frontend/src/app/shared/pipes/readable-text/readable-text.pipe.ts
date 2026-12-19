import { Pipe, PipeTransform } from '@angular/core';
import { Hex2asciiPipe } from '@app/shared/pipes/hex2ascii/hex2ascii.pipe';

const PLAIN = /[\x20-\x7E]/g;
const TOKEN = /^[A-Za-z0-9/._:-]{4,}$/;

/**
 * The readable part of script data. Text that is almost all plain characters
 * (a message) is kept whole. Otherwise only clean word-like tokens survive,
 * such as a pool tag ("/F2Pool/") or a protocol marker ("RSKBLOCK:"); binary
 * bytes, which decode to noise like "{.=6 x# r8", are dropped. Returns ''
 * when nothing readable is left, so the caller can hide the badge.
 */
export function readableText(decoded: string): string {
  const text = (decoded || '').trim();
  if (!text) { return ''; }
  if (text.length >= 4 && (text.match(PLAIN) || []).length / text.length >= 0.9 && /[A-Za-z]{3,}/.test(text)) {
    return text.replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();
  }
  return text.split(/[^\x21-\x7E]+/)
    .filter(token => TOKEN.test(token) && (token.match(/[A-Za-z]/g) || []).length >= 3)
    .join(' ');
}

@Pipe({
  name: 'readableText',
  standalone: false,
})
export class ReadableTextPipe implements PipeTransform {
  private readonly hex2ascii = new Hex2asciiPipe();

  transform(hex: string): string {
    return readableText(this.hex2ascii.transform(hex || ''));
  }
}
