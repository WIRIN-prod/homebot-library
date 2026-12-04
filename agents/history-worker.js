// Reading a long Claude transcript takes seconds and a lot of memory: off the main thread, so replies
// in other chats keep streaming, and the memory is given back when the thread ends.
import { parentPort, Worker, isMainThread, workerData } from 'node:worker_threads';
import { claudeProvider } from './claude.js';

if (!isMainThread) parentPort.postMessage(await claudeProvider().history(workerData));

export const readHistory = (id) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL(import.meta.url), { workerData: id });
  worker.once('message', resolve);
  worker.once('error', reject);
  worker.once('exit', (code) => reject(new Error(`Reading the chat stopped (${code}).`))); // ignored once resolved
});
