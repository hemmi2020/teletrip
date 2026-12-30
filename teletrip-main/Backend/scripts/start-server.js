const path = require('path');
const { spawn } = require('child_process');
const { getContainerMemoryInfo } = require('../utils/memoryLimit.util');

const { limitMb, recommendedHeapMb, defaultMaxHotels, source } = getContainerMemoryInfo();
const serverEntry = path.resolve(__dirname, '../server.js');

console.log(
  `[Boot] Detected RAM limit: ${limitMb} MB (${source}) -> launching server with --max-old-space-size=${recommendedHeapMb} (defaultMaxHotels=${defaultMaxHotels})`
);

const child = spawn(
  process.execPath,
  [`--max-old-space-size=${recommendedHeapMb}`, serverEntry],
  {
    stdio: 'inherit',
    env: process.env,
  }
);

const forwardSignal = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGTERM', () => forwardSignal('SIGTERM'));
process.on('SIGINT', () => forwardSignal('SIGINT'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
