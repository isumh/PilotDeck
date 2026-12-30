import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch } from "../../../../../../utils/api";
import { isVisibleImChannel } from "../channelCatalog";
import type { GatewayStatus } from "../types";
import { useGatewayStatus } from "./useGatewayStatus";

vi.mock("../../../../../../utils/api", () => ({
  authenticatedFetch: vi.fn(),
}));

const mockedFetch = vi.mocked(authenticatedFetch);

function gatewayStatus(
  runtime: GatewayStatus["weixin"]["runtime"],
): GatewayStatus {
  return {
    feishu: {
      enabled: false,
      appId: "",
      hasSecret: false,
      connectionMode: "stream",
      domainName: "feishu",
    },
    weixin: {
      enabled: true,
      hasCredentials: runtime?.state === "connected",
      accountId: runtime?.state === "connected" ? "wx-account" : null,
      runtime,
    },
    wecom: {
      enabled: false,
      botId: "",
      hasSecret: false,
      websocketUrl: "",
      dmPolicy: "open",
      groupPolicy: "disabled",
      allowFrom: [],
      groupAllowFrom: [],
    },
  };
}

async function flushAsyncEffects() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("useGatewayStatus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("exposes only WeCom in the IM channel whitelist", () => {
    expect(isVisibleImChannel("wecom")).toBe(true);
    for (const hidden of ["feishu", "weixin", "slack", "telegram"]) {
      expect(isVisibleImChannel(hidden)).toBe(false);
    }
  });

  it("does not keep polling hidden channels such as Weixin or Slack", async () => {
    mockedFetch.mockResolvedValue({
      json: async () => ({
        ...gatewayStatus({
          state: "waiting_for_login",
          qrUrl: "https://example.test/qr",
        }),
        slack: {
          enabled: true,
          hasBotToken: true,
          hasAppToken: true,
          botTokenHint: "xoxb-***",
          runtime: { state: "starting" },
        },
        telegram: {
          enabled: true,
          hasToken: true,
          tokenHint: "123:***",
          runtime: { state: "starting" },
        },
      }),
    } as Response);

    const { result } = renderHook(() => useGatewayStatus());
    expect(result.current.loading).toBe(true);
    await act(flushAsyncEffects);

    expect(result.current.loading).toBe(false);
    expect(result.current.status?.weixin.runtime?.state).toBe(
      "waiting_for_login",
    );
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000);
    });

    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });
});
