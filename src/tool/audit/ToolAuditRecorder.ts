import type { PermissionDecision, PermissionDecisionReason, PermissionMode } from "../../permission/index.js";
import type { EastYunDeskToolErrorCode } from "../protocol/errors.js";

export type EastYunDeskPermissionAuditRecord = {
  type: "permission";
  sessionId: string;
  turnId: string;
  toolCallId: string;
  toolName: string;
  mode: PermissionMode;
  decision: PermissionDecision["type"];
  review?: import("../../permission/review/ApprovalReviewer.js").ReviewRecord;
  reason: PermissionDecisionReason;
  createdAt: string;
};

export type EastYunDeskToolAuditRecord = {
  type: "tool";
  sessionId: string;
  turnId: string;
  toolCallId: string;
  toolName: string;
  status: "success" | "error";
  errorCode?: EastYunDeskToolErrorCode;
  startedAt: string;
  completedAt: string;
  durationMs: number;
};

export type EastYunDeskToolAuditRecorder = {
  recordPermission(record: EastYunDeskPermissionAuditRecord): void | Promise<void>;
  recordTool(record: EastYunDeskToolAuditRecord): void | Promise<void>;
};
