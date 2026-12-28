declare module "zzfx" {
  export function zzfx(...parameters: Array<number | undefined>): AudioBufferSourceNode | undefined;
  export function zzfxG(...parameters: Array<number | undefined>): number[];
  export function zzfxP(...samples: number[][]): AudioBufferSourceNode | undefined;
}
