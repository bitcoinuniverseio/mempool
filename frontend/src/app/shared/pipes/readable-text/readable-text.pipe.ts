import { Pipe, PipeTransform } from '@angular/core';
import { Hex2asciiPipe } from '@app/shared/pipes/hex2ascii/hex2ascii.pipe';

const RUN = /[\p{L}\p{N}\p{P}\p{S} ]{4,}/gu;

/**
 * The readable part of script data: runs of at least four letters, digits,
 * punctuation or spaces, joined by a space. Pool tags and messages survive;
 * binary bytes, which decode to noise like "{.=6 x# r8", are dropped. Returns
 * '' when nothing readable is left, so the caller can hide the badge.
 */
export function readableText(decoded: string): string {
  const runs = (decoded || '').match(RUN) || [];
  const text = runs.map(run => run.trim()).filter(run => run.length >= 4 && /[\p{L}\p{N}]{3,}/u.test(run) && (run.match(/[\p{L}\p{N} ]/gu) || []).length / run.length >= 0.6).join(' ');
  return text.length >= 4 ? text : '';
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
