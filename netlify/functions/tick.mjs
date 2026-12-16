import {tick} from './api.mjs';

export default async () => {
  await tick();
};

export const config = { schedule: '*/5 * * * *' };
