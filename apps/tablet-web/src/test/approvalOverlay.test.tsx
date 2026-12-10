import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "../design-system";
import { ApprovalOverlayQueue } from "../components/OverlayQueue";
import type { ApprovalRequestItem } from "../protocol/types";

const MEDIUM_ITEM: ApprovalRequestItem = {
  id: "appr-med-1",
  requestId: "req-med-1",
  agentId: "codex",
  sessionId: "sess-1",
  kind: "command_execution",
  title: "运行单元测试",
  description: "验证审批逻辑",
  command: "cargo test -p luodesk-core",
  filePaths: ["crates/luodesk-core/src/approval.rs"],
  diffPreview: "+pub fn verify() {}",
  riskLevel: "medium",
  status: "pending",
  createdAtMs: 1000,
};

const HIGH_ITEM: ApprovalRequestItem = {
  id: "appr-high-2",
  requestId: "req-high-2",
  agentId: "codex",
  sessionId: "sess-2",
  kind: "permission_escalation",
  title: "删除旧缓存目录",
  description: "不可逆清理操作",
  command: "rm -rf target/tmp",
  filePaths: ["target/tmp"],
  riskLevel: "high",
  status: "pending",
  createdAtMs: 2000,
};

describe("ApprovalOverlayQueue safety, high-contrast display & idempotency", () => {
  it("renders high-contrast security details, queues multiple items, and submits stable idempotencyKey", async () => {
    const onResolve = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient network error"))
      .mockResolvedValueOnce(undefined);

    const { container } = render(
      <ThemeProvider>
        <ApprovalOverlayQueue approvals={[MEDIUM_ITEM, HIGH_ITEM]} onResolve={onResolve} />
      </ThemeProvider>,
    );

    // High-contrast surface class must be enforced
    expect(container.querySelector(".lg-high-contrast")).not.toBeNull();
    expect(screen.getByText("cargo test -p luodesk-core")).toBeInTheDocument();
    expect(screen.getByText("crates/luodesk-core/src/approval.rs")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();

    // First approve attempt fails -> retry uses identical idempotencyKey
    const approveBtn = screen.getByRole("button", { name: "批准执行" });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(screen.getByText(/transient network error/)).toBeInTheDocument();
    });

    fireEvent.click(approveBtn);
    await waitFor(() => {
      expect(onResolve).toHaveBeenCalledTimes(2);
    });

    const firstPayload = onResolve.mock.calls[0]?.[1];
    const secondPayload = onResolve.mock.calls[1]?.[1];
    expect(firstPayload.agentId).toBe("codex");
    expect(firstPayload.sessionId).toBe("sess-1");
    expect(firstPayload.requestId).toBe("req-med-1");
    expect(firstPayload.idempotencyKey).toBeTruthy();
    expect(secondPayload.idempotencyKey).toBe(firstPayload.idempotencyKey);

    // Switch to high-risk item #2 -> approve button is locked until explicit checkbox confirmation
    fireEvent.click(screen.getByRole("button", { name: "下一条审批" }));
    expect(screen.getByText("rm -rf target/tmp")).toBeInTheDocument();
    const highApprove = screen.getByRole("button", { name: "批准执行" });
    expect(highApprove).toBeDisabled();

    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(highApprove).not.toBeDisabled();
  });
});
