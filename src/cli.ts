import { main } from './main.js';

Promise.resolve()
  .then(() => main(process.argv.slice(2)))
  .then((code) => {
    process.exitCode = code;
  })
  .catch(() => {
    process.exitCode = process.argv[2] === 'hook' ? 0 : 1;
  });
