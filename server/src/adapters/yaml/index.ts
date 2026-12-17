/**
 * yaml adapter — parses YAML with source lines (workflow safety check, manifest codec).
 *
 * Built on the `yaml` package. Parsing never executes anything and never
 * resolves custom tags; anchors/aliases are expanded by `toJS` with the
 * library's default alias-count guard.
 */
import { LineCounter, parseDocument, isMap, isSeq, isScalar, isPair, stringify } from 'yaml';
import type { Node } from 'yaml';

export type YamlPath = ReadonlyArray<string | number>;

export type YamlParseResult =
  | { ok: false; line: number; message: string }
  | {
      ok: true;
      value: unknown;
      /** 1-based line of the node at `path` (a key, a sequence item or a scalar); undefined if absent. */
      lineOf(path: YamlPath): number | undefined;
    };

export interface YamlCodec {
  parseWithLines(text: string): YamlParseResult;
  stringify(value: unknown): string;
}

export function createYamlCodec(): YamlCodec {
  return {
    parseWithLines(text: string): YamlParseResult {
      const lineCounter = new LineCounter();
      const doc = parseDocument(text, { lineCounter });
      const err = doc.errors[0];
      if (err) {
        const line = err.linePos?.[0]?.line ?? 1;
        // Keep the first line of the library message only (it appends a source excerpt).
        const message = err.message.split('\n')[0] ?? 'Invalid YAML';
        return { ok: false, line, message };
      }
      const lineAt = (node: Node | null | undefined): number | undefined => {
        const offset = node?.range?.[0];
        return offset === undefined ? undefined : lineCounter.linePos(offset).line;
      };
      return {
        ok: true,
        value: doc.toJS() as unknown,
        lineOf(path: YamlPath): number | undefined {
          let node: unknown = doc.contents;
          let keyNode: Node | null | undefined;
          for (const seg of path) {
            keyNode = undefined;
            if (isMap(node)) {
              const pair = node.items.find(
                (p) => isScalar(p.key) && String(p.key.value) === String(seg),
              );
              if (!pair) return undefined;
              keyNode = isScalar(pair.key) ? pair.key : undefined;
              node = pair.value;
            } else if (isSeq(node)) {
              const idx =
                typeof seg === 'number'
                  ? seg
                  : node.items.findIndex((i) => isScalar(i) && String(i.value) === seg);
              const item: unknown = node.items[idx];
              if (idx < 0 || item === undefined) return undefined;
              node = item;
              keyNode = isScalar(item) ? item : undefined;
            } else if (isScalar(node) && String(node.value) === String(seg)) {
              keyNode = node;
            } else {
              return undefined;
            }
          }
          if (isPair(node)) return undefined;
          return lineAt(keyNode ?? (node as Node | null | undefined));
        },
      };
    },
    stringify(value: unknown): string {
      return stringify(value);
    },
  };
}
