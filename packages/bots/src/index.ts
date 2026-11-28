import { engineName } from '@felt/engine';

export const botsName = '@felt/bots';
export const botsDependsOn: string = engineName;
export * from './view';
export * from './preflop';
export { tableFeatures, postflopFeatures } from './features';
export type { Bucket, Features, PostflopFeatures } from './features';
export * from './decide';
export * from './hint';
