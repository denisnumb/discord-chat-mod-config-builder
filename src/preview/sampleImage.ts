import screenshot from '../assets/sample-screenshot.jpg';

/** Built-in picture used as {image_url} in previews (a Minecraft screenshot bundled with the site). */
export const BUILTIN_IMAGE: string = screenshot;

/** The URL previews use: always the built-in picture (the sample URL is no longer editable). */
export const resolveSampleImage = (_url?: string): string => BUILTIN_IMAGE;
