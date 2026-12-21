import { describe, expect, it } from 'vitest';
import { cropToSubject } from './art-crop';

describe('cropToSubject', () => {
  it('leaves missing, data and oversized images alone', () => {
    expect(cropToSubject(null)).toBeNull();
    expect(cropToSubject({ src: 'data:image/png;base64,AAAA', naturalWidth: 32, naturalHeight: 32 } as HTMLImageElement)).toBeNull();
    expect(cropToSubject({ src: '/a.png', naturalWidth: 2000, naturalHeight: 2000 } as HTMLImageElement)).toBeNull();
    expect(cropToSubject({ src: '/a.png', naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement)).toBeNull();
  });
});
