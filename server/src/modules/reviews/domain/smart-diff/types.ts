import type { SmartDiffRole } from '@devdigest/shared';

export interface SmartDiffInputFile {
  path: string;
  additions: number;
  deletions: number;
}

export interface SmartDiffFileView {
  path: string;
  additions: number;
  deletions: number;
  findingLines: number[];
}

export interface SmartDiffView {
  groups: { role: SmartDiffRole; files: SmartDiffFileView[] }[];
  split: {
    tooBig: boolean;
    totalLines: number;
    proposedSplits: { name: string; files: string[] }[];
  };
}
