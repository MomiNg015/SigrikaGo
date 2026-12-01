// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client.js";
import AuthScreen from "./AuthScreen.jsx";
import { loadAuthChallenge } from "./authChallengeApi.js";

const prewarmAuthPortraitsMock = vi.hoisted(() => vi.fn());

vi.mock("../api/client.js", () => ({ api: vi.fn() }));
vi.mock("./authChallengeApi.js", () => ({ loadAuthChallenge: vi.fn() }));
beforeEach(() => {
  loadAuthChallenge.mockReset().mockResolvedValue({ id: "proof-id", image: "data:image/png;base64,AA==", expiresAt: Date.now() + 300000 });
});
vi.mock("../app/authPortraitPrewarm.js", () => ({
  prewarmAuthPortraits: prewarmAuthPortraitsMock
}));

afterEach(() => {
  cleanup();
  api.mockReset();
  prewarmAuthPortraitsMock.mockReset();
  vi.restoreAllMocks();
});

describe("AuthScreen DOM interaction", () => {
  it("keeps a rejected captcha beside its field and refreshes the image", async () => {
    const message = "验证码错误或已失效，请重新输入";
    api.mockRejectedValueOnce(Object.assign(new Error(message), { code: "captcha_invalid", status: 400 }));
    const user = userEvent.setup();
    const { container } = render(<AuthScreen initialMode="register" onAuth={() => {}} />);
    await screen.findByRole("img", { name: /验证码/ });
    await user.type(container.querySelector("#auth-username"), "TestUser");
    await user.type(container.querySelector("#auth-password"), "password123");
    await user.type(container.querySelector("#auth-confirm-password"), "password123");
    const answer = container.querySelector("#auth-challenge-answer");
    await user.type(answer, "ABC234");
    await user.click(screen.getByRole("button", { name: "登记", exact: true }));
    await waitFor(() => expect(container.querySelector("#auth-challenge-error").textContent).toBe(message));
    expect(answer.value).toBe("");
    expect(document.activeElement).toBe(answer);
    expect(container.querySelector(".form-error")).toBeNull();
    expect(loadAuthChallenge).toHaveBeenCalledTimes(2);
    await user.type(answer, "A");
    expect(answer.hasAttribute("aria-invalid")).toBe(false);
  });

  it("keeps a duplicate username error beside its field until that username changes", async () => {
    api.mockRejectedValue(Object.assign(new Error("用户名已存在"), { status: 409 }));
    const user = userEvent.setup();
    const { container } = render(<AuthScreen initialMode="register" onAuth={() => {}} />);
    const username = document.getElementById("auth-username");
    await user.type(username, "TestUser");
    await user.type(document.getElementById("auth-password"), "password123");
    await user.type(document.getElementById("auth-confirm-password"), "password123");
    await user.type(document.getElementById("auth-challenge-answer"), "ABC234");
    await user.click(screen.getByRole("button", { name: "登记" }));

    expect(await screen.findByText("用户名已存在")).not.toBeNull();
    expect(container.querySelector(".auth-label-row #auth-username-error")?.textContent).toBe("用户名已存在");
    expect(username.getAttribute("aria-invalid")).toBe("true");
    expect(container.querySelector(".form-error")).toBeNull();
    await user.click(username);
    await user.tab();
    expect(screen.getByText("用户名已存在")).not.toBeNull();
    await user.type(document.getElementById("auth-password"), "x");
    expect(screen.getByText("用户名已存在")).not.toBeNull();
    await user.clear(username);
    await user.type(username, "NewUser");
    expect(screen.queryByText("用户名已存在")).toBeNull();
    expect(username.getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByText("最多 4 个中日韩字或 8 个半角")).not.toBeNull();
  });

  it.each(["login", "register"])("clears stale form errors when editing %s credentials", async (mode) => {
    api.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    const { container } = render(<AuthScreen initialMode={mode} onAuth={() => {}} />);
    await user.type(document.getElementById("auth-username"), "TestUser");
    await user.type(document.getElementById("auth-password"), "password123");
    if (mode === "register") {
      await user.type(document.getElementById("auth-confirm-password"), "password123");
      await user.type(document.getElementById("auth-challenge-answer"), "ABC234");
    }
    await user.click(screen.getByRole("button", { name: mode === "login" ? "START！" : "登记" }));
    expect(await screen.findByText("网络连接失败，请检查网络后重试")).not.toBeNull();
    await user.type(document.getElementById("auth-password"), "x");
    expect(container.querySelector(".form-error")).toBeNull();
  });

  it("uses label feedback for login validation too", async () => {
    const user = userEvent.setup();
    const { container } = render(<AuthScreen onAuth={() => {}} />);
    await user.click(screen.getByRole("button", { name: "START！" }));
    expect(container.querySelector(".auth-label-row #auth-username-error")?.textContent).toBe("请输入用户名");
    expect(container.querySelector(".auth-label-row #auth-password-error")?.textContent).toBe("请输入密码");
    expect(container.querySelector(".form-error")).toBeNull();
  });

  it("starts portrait prewarming without making authentication wait for it", async () => {
    prewarmAuthPortraitsMock.mockReturnValue(new Promise(() => {}));
    api.mockResolvedValue({ token: "token", user: { id: "user-1" } });
    const onAuth = vi.fn();
    const user = userEvent.setup();
    render(<AuthScreen onAuth={onAuth} />);

    expect(prewarmAuthPortraitsMock).toHaveBeenCalledTimes(1);
    await user.type(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }), "Alice_12");
    await user.type(screen.getByLabelText("\u5bc6\u7801"), "secret1");
    await user.click(screen.getByRole("button", { name: "START！" }));

    await waitFor(() => expect(onAuth).toHaveBeenCalledWith("token", { id: "user-1" }));
  });

  it("focuses the first invalid field and does not duplicate field errors at form level", async () => {
    const user = userEvent.setup();
    const { container } = render(<AuthScreen initialMode="register" onAuth={() => {}} />);

    await user.click(screen.getByRole("button", { name: "登记" }));

    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }));
    expect(screen.getByText("\u8bf7\u8f93\u5165\u7528\u6237\u540d")).not.toBeNull();
    expect(container.querySelector(".auth-label-row #auth-username-error")).not.toBeNull();
    expect(container.querySelector(".auth-label-row #auth-password-error")).not.toBeNull();
    expect(container.querySelector(".auth-label-row #auth-confirm-password-error")).not.toBeNull();
    expect(screen.queryByText("最多 4 个中日韩字或 8 个半角")).toBeNull();
    expect(screen.queryByText("8-64 位")).toBeNull();
    expect(container.querySelector(".form-error")).toBeNull();
    expect(api).not.toHaveBeenCalled();
    await user.type(screen.getByRole("textbox", { name: /用户名/ }), "星炬");
    expect(container.querySelector("#auth-username-error")).toBeNull();
    expect(screen.getByText("最多 4 个中日韩字或 8 个半角")).not.toBeNull();
  });

  it("preserves username, clears passwords on mode change, and exposes selected semantics", async () => {
    const user = userEvent.setup();
    render(<AuthScreen onAuth={() => {}} />);

    const username = screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ });
    const password = screen.getByLabelText("\u5bc6\u7801");
    await user.type(username, "Alice_12");
    await user.type(password, "secret1");
    await user.click(screen.getByRole("button", { name: "\u6ce8\u518c" }));

    expect(username.value).toBe("Alice_12");
    expect(document.getElementById("auth-password").value).toBe("");
    expect(screen.getByRole("button", { name: "\u6ce8\u518c" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "\u767b\u5f55" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("toggles password visibility without losing pointer focus", async () => {
    const user = userEvent.setup();
    render(<AuthScreen onAuth={() => {}} />);
    const password = screen.getByLabelText("\u5bc6\u7801");
    const toggle = screen.getByRole("button", { name: "\u663e\u793a\u5bc6\u7801" });
    password.focus();

    await user.click(toggle);

    expect(password.getAttribute("type")).toBe("text");
    expect(document.activeElement).toBe(password);
    expect(screen.getByRole("button", { name: "\u9690\u85cf\u5bc6\u7801" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("allows only one in-flight request across repeated synchronous submits", async () => {
    let resolveRequest;
    api.mockImplementation(() => new Promise((resolve) => { resolveRequest = resolve; }));
    const onAuth = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<AuthScreen onAuth={onAuth} />);
    await user.type(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }), "Alice_12");
    await user.type(screen.getByLabelText("\u5bc6\u7801"), "secret1");
    const form = container.querySelector("form");

    for (let index = 0; index < 10; index += 1) fireEvent.submit(form);

    expect(api).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "\u767b\u5f55\u4e2d\u2026" }).disabled).toBe(true);
    resolveRequest({ token: "token", user: { id: "user-1" } });
    await waitFor(() => expect(onAuth).toHaveBeenCalledTimes(1));
  });

  it("keeps both registration password toggles disabled without replacing their owner class", async () => {
    let resolveRequest;
    api.mockImplementation(() => new Promise((resolve) => { resolveRequest = resolve; }));
    const onAuth = vi.fn();
    const user = userEvent.setup();
    render(<AuthScreen initialMode="register" onAuth={onAuth} />);

    await user.type(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }), "Alice_12");
    await user.type(document.getElementById("auth-password"), "secret12");
    await user.type(document.getElementById("auth-confirm-password"), "secret12");
    await user.type(document.getElementById("auth-challenge-answer"), "ABC234");
    await user.click(screen.getByRole("button", { name: "登记", exact: true }));

    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    const toggles = screen.getAllByRole("button", { name: "\u663e\u793a\u5bc6\u7801" });
    expect(toggles).toHaveLength(2);
    toggles.forEach((toggle) => {
      expect(toggle.disabled).toBe(true);
      expect(toggle.classList.contains("auth-password-toggle")).toBe(true);
    });

    resolveRequest({ token: "token", user: { id: "user-1" } });
    await waitFor(() => expect(onAuth).toHaveBeenCalledTimes(1));
  });

  it("aborts an in-flight request on unmount and ignores its later result", async () => {
    let requestSignal;
    let resolveRequest;
    api.mockImplementation((_path, options) => {
      requestSignal = options.signal;
      return new Promise((resolve) => { resolveRequest = resolve; });
    });
    const onAuth = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(<AuthScreen onAuth={onAuth} />);
    await user.type(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }), "Alice_12");
    await user.type(screen.getByLabelText("\u5bc6\u7801"), "secret1");
    await user.click(screen.getByRole("button", { name: "START！" }));

    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    expect(requestSignal.aborted).toBe(false);
    unmount();
    expect(requestSignal.aborted).toBe(true);

    resolveRequest({ token: "late-token", user: { id: "late-user" } });
    await Promise.resolve();
    expect(onAuth).not.toHaveBeenCalled();
  });

  it("accepts a successful response after the Strict Mode effect rehearsal", async () => {
    api.mockResolvedValue({ token: "token", user: { id: "user-1" } });
    const onAuth = vi.fn();
    const user = userEvent.setup();
    render(
      <StrictMode>
        <AuthScreen onAuth={onAuth} />
      </StrictMode>
    );
    await user.type(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }), "Alice_12");
    await user.type(screen.getByLabelText("\u5bc6\u7801"), "secret1");
    await user.click(screen.getByRole("button", { name: "START！" }));

    await waitFor(() => expect(onAuth).toHaveBeenCalledWith("token", { id: "user-1" }));
  });

  it("uses the accessible confirmation layer for active-session conflicts", async () => {
    const conflict = Object.assign(new Error("conflict"), { status: 409, code: "already_logged_in" });
    api.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ token: "token", user: { id: "user-1" } });
    const confirmSpy = vi.spyOn(window, "confirm");
    const user = userEvent.setup();
    render(<AuthScreen onAuth={() => {}} />);
    await user.type(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }), "Alice_12");
    await user.type(screen.getByLabelText("\u5bc6\u7801"), "secret1");
    await user.click(screen.getByRole("button", { name: "START！" }));

    expect(await screen.findByRole("dialog", { name: "\u8d26\u53f7\u5df2\u5728\u7ebf" })).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "\u9000\u51fa\u5176\u4ed6\u4f1a\u8bdd\u5e76\u7ee7\u7eed" }));

    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(api.mock.calls[1][1].body).toMatchObject({ forceLogin: true });
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("requests a login challenge on demand and preserves forced-login confirmation after verification", async () => {
    api.mockRejectedValueOnce(Object.assign(new Error("verify"), { status: 400, code: "captcha_required" }))
      .mockRejectedValueOnce(Object.assign(new Error("online"), { status: 409, code: "already_logged_in" }))
      .mockResolvedValueOnce({ token: "token", user: { id: "user-1" } });
    const user = userEvent.setup();
    const onAuth = vi.fn();
    render(<AuthScreen onAuth={onAuth} />);
    expect(document.getElementById("auth-challenge-answer")).toBeNull();
    await user.type(document.getElementById("auth-username"), "Alice_12");
    await user.type(document.getElementById("auth-password"), "secret1");
    await user.click(screen.getByRole("button", { name: "START！" }));
    await waitFor(() => expect(loadAuthChallenge).toHaveBeenCalledWith("login", expect.any(AbortSignal)));
    await user.type(document.getElementById("auth-challenge-answer"), "ABC234");
    await user.click(screen.getByRole("button", { name: "START！" }));
    expect(api.mock.calls[1][1].body.challenge).toEqual({ id: "proof-id", answer: "ABC234" });
    expect(await screen.findByRole("dialog", { name: "账号已在线" })).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "退出其他会话并继续" }));
    await waitFor(() => expect(onAuth).toHaveBeenCalledWith("token", { id: "user-1" }));
    expect(api.mock.calls[2][1].body).toMatchObject({ forceLogin: true });
    expect(api.mock.calls[2][1].body).not.toHaveProperty("challenge");
  });

  it("turns Retry-After into one concise recovery message", async () => {
    api.mockRejectedValue(Object.assign(new Error("too many"), { status: 429, retryAfter: 75 }));
    const user = userEvent.setup();
    render(<AuthScreen onAuth={() => {}} />);
    await user.type(screen.getByRole("textbox", { name: /\u7528\u6237\u540d/ }), "Alice_12");
    await user.type(screen.getByLabelText("\u5bc6\u7801"), "secret1");
    await user.click(screen.getByRole("button", { name: "START！" }));

    expect(await screen.findByText("\u8bf7\u6c42\u592a\u9891\u7e41\uff0c\u8bf7 2 \u5206\u949f\u540e\u518d\u8bd5")).not.toBeNull();
  });
});
