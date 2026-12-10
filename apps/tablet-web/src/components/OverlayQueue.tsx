import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  ShieldAlert,
  Terminal,
  X,
} from "lucide-react";
import { GlassButton, GlassPill, GlassSurface } from "../design-system";
import { useApp } from "../state/AppContext";
import { DiffViewer } from "./DiffViewer";
import { generateRequestId, LuoDeskApiError } from "../services/api";
import type { ApprovalRequestItem, RiskLevel } from "../protocol/types";

function riskMeta(level: RiskLevel): {
  label: string;
  tone: "neutral" | "accent" | "warning" | "danger";
  requireConfirm: boolean;
} {
  switch (level) {
    case "critical":
      return { label: "严重高危 · CRITICAL", tone: "danger", requireConfirm: true };
    case "high":
      return { label: "高风险 · HIGH", tone: "danger", requireConfirm: true };
    case "medium":
      return { label: "中等风险 · MEDIUM", tone: "warning", requireConfirm: false };
    case "low":
      return { label: "低风险 · LOW", tone: "accent", requireConfirm: false };
  }
}

export interface ApprovalOverlayProps {
  approvals: ApprovalRequestItem[];
  onResolve: (
    approvalId: string,
    payload: {
      agentId: string;
      sessionId: string;
      requestId: string;
      decision: "approve" | "deny";
      selectedChoiceId?: string;
      note?: string;
      idempotencyKey: string;
    },
  ) => Promise<void>;
  onInspectSession?: (agentId: string, sessionId: string) => void;
}

/**
 * High-contrast Liquid Glass Approval Overlay Queue.
 * Never blurs or obscures commands, file paths, diffs, or risk badges.
 */
