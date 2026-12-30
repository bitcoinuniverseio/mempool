/**
 * How every check starts Chromium.
 *
 * The Lens and the block pictures are drawn with WebGL, and the build hosts
 * have no graphics card. `--enable-unsafe-swiftshader` allows WebGL to be
 * emulated for the pages that use it.
 *
 * Do not add `--use-gl=angle --use-angle=swiftshader`. Those send the whole
 * page through the emulated card, text and boxes included. Measured on 30
 * December 2026, in processor seconds: four desktop screenshots 134 against 43,
 * three routes of the phone check 265 against 73. Every check reported the same
 * problems, and the pictures differ only where an animation was caught mid-way.
 */
export const CHROMIUM_ARGS = ['--enable-unsafe-swiftshader'];
