export declare const PLACEHOLDER: string;
export declare const SEVERITY_THRESHOLD: number;

export interface GateReport {
  path: string;
  text: string | undefined;
}

export interface GateFinding {
  ruleId: string;
  location: string;
  kind: string;
  report: string;
}

export interface GateResult {
  code: 0 | 1 | 2 | 3;
  lines: string[];
  findings: GateFinding[];
}

export declare function evaluate(reports: GateReport[], baseline: unknown, today: string): GateResult;