export const ApprovalOverlayQueue: React.FC<ApprovalOverlayProps> = ({
  approvals,
  onResolve,
  onInspectSession,
}) => {
  const pending = useMemo(
    () => approvals.filter((item) => item.status === "pending"),
    [approvals],
  );
  const [index, setIndex] = useState(0);
  const [submitting, setSubmitting] = useState<"approve" | "deny" | null>(null);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | undefined>(undefined);
  const [highRiskConfirmed, setHighRiskConfirmed] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Maintain a stable idempotencyKey per approvalId + decision so retries are safely idempotent.
  const idempotencyMapRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (index >= pending.length) {
      setIndex(Math.max(0, pending.length - 1));
    }
  }, [pending.length, index]);

  const current = pending[index];

  useEffect(() => {
    setSelectedChoiceId(current?.choices?.[0]?.id);
    setHighRiskConfirmed(false);
    setSubmitError(null);
  }, [current?.id]);

  if (!current) {
    return null;
  }

  const rMeta = riskMeta(current.riskLevel);

  const getIdempotencyKey = (approvalId: string, decision: "approve" | "deny") => {
    const mapKey = `${approvalId}:${decision}`;
    let key = idempotencyMapRef.current.get(mapKey);
    if (!key) {
      key = generateRequestId();
      idempotencyMapRef.current.set(mapKey, key);
    }
    return key;
  };

  const handleDecision = async (decision: "approve" | "deny") => {
    if (decision === "approve" && rMeta.requireConfirm && !highRiskConfirmed) {
      setSubmitError("高风险操作需先勾选安全确认项，再点击批准。");
      return;
    }
    setSubmitting(decision);
    setSubmitError(null);
    try {
      await onResolve(current.id, {
        agentId: current.agentId,
        sessionId: current.sessionId,
        requestId: current.requestId,
        decision,
        selectedChoiceId: decision === "approve" ? selectedChoiceId : undefined,
        idempotencyKey: getIdempotencyKey(current.id, decision),
      });
    } catch (err) {
      setSubmitError(
        err instanceof LuoDeskApiError
          ? `${err.code}: ${err.message}`
          : err instanceof Error
            ? err.message
            : "提交审批失败，请重试",
      );
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div
      className="approval-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="approval-modal-title"
    >
      <motion.div
        className="approval-overlay-shell"
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ type: "spring", stiffness: 360, damping: 30 }}
      >
        <GlassSurface
          elevation="modal"
          highContrast
          refraction={false}
          rounded="xl"
          tone={rMeta.tone === "danger" ? "danger" : rMeta.tone === "warning" ? "warning" : "accent"}
          className="approval-card"
        >
          <div className="approval-header">
            <div className="approval-header-meta">
              <GlassPill tone={rMeta.tone}>
                {rMeta.tone === "danger" ? <ShieldAlert size={14} /> : <AlertTriangle size={14} />}
                <span>{rMeta.label}</span>
              </GlassPill>
              <GlassPill tone="neutral">
                <span>Agent: {current.agentId}</span>
              </GlassPill>
              <GlassPill tone="neutral">
                <span>会话: {current.sessionId}</span>
              </GlassPill>
            </div>

            {pending.length > 1 && (
              <div className="approval-queue-pager" aria-label="审批队列切换">
                <GlassButton
                  size="sm"
                  variant="ghost"
                  onClick={() => setIndex((i) => (i - 1 + pending.length) % pending.length)}
                  aria-label="上一条审批"
                >
                  <ChevronLeft size={15} />
                </GlassButton>
                <span className="approval-queue-count">
                  {index + 1} / {pending.length}
                </span>
                <GlassButton
                  size="sm"
                  variant="ghost"
                  onClick={() => setIndex((i) => (i + 1) % pending.length)}
                  aria-label="下一条审批"
                >
                  <ChevronRight size={15} />
                </GlassButton>
              </div>
            )}
          </div>

          <div className="approval-body">
            <h2 id="approval-modal-title" className="approval-title">
              {current.title}
            </h2>
            <p className="approval-desc">{current.description}</p>

            {current.command && (
              <div className="approval-section">
                <div className="approval-section-label">
                  <Terminal size={14} />
                  <span>待执行命令</span>
                </div>
                <pre className="approval-command-box">
                  <code>{current.command}</code>
                </pre>
              </div>
            )}

            {current.filePaths.length > 0 && (
              <div className="approval-section">
                <div className="approval-section-label">
                  <FileCode2 size={14} />
                  <span>涉及文件路径 ({current.filePaths.length})</span>
                </div>
                <ul className="approval-file-list">
                  {current.filePaths.map((fp) => (
                    <li key={fp}>
                      <code>{fp}</code>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {current.diffPreview && (
              <div className="approval-section">
                <div className="approval-section-label">
                  <span>变更预览（Unified Diff）</span>
                </div>
                <DiffViewer unifiedDiff={current.diffPreview} maxHeight={210} />
              </div>
            )}

            {current.choices && current.choices.length > 0 && (
              <div className="approval-section">
                <div className="approval-section-label">
                  <span>选择授权选项</span>
                </div>
                <div className="approval-choices">
                  {current.choices.map((choice) => (
                    <button
                      key={choice.id}
                      type="button"
                      className={`approval-choice-btn ${selectedChoiceId === choice.id ? "is-selected" : ""}`}
                      onClick={() => setSelectedChoiceId(choice.id)}
                    >
                      <strong>{choice.label}</strong>
                      {choice.description && <span>{choice.description}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {rMeta.requireConfirm && (
              <label className="approval-high-risk-check">
                <input
                  type="checkbox"
                  checked={highRiskConfirmed}
                  onChange={(e) => {
                    setHighRiskConfirmed(e.target.checked);
                    if (e.target.checked) setSubmitError(null);
                  }}
                />
                <span>我已核对上述高风险命令与涉及文件，确认允许本次操作执行</span>
              </label>
            )}

            {submitError && <div className="approval-error-banner">{submitError}</div>}
          </div>

          <div className="approval-footer">
            <div className="approval-footer-left">
              {onInspectSession && (
                <GlassButton
                  variant="ghost"
                  size="sm"
                  onClick={() => onInspectSession(current.agentId, current.sessionId)}
                >
                  查看会话上下文
                </GlassButton>
              )}
              <span className="approval-req-id">Request #{current.requestId}</span>
            </div>

            <div className="approval-footer-actions">
              <GlassButton
                variant="danger"
                size="lg"
                disabled={submitting !== null}
                onClick={() => void handleDecision("deny")}
              >
                {submitting === "deny" ? "正在拒绝…" : "拒绝操作"}
              </GlassButton>
              <GlassButton
                variant="success"
                size="lg"
                disabled={submitting !== null || (rMeta.requireConfirm && !highRiskConfirmed)}
                onClick={() => void handleDecision("approve")}
              >
                {submitting === "approve" ? "正在提交…" : "批准执行"}
              </GlassButton>
            </div>
          </div>
        </GlassSurface>
      </motion.div>
    </div>
  );
};

export const OverlayQueue: React.FC = () => {
  const {
    snapshot,
    completionNotices,
    dismissCompletionNotice,
    resolveApproval,
    openSessionInWorkbench,
    toastError,
    clearToastError,
  } = useApp();

  return (
    <>
      {/* Top Completion Toast Capsules (AgentCompleted) */}
      <div className="completion-toast-stack" aria-live="polite">
        <AnimatePresence>
          {completionNotices.map((notice) => (
            <motion.div
              key={notice.id}
              initial={{ opacity: 0, y: -24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -18, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
            >
              <GlassSurface elevation="floating" tone="success" rounded="xl" className="completion-toast">
                <div className="completion-toast-body">
                  <div className="completion-toast-head">
                    <CheckCircle2 size={16} className="completion-toast-icon" />
                    <strong>{notice.agentId} 任务已完成</strong>
                    {notice.changedFiles.length > 0 && (
                      <GlassPill tone="accent">{notice.changedFiles.length} 个改动文件</GlassPill>
                    )}
                  </div>
                  <p className="completion-toast-summary">{notice.summary}</p>
                  <div className="completion-toast-actions">
                    <GlassButton
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        openSessionInWorkbench(notice.agentId, notice.sessionId);
                        dismissCompletionNotice(notice.id);
                      }}
                    >
                      跳入工作台查看
                    </GlassButton>
                    <GlassButton
                      size="icon"
                      variant="ghost"
                      aria-label="关闭通知"
                      onClick={() => dismissCompletionNotice(notice.id)}
                    >
                      <X size={14} />
                    </GlassButton>
                  </div>
                </div>
              </GlassSurface>
            </motion.div>
          ))}
        </AnimatePresence>

        {toastError && (
          <GlassSurface elevation="floating" tone="danger" rounded="lg" className="error-toast">
            <div className="error-toast-inner">
              <AlertTriangle size={15} />
              <span>{toastError}</span>
              <GlassButton size="icon" variant="ghost" onClick={clearToastError} aria-label="关闭错误提示">
                <X size={14} />
              </GlassButton>
            </div>
          </GlassSurface>
        )}
      </div>

      {/* High-Contrast Approval Queue Overlay */}
      <AnimatePresence>
        {snapshot.pendingApprovals.some((a) => a.status === "pending") && (
          <ApprovalOverlayQueue
            approvals={snapshot.pendingApprovals}
            onResolve={resolveApproval}
            onInspectSession={openSessionInWorkbench}
          />
        )}
      </AnimatePresence>
    </>
  );
};
