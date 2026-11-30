import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import AuthScreen from "../../../src/auth/AuthScreen.jsx";
import "../../../src/styles.css";
import "./sample.css";
import "./iris-sample.css";

const variants = [
  ["dossier-compact", "A1 清爽绿屏"],
  ["dossier-ledger", "A2 数据行"],
  ["dossier-console", "A3 校验面板"]
];
const scenarios = [
  ["idle", "空表单"], ["hint", "填写提示"], ["field", "字段报错"],
  ["captcha", "验证码错误"], ["server", "提交失败"]
];
const sampleCode = "K7M4XY";

async function challengeImage() {
  const canvas = document.createElement("canvas");
  canvas.width = 210;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (document.querySelector('[data-sample="dossier-ledger"]')) {
    context.fillStyle = "#f2eadc";
    context.fillRect(0, 0, 210, 64);
    for (let index = 0; index < 5; index += 1) {
      context.strokeStyle = ["#906c8466", "#66958b88", "#c4895588"][index % 3];
      context.beginPath();
      context.moveTo(0, 12 + index * 8);
      context.bezierCurveTo(56, 50 - index * 7, 143, index * 13, 210, 51 - index * 8);
      context.stroke();
    }
    context.font = "bold 29px Georgia, serif";
    for (const [index, glyph] of [...sampleCode].entries()) {
      context.save();
      context.translate(26 + index * 28, index % 2 ? 44 : 40);
      context.rotate([-.19, .14, -.1, .2, -.16, .12][index]);
      context.fillStyle = ["#4d334b", "#295653", "#5e3e28"][index % 3];
      context.fillText(glyph, 0, 0);
      context.restore();
    }
    return canvas.toDataURL();
  }
  context.font = '32px "IRIS Dotted Songti Circle"';
  await document.fonts.load(context.font, sampleCode);
  context.fillStyle = "#c1efbc";
  context.textAlign = "center";
  context.fillText(sampleCode, 105, 41);
  return canvas.toDataURL();
}

// The standalone preview routes its own API calls to fixtures.
const browserFetch = window.fetch.bind(window);
window.fetch = (input, options = {}) => {
  const path = new URL(typeof input === "string" ? input : input.url, location.href).pathname;
  if (path === "/api/auth/challenge") {
    return challengeImage().then((image) => Response.json({ id: "preview", image, expiresAt: Date.now() + 300000 }));
  }
  if (["/api/auth/login", "/api/auth/register"].includes(path) && options.method === "POST") {
    const register = path.endsWith("/register");
    return Promise.resolve(Response.json(
      { error: register ? "暂时无法完成注册，请检查网络后重试。" : "用户名或密码错误" },
      { status: register ? 503 : 401 }
    ));
  }
  return browserFetch(input, options);
};

const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;

function fill(name, value) {
  const input = document.querySelector(`.auth-form input[name="${name}"]`);
  if (!input) return;
  setInput.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function Preview() {
  const [variant, setVariant] = useState("dossier-ledger");
  const [scenario, setScenario] = useState("idle");
  const [revision, setRevision] = useState(0);
  const [initialMode, setInitialMode] = useState("register");
  const [showCaptchaError, setShowCaptchaError] = useState(false);
  const surface = useRef(null);
  const previousVariant = useRef(variant);

  useLayoutEffect(() => {
    const form = surface.current.querySelector(".auth-form");
    const submit = form.querySelector(".login-submit-btn");
    const ledger = "dossier-ledger";
    if (previousVariant.current !== variant && [previousVariant.current, variant].includes(ledger)) {
      form.querySelector(".auth-challenge-refresh")?.click();
    }
    previousVariant.current = variant;
    if (variant !== ledger) return;
    const syncLabel = () => {
      if (submit.textContent === "开门！") submit.textContent = "START！";
    };
    syncLabel();
    const observer = new MutationObserver(syncLabel);
    observer.observe(submit, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      if (submit.textContent === "START！") submit.textContent = "开门！";
    };
  }, [variant, revision]);

  useLayoutEffect(() => {
    if (!showCaptchaError) return;
    const input = surface.current.querySelector("#auth-challenge-answer");
    const originalNote = surface.current.querySelector("#auth-challenge-error");
    if (!input || !originalNote) return;
    const message = document.createElement("small");
    message.className = "preview-captcha-error";
    message.id = "preview-captcha-error";
    message.setAttribute("role", "alert");
    message.textContent = "验证码错误，请重新输入";
    originalNote.after(message);
    input.setAttribute("aria-describedby", message.id);
    input.setAttribute("aria-invalid", "true");
    input.focus({ preventScroll: true });
    return () => {
      message.remove();
      if (input.getAttribute("aria-describedby") === message.id) {
        input.setAttribute("aria-describedby", originalNote.id);
        if (!originalNote.hasAttribute("role")) input.removeAttribute("aria-invalid");
      }
    };
  }, [showCaptchaError]);

  async function show(next) {
    const mode = next === "captcha" || document.querySelector('.auth-form .segmented [aria-pressed="true"]').textContent === "注册"
      ? "register" : "login";
    flushSync(() => {
      setInitialMode(mode);
      setScenario(next);
      setRevision((value) => value + 1);
      setShowCaptchaError(false);
    });
    await settle();
    if (next === "hint") document.querySelector("#auth-username")?.focus({ preventScroll: true });
    if (next === "field" || next === "captcha" || next === "server") {
      const failed = next === "field";
      if (!failed && mode === "register") {
        for (let frame = 0; frame < 30 && !document.querySelector(".auth-challenge-refresh img"); frame += 1) {
          await settle();
        }
      }
      flushSync(() => {
        fill("username", failed ? "棋社新同学" : "棋社同学");
        fill("password", failed ? "12" : "CampusGo26");
        fill("confirmPassword", failed ? "13" : "CampusGo26");
        fill("challenge", next === "captcha" ? "K7M4XZ" : sampleCode);
      });
      if (next === "captcha") setShowCaptchaError(true);
      else document.querySelector(".auth-form").requestSubmit();
    }
  }

  return (
    <>
      <header className="preview-toolbar">
        <nav aria-label="设计版本">
          {variants.map(([id, name]) => <button type="button" key={id} aria-pressed={variant === id}
            onClick={() => setVariant(id)}>{name}</button>)}
        </nav>
        <nav aria-label="样板状态">
          {scenarios.map(([id, name]) => <button type="button" key={id} aria-pressed={scenario === id}
            onClick={() => void show(id)}>{name}</button>)}
        </nav>
      </header>
      <div ref={surface} className="app-shell player-theme-enabled theme-bright-school" data-sample={variant}
        onInput={(event) => { if (event.target.name === "challenge") setShowCaptchaError(false); }}
        onClick={(event) => {
          if (event.target.closest(".auth-challenge-refresh, .auth-form .segmented button")) setShowCaptchaError(false);
        }}>
        <AuthScreen key={revision} initialMode={initialMode} onAuth={() => {}} />
      </div>
    </>
  );
}

createRoot(document.getElementById("preview")).render(<Preview />);
