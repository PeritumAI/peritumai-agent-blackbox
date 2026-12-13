export interface Io {
  stdout: { write(chunk: string): void };
  stderr: { write(chunk: string): void };
  env: NodeJS.ProcessEnv;
  cwd: string;
  isTTY: boolean;
  columns: number;
}
