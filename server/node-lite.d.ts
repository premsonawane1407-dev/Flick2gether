declare module 'node:crypto' {
  export function createHash(algorithm: string): {
    update(value: string): { digest(encoding: 'hex'): string };
    digest(encoding: 'hex'): string;
  };
  export function randomBytes(size: number): Uint8Array & { toString(encoding: 'base64url'): string };
  export function randomUUID(): string;
  export function timingSafeEqual(left: Uint8Array, right: Uint8Array): boolean;
}

declare module 'node:fs/promises' {
  export function mkdir(path: string, options: { recursive: true }): Promise<void>;
  export function readFile(path: string, encoding: 'utf8'): Promise<string>;
  export function writeFile(path: string, data: string, encoding: 'utf8'): Promise<void>;
}

declare module 'node:path' {
  export function dirname(path: string): string;
  export function resolve(path: string): string;
}
