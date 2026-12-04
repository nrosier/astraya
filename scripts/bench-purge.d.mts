import type { DatabaseSync } from 'node:sqlite';

export interface PlannedRow {
  entity: string;
  entityId: string;
  field: string;
  value: unknown;
  mine: boolean;
}
export interface BenchTarget {
  entity: string;
  entityId: string;
  markerHlc: string;
}
export interface BenchRun {
  ms: number;
  decrypted: number;
  removed: number;
  before: number;
  after: number;
  expectedRemoved: number;
}
export declare function planLog(rows: number, targetRows?: number, otherPeople?: number): PlannedRow[];
export declare function seedLog(
  db: DatabaseSync,
  userId: string,
  key: Buffer,
  plan: readonly PlannedRow[],
): BenchTarget[];
export declare function runOnce(rows: number, targetRows: number): BenchRun;
