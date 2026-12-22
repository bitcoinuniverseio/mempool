/**
 * Decodes and shrinks artwork in a process of its own. Inscriptions are
 * untrusted files, so a decoder that crashes or stalls ends this process and
 * never the gateway. `sharp` is loaded from the path the gateway passes in.
 */
import { createRequire } from 'node:module';

const sharp = createRequire(import.meta.url)(process.env.UNIVERSE_GATEWAY_SHARP);
sharp.cache(false);
sharp.concurrency(1);

process.on('message', async ({ id, body, width }) => {
  try {
    // The first frame stands for an animation; small art is never enlarged.
    const out = await sharp(Buffer.from(body), { limitInputPixels: 64_000_000, failOn: 'none' })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80, effort: 3 })
      .toBuffer();
    process.send({ id, body: out });
  } catch (error) {
    process.send({ id, error: String(error?.message || error).slice(0, 200) });
  }
});
process.on('disconnect', () => process.exit(0));
process.send({ ready: true });
