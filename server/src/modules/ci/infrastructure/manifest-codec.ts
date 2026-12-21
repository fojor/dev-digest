import { AgentManifest, CiResultArtifact } from '@devdigest/shared';
import type { ManifestCodec, ResultParser, YamlCodec } from '../domain/ports.js';
import type { CiResult } from '../domain/types.js';

/**
 * Renders the manifest through the runner's own schema (`AgentManifest`), so the
 * studio can only write what the runner accepts (NFR11).
 */
export function createManifestCodec(yaml: Pick<YamlCodec, 'stringify'>): ManifestCodec {
  return {
    render(input) {
      return yaml.stringify(AgentManifest.parse(input));
    },
  };
}

/** Parses the untrusted result file text against the strict v1 schema (UT3). */
export function createResultParser(): ResultParser {
  return {
    parse(text): CiResult | null {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return null;
      }
      const parsed = CiResultArtifact.safeParse(json);
      return parsed.success ? parsed.data : null;
    },
  };
}
