import { main } from './main.js';

function onEpipe(error: NodeJS.ErrnoException): void {
  if (error.code === 'EPIPE') process.exit(0);
}

process.stdout.on('error', onEpipe);
process.stderr.on('error', onEpipe);

Promise.resolve()
  .then(() => main(process.argv.slice(2)))
  .then((code) => {
    process.exitCode = code;
  })
  .catch(() => {
    process.exitCode = process.argv[2] === 'hook' ? 0 : 1;
  });
