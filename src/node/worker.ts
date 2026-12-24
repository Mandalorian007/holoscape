import { parentPort, workerData } from 'node:worker_threads';
import { addRepo, type AddOptions } from './library.ts';

/** Brings one repo of the library up to date in a thread of its own, since that keeps a processor busy for a while. */
const { repo, options } = workerData as { repo: string; options: AddOptions };
const { about, named } = await addRepo(repo, { ...options, say: (words) => parentPort!.postMessage({ words }) });
parentPort!.postMessage({ done: { about, ...(named?.trouble && { trouble: named.trouble.message }) } });
