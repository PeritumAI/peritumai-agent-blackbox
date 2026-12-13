export interface Io {
  stdout: { write(chunk: string): void };
  stderr: { write(chunk: string): void };
  env: NodeJS.ProcessEnv;
  cwd: string;
  isTTY: boolean;
  columns: number;
  /** Hook stdin. Tests pass a fake. The bin reads the process pipe. */
  readStdin?: () => Promise<string>;
}
