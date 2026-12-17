import pkg from '../package.json';

/**
 * Runner version embedded in every result file. Single source of truth is
 * `agent-runner/package.json`; the studio's export reads the same field, so
 * the "version" shown in the wizard and the one in the artifact cannot drift.
 */
export const RUNNER_VERSION: string = pkg.version;
